import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, CustomerRequestStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { createAuditEvent } from '../audit/audit-event';

type Decision = 'APPROVE' | 'REJECT';

@Injectable()
export class CustomerRequestsAdminService {
  constructor(private readonly prisma: PrismaService) {}

  list(status?: string, type?: string) {
    return this.prisma.customerRequest.findMany({
      where: {
        ...(status ? { status: status as CustomerRequestStatus } : {}),
        ...(type ? { type: type as any } : {}),
      },
      orderBy: { requestedAt: 'desc' },
      include: {
        customerAccount: { select: { id: true, phoneNumber: true, email: true, status: true } },
        decidedByAdmin: { select: { id: true, professionalIdentifier: true } },
        ledgerEntry: { select: { reference: true, amount: true, currency: true, balanceAfter: true, createdAt: true } },
      },
    });
  }

  async decide(requestId: string, adminId: string, decision: Decision, reason: string) {
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new BadRequestException('Identifiant de demande invalide.');
    const cleanReason = reason.trim();
    if (cleanReason.length < 8) throw new BadRequestException('Un motif détaillé est obligatoire.');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(async tx => {
          const request = await tx.customerRequest.findUnique({ where: { id: requestId } });
          if (!request) throw new NotFoundException('Demande introuvable.');
          if (request.status !== 'PENDING') throw new ConflictException('Cette demande a déjà été traitée.');
          if (decision === 'APPROVE' && request.type === 'SAVINGS_DEPOSIT' &&
              (!request.amount || request.amount <= 0 || !request.productCode)) {
            throw new BadRequestException('Le dépôt ne contient pas un montant ou un produit valide.');
          }

          const now = new Date();
          const nextStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
          const receiptReference = decision === 'APPROVE' && request.type === 'SAVINGS_DEPOSIT'
            ? 'MPR-' + randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()
            : null;

          const changed = await tx.customerRequest.updateMany({
            where: { id: request.id, status: 'PENDING' },
            data: {
              status: nextStatus, decidedAt: now, decidedByAdminId: adminId,
              verificationNote: decision === 'APPROVE' ? cleanReason : null,
              rejectionReason: decision === 'REJECT' ? cleanReason : null,
              receiptReference,
            },
          });
          if (changed.count !== 1) throw new ConflictException('La demande vient d’être traitée par un autre agent.');

          let ledgerSummary: { reference: string; balanceAfter: number } | null = null;
          if (decision === 'APPROVE' && request.type === 'SAVINGS_DEPOSIT') {
            const account = await tx.customerSavingsAccount.upsert({
              where: { customerAccountId_productCode: {
                customerAccountId: request.customerAccountId, productCode: request.productCode!,
              }},
              create: {
                customerAccountId: request.customerAccountId, productCode: request.productCode!,
                currency: request.currency, balance: request.amount!,
              },
              update: { balance: { increment: request.amount! } },
              select: { id: true, balance: true },
            });
            const ledgerReference = 'LED-' + randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase();
            const ledger = await tx.customerLedgerEntry.create({
              data: {
                reference: ledgerReference, savingsAccountId: account.id,
                customerRequestId: request.id, amount: request.amount!,
                direction: 'CREDIT', balanceAfter: account.balance,
                currency: request.currency, postedByAdminId: adminId,
              },
            });
            ledgerSummary = { reference: ledger.reference, balanceAfter: ledger.balanceAfter };
          }

          // A monthly withdrawal approval authorizes processing only; no payout occurs here.
          const head = await tx.auditChainHead.findUnique({ where: { id: 'global' }, select: { eventHash: true } });
          const audit = createAuditEvent({
            eventId: randomUUID(), occurredAt: now.toISOString(), actorAccountId: adminId,
            actorType: 'HUMAN',
            action: decision === 'APPROVE'
              ? (request.type === 'SAVINGS_DEPOSIT' ? 'customer.deposit.approved_and_credited' : 'customer.monthly_withdrawal.approved_for_processing')
              : 'customer.request.rejected',
            targetAccountId: request.customerAccountId, scope: 'customer-request:' + request.reference,
            requestId: randomUUID(), reason: cleanReason, outcome: 'SUCCESS',
            previousEventHash: head?.eventHash ?? null,
          });
          await tx.auditEvent.create({ data: {
            eventId: audit.eventId, occurredAt: now, actorAccountId: audit.actorAccountId,
            actorType: audit.actorType, action: audit.action, targetAccountId: audit.targetAccountId,
            scope: audit.scope, requestId: audit.requestId, reason: audit.reason,
            outcome: audit.outcome, previousEventHash: audit.previousEventHash, eventHash: audit.eventHash,
          }});
          await tx.auditChainHead.upsert({
            where: { id: 'global' },
            create: { id: 'global', eventHash: audit.eventHash },
            update: { eventHash: audit.eventHash },
          });

          return {
            reference: request.reference, status: nextStatus, receiptReference, ledger: ledgerSummary,
            ...(request.type === 'MONTHLY_WITHDRAWAL' && decision === 'APPROVE'
              ? { note: 'Demande approuvée pour traitement ; aucun versement n’a été effectué.' } : {}),
          };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error: unknown) {
        const code = typeof error === 'object' && error !== null && 'code' in error
          ? (error as { code?: string }).code : undefined;
        if (code === 'P2034' && attempt < 2) continue;
        throw error;
      }
    }
    throw new ConflictException('Conflit de traitement. Réessayez après actualisation.');
  }
}
