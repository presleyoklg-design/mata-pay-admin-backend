import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, pbkdf2 as pbkdf2Callback, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { CustomerGender } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { LoginCustomerDto } from './dto/login-customer.dto';
import { RegisterCustomerDto } from './dto/register-customer.dto';

const pbkdf2 = promisify(pbkdf2Callback);
const PASSWORD_ITERATIONS = 310_000;
const PASSWORD_BYTES = 64;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class CustomerAuthService {
  constructor(private readonly prisma: PrismaService) {}

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = (await pbkdf2(password, salt, PASSWORD_ITERATIONS, PASSWORD_BYTES, 'sha512')) as Buffer;
    return `pbkdf2-sha512$${PASSWORD_ITERATIONS}$${salt.toString('hex')}$${derived.toString('hex')}`;
  }

  private async verifyPassword(password: string, stored: string): Promise<boolean> {
    const [algorithm, iterationsText, saltHex, hashHex] = stored.split('$');
    if (algorithm !== 'pbkdf2-sha512' || !iterationsText || !saltHex || !hashHex) return false;
    const iterations = Number(iterationsText);
    if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 1_000_000) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = (await pbkdf2(password, Buffer.from(saltHex, 'hex'), iterations, expected.length, 'sha512')) as Buffer;
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  private async createSession(customerId: string) {
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.prisma.customerSession.create({ data: { customerId, tokenHash, expiresAt } });
    return { accessToken: token, tokenType: 'Bearer', expiresAt };
  }

  async register(input: RegisterCustomerDto) {
    const birth = new Date(input.birthDate + 'T00:00:00.000Z');
    if (!Number.isFinite(birth.getTime()) || birth.getTime() > Date.now()) {
      throw new BadRequestException('Date de naissance invalide.');
    }
    const today = new Date();
    let age = today.getUTCFullYear() - birth.getUTCFullYear();
    if (today.getUTCMonth() < birth.getUTCMonth() ||
      (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())) age--;
    if (age < 18 || age > 120) {
      throw new BadRequestException('La création d’un compte est réservée aux personnes majeures.');
    }

    const existing = await this.prisma.customerAccount.findFirst({
      where: { OR: [{ phone: input.phone }, ...(input.email ? [{ email: input.email.toLowerCase() }] : [])] },
      select: { id: true },
    });
    if (existing) throw new ConflictException('Un compte existe déjà avec ce téléphone ou cet e-mail.');

    const passwordHash = await this.hashPassword(input.password);
    try {
      const customer = await this.prisma.customerAccount.create({
        data: {
          fullName: input.fullName.trim(),
          phone: input.phone,
          email: input.email?.toLowerCase(),
          passwordHash,
          country: input.country?.trim() || 'Congo',
          city: input.city?.trim(),
          district: input.district?.trim(),
          neighborhood: input.neighborhood?.trim(),
          birthDate: input.birthDate ? new Date(input.birthDate) : undefined,
          birthPlace: input.birthPlace?.trim(),
          gender: input.gender as CustomerGender,
        },
        select: { id: true, fullName: true, phone: true, email: true, status: true, createdAt: true },
      });
      return { message: 'Compte créé. Il est en attente de validation par MATA-PAY.', account: customer };
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
        throw new ConflictException('Un compte existe déjà avec ce téléphone ou cet e-mail.');
      }
      throw error;
    }
  }

  async login(input: LoginCustomerDto) {
    const customer = await this.prisma.customerAccount.findUnique({ where: { phone: input.phone } });
    if (!customer || !(await this.verifyPassword(input.password, customer.passwordHash))) {
      throw new UnauthorizedException('Identifiants incorrects.');
    }
    if (customer.status === 'PENDING_REVIEW') {
      throw new UnauthorizedException('Votre compte est en attente de validation. Vous pourrez vous connecter après son activation.');
    }
    if (customer.status !== 'ACTIVE') {
      throw new UnauthorizedException('Ce compte est suspendu. Contactez l’assistance.');
    }
    const session = await this.createSession(customer.id);
    return {
      ...session,
      account: {
        id: customer.id,
        fullName: customer.fullName,
        phone: customer.phone,
        email: customer.email,
        status: customer.status,
      },
    };
  }

  async authenticate(token: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const session = await this.prisma.customerSession.findUnique({
      where: { tokenHash },
      include: { customer: true },
    });
    if (!session || session.expiresAt <= new Date() || session.customer.status !== 'ACTIVE') {
      throw new UnauthorizedException('Session invalide, expirée ou compte non actif.');
    }
    return session.customer;
  }

  async logout(token: string): Promise<{ message: string }> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.prisma.customerSession.deleteMany({ where: { tokenHash } });
    return { message: 'Session fermée.' };
  }
}
