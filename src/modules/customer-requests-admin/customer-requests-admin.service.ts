import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, CustomerRequestStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { createAuditEvent } from '../audit/audit-event';

type Decision = 'APPROVE' | 'REJECT';

@Injectable()
export class CustomerRequestsAdminService {
  constructor(private readonly prisma: PrismaService) {}

  list(adminId: string, status?: string, type?: string) {
    const now = new Date();
    return this.prisma.customerRequest.findMany({
      where: {
        caseAssignments: {
          some: {
            assignedAdminId: adminId,
            assignedByAdminId: { not: adminId },
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        },
        ...(status ? { status: status as CustomerRequestStatus } : {}),
        ...(type ? { type: type as any } : {}),
      },
      orderBy: { requestedAt: 'desc' },
      include: {
        customerAccount: { select: { id: true, phoneNumber: true, email: true, status: true } },
        decidedByAdmin: { select: { id: true, professionalIdentifier: true } },
        ledgerEntry: { select: { reference: true, amount: true, currency: true, balanceAfter: true, createdAt: true } },
        caseAssignments: {
          where: { revokedAt: null },
          select: { assignedAt: true, expiresAt: true, reason: true },
        },
      },
    });
  }

  async assign(requestId: string, assignerId: string, assignedAdminId: string, reason: string, expiresAt?: string) {
    if (!/^[0-9a-f-]{36}$/i.test(requestId) || !/^[0-9a-f-]{36}$/i.test(assignedAdminId)) {
      throw new BadRequestException('Identifiant de dossier ou d’agent invalide.');
    }
    if (assignerId === assignedAdminId) {
      throw new ForbiddenException('Un agent ne peut pas s’attribuer lui-même un dossier.');
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 8 || cleanReason.length > 500) {
      throw new BadRequestException('Un motif de 8 à 500 caractères est obligatoire.');
    }
    const expiry = expiresAt ? new Date(expiresAt) : null;
    if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now())) {
      throw new BadRequestException('La date d’expiration doit être dans le futur.');
    }

    return this.prisma.$transaction(async tx => {
      const [request, assignee] = await Promise.all([
        tx.customerRequest.findUnique({ where: { id: requestId }, select: { id: true, reference: true, status: true, customerAccountId: true } }),
        tx.adminAccount.findUnique({ where: { id: assignedAdminId }, select: { id: true, status: true } }),
      ]);
      if (!request) throw new NotFoundException('Dossier clientèle introuvable.');
      if (request.status !== 'PENDING') throw new ConflictException('Seules les demandes en attente peuvent être affectées.');
      if (!assignee || assignee.status !== 'ACTIVE') throw new BadRequestException('L’agent destinataire doit posséder un compte actif.');

      await tx.customerCaseAssignment.updateMany({
        where: { customerRequestId: requestId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const assignment = await tx.customerCaseAssignment.create({
        data: {
          customerRequestId: requestId,
          assignedAdminId,
          assignedByAdminId: assignerId,
          reason: cleanReason,
          ...(expiry ? { expiresAt: expiry } : {}),
        },
        select: { id: true, assignedAt: true, expiresAt: true },
      });

      const now = new Date();
      const head = await tx.auditChainHead.findUnique({ where: { id: 'global' }, select: { eventHash: true } });
      const audit = createAuditEvent({
        eventId: randomUUID(), occurredAt: now.toISOString(), actorAccountId: assignerId,
        actorType: 'HUMAN', action: 'customer.case.assigned',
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
      return { requestReference: request.reference, assignedAdminId, assignment };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async decide(requestId: string, adminId: string, decision: Decision, reason: string) {
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new BadRequestException('Identifiant de demande invalide.');
    const cleanReason = reason.trim();
    if (cleanReason.length < 8 || cleanReason.length > 500) throw new BadRequestException('Un motif détaillé de 8 à 500 caractères est obligatoire.');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(async tx => {
          const now = new Date();
          const request = await tx.customerRequest.findUnique({ where: { id: requestId } });
          if (!request) throw new NotFoundException('Demande introuvable.');
          const assignment = await tx.customerCaseAssignment.findFirst({
            where: {
              customerRequestId: requestId, assignedAdminId: adminId,
              assignedByAdminId: { not: adminId }, revokedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            },
            select: { id: true },
          });
          if (!assignment) throw new ForbiddenException('Ce dossier ne vous est pas affecté ou votre autorisation a expiré.');
          if (request.status !== 'PENDING') throw new ConflictException('Cette demande a déjà été traitée.');
          if (decision === 'APPROVE' && request.type === 'SAVINGS_DEPOSIT' &&
              (!request.amount || request.amount <= 0 || !request.productCode)) {
            throw new BadRequestException('Le dépôt ne contient pas un montant ou un produit valide.');
          }

          const nextStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
          const receiptReference = decision === 'APPROVE' && request.type === 'SAVINGS_DEPOSIT'
            ? 'MPR-' + randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase() : null;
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
              where: { customerAccountId_productCode: { customerAccountId: request.customerAccountId, productCode: request.productCode! } },
              create: { customerAccountId: request.customerAccountId, productCode: request.productCode!, currency: request.currency, balance: request.amount! },
              update: { balance: { increment: request.amount! } },
              select: { id: true, balance: true },
            });
            const ledger = await tx.customerLedgerEntry.create({
              data: {
                reference: 'LED-' + randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase(),
                savingsAccountId: account.id, customerRequestId: request.id,
                amount: request.amount!, direction: 'CREDIT', balanceAfter: account.balance,
                currency: request.currency, postedByAdminId: adminId,
              },
            });
            ledgerSummary = { reference: ledger.reference, balanceAfter: ledger.balanceAfter };
          }

          const head = await tx.auditChainHead.findUnique({ where: { id: 'global' }, select: { eventHash: true } });
          const audit = createAuditEvent({
            eventId: randomUUID(), occurredAt: now.toISOString(), actorAccountId: adminId, actorType: 'HUMAN',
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
            where: { id: 'global' }, create: { id: 'global', eventHash: audit.eventHash },
            update: { eventHash: audit.eventHash },
          });
          return {
            reference: request.reference, status: nextStatus, receiptReference, ledger: ledgerSummary,
            ...(request.type === 'MONTHLY_WITHDRAWAL' && decision === 'APPROVE'
              ? { note: 'Demande approuvée pour traitement ; aucun versement n’a été effectué.' } : {}),
          };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error: unknown) {
        const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
        if (code === 'P2034' && attempt < 2) continue;
        throw error;
      }
    }
    throw new ConflictException('Conflit de traitement. Réessayez après actualisation.');
  }
}
