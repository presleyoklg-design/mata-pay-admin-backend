import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { CustomerAuthenticatedRequest } from './customer-authenticated-request';

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CustomerAuthenticatedRequest>();
    const authorization = request?.headers?.authorization;
    const match = typeof authorization === 'string'
      ? /^Bearer ([A-Za-z0-9_-]{40,64})$/i.exec(authorization)
      : null;
    if (!match) throw new UnauthorizedException('Session client requise.');

    const tokenHash = createHash('sha256').update(match[1]).digest('hex');
    const session = await this.prisma.customerSession.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        customerAccountId: true,
        expiresAt: true,
        revokedAt: true,
        customerAccount: { select: { status: true } },
      },
    });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now() ||
      session.customerAccount.status !== 'ACTIVE') {
      throw new UnauthorizedException('Session client invalide ou expirée.');
    }

    request.customerPrincipal = {
      customerId: session.customerAccountId,
      sessionId: session.id,
    };
    return true;
  }
}
