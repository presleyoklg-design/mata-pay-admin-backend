import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UpdateCustomerStatusDto } from './dto/update-customer-status.dto';

@Injectable()
export class CustomerAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const [items, total, pending, active, suspended] = await Promise.all([
      this.prisma.customerAccount.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true, fullName: true, phone: true, email: true,
          country: true, city: true, status: true, createdAt: true,
        },
      }),
      this.prisma.customerAccount.count(),
      this.prisma.customerAccount.count({ where: { status: 'PENDING_REVIEW' } }),
      this.prisma.customerAccount.count({ where: { status: 'ACTIVE' } }),
      this.prisma.customerAccount.count({ where: { status: 'SUSPENDED' } }),
    ]);
    return { items, total, counts: { pending, active, suspended }, limit: 100 };
  }

  async updateStatus(id: string, input: UpdateCustomerStatusDto) {
    const current = await this.prisma.customerAccount.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!current) throw new NotFoundException('Compte client introuvable.');

    const updated = await this.prisma.$transaction(async (tx) => {
      const account = await tx.customerAccount.update({
        where: { id },
        data: { status: input.status },
        select: { id: true, fullName: true, phone: true, email: true, status: true, updatedAt: true },
      });
      if (input.status === 'SUSPENDED') {
        await tx.customerSession.deleteMany({ where: { customerId: id } });
      }
      return account;
    });

    await this.audit.record({
      actorAccountId: 'customer-admin-api-key',
      actorType: 'SYSTEM',
      action: input.status === 'ACTIVE' ? 'CUSTOMER_ACCOUNT_ACTIVATED' : 'CUSTOMER_ACCOUNT_SUSPENDED',
      targetAccountId: id,
      scope: 'customer-account',
      requestId: randomUUID(),
      reason: input.reason,
      outcome: 'SUCCESS',
    });

    return { message: 'Statut du compte mis à jour.', account: updated };
  }
}
