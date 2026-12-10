import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma, SavingsProductType } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';

const accountSelect = {
  id: true,
  accountNumber: true,
  productType: true,
  status: true,
  currency: true,
  openedAt: true,
  createdAt: true,
} as const;

type CustomerEligibility = {
  status: string;
  emailVerifiedAt: Date | null;
  birthDate: Date | null;
};

@Injectable()
export class SavingsAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private assertCustomerEligible(customer: CustomerEligibility | null): void {
    if (!customer || customer.status !== 'ACTIVE' || !customer.emailVerifiedAt) {
      throw new UnauthorizedException('Compte client indisponible.');
    }

    const birthDate = customer.birthDate;
    if (!(birthDate instanceof Date) || !Number.isFinite(birthDate.getTime()) ||
      birthDate.getTime() > Date.now()) {
      throw new UnauthorizedException('Compte client non éligible.');
    }

    const today = new Date();
    let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
    if (today.getUTCMonth() < birthDate.getUTCMonth() ||
      (today.getUTCMonth() === birthDate.getUTCMonth() &&
        today.getUTCDate() < birthDate.getUTCDate())) {
      age--;
    }
    if (age < 18) {
      throw new UnauthorizedException('L’accès aux comptes d’épargne est réservé aux personnes majeures.');
    }
  }

  async listForCustomer(customerId: string) {
    const customer = await this.prisma.customerAccount.findUnique({
      where: { id: customerId },
      select: { status: true, emailVerifiedAt: true, birthDate: true },
    });
    this.assertCustomerEligible(customer);

    return this.prisma.savingsAccount.findMany({
      where: { customerAccountId: customerId },
      orderBy: { openedAt: 'desc' },
      select: accountSelect,
    });
  }

  async openForCustomer(customerId: string, productType: SavingsProductType) {
    try {
      return await this.prisma.$transaction(async tx => {
        const customer = await tx.customerAccount.findUnique({
          where: { id: customerId },
          select: { status: true, emailVerifiedAt: true, birthDate: true },
        });
        this.assertCustomerEligible(customer);

        const existing = await tx.savingsAccount.findFirst({
          where: { customerAccountId: customerId, productType, status: 'ACTIVE' },
          select: { id: true },
        });
        if (existing) {
          throw new ConflictException('Un compte actif existe déjà pour ce produit d’épargne.');
        }

        const account = await tx.savingsAccount.create({
          data: {
            id: randomUUID(),
            accountNumber: `MP-${randomBytes(10).toString('hex').toUpperCase()}`,
            customerAccountId: customerId,
            productType,
            status: 'ACTIVE',
            currency: 'XAF',
          },
          select: accountSelect,
        });

        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: customerId,
          actorType: 'SYSTEM',
          action: 'CUSTOMER_SAVINGS_ACCOUNT_OPENED',
          targetAccountId: customerId,
          scope: 'CUSTOMER_SAVINGS',
          requestId: account.id,
          reason: 'Ouverture par le client de son propre compte d’épargne en mode prototype.',
          outcome: 'SUCCESS',
        });
        return account;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Un compte actif existe déjà pour ce produit d’épargne.');
      }
      throw error;
    }
  }
}
