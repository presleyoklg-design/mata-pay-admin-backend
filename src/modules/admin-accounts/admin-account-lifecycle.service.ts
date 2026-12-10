import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AdminAccountLifecycleAction,
  AdminAccountLifecycleRequestStatus,
  AdminAccountStatus,
  Prisma,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdminAuthenticatedPrincipal } from '../auth/admin-authenticated-principal';
import { CreateAccountLifecycleRequestDto } from './create-account-lifecycle-request.dto';

const REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const REQUEST_PERMISSION = 'admin.accounts.lifecycle.request';
const APPROVE_PERMISSION = 'admin.accounts.lifecycle.approve';

const ALLOWED_SOURCE_STATUS: Record<AdminAccountLifecycleAction, AdminAccountStatus[]> = {
  ACTIVATE: [AdminAccountStatus.PENDING],
  SUSPEND: [AdminAccountStatus.ACTIVE],
  REACTIVATE: [AdminAccountStatus.SUSPENDED],
  DISABLE: [AdminAccountStatus.PENDING, AdminAccountStatus.SUSPENDED],
};

const TARGET_STATUS: Record<AdminAccountLifecycleAction, AdminAccountStatus> = {
  ACTIVATE: AdminAccountStatus.ACTIVE,
  SUSPEND: AdminAccountStatus.SUSPENDED,
  REACTIVATE: AdminAccountStatus.ACTIVE,
  DISABLE: AdminAccountStatus.DISABLED,
};

@Injectable()
export class AdminAccountLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actorAccountId: string, status?: AdminAccountLifecycleRequestStatus) {
    return this.prisma.adminAccountLifecycleRequest.findMany({
      where: {
        ...(status ? { status } : {}),
        OR: [
          { requestedByAccountId: actorAccountId },
          { targetAccountId: actorAccountId },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        requester: { select: { id: true, professionalIdentifier: true } },
        targetAccount: { select: { id: true, professionalIdentifier: true, status: true } },
        decider: { select: { id: true, professionalIdentifier: true } },
      },
    });
  }

  async create(
    dto: CreateAccountLifecycleRequestDto,
    actor: AdminAuthenticatedPrincipal,
  ) {
    if (actor.status !== 'ACTIVE' || !actor.permissions.includes(REQUEST_PERMISSION)) {
      throw new ForbiddenException('Permission de demande de cycle de vie insuffisante.');
    }
    if (dto.targetAccountId === actor.accountId) {
      throw new ForbiddenException('Un compte ne peut pas demander le changement de son propre statut.');
    }

    const target = await this.prisma.adminAccount.findUnique({
      where: { id: dto.targetAccountId },
      select: { id: true, status: true },
    });
    if (!target) throw new NotFoundException('Compte cible introuvable.');

    const action = dto.action as AdminAccountLifecycleAction;
    if (!ALLOWED_SOURCE_STATUS[action].includes(target.status)) {
      throw new BadRequestException(
        `Action ${action} impossible pour un compte au statut ${target.status}.`,
      );
    }

    const existing = await this.prisma.adminAccountLifecycleRequest.findFirst({
      where: {
        targetAccountId: target.id,
        status: AdminAccountLifecycleRequestStatus.REQUESTED,
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Une demande de changement de statut est déjà en attente pour ce compte.');
    }

    const now = new Date();
    const requestId = randomUUID();
    return this.prisma.$transaction(async (tx) => {
      const request = await tx.adminAccountLifecycleRequest.create({
        data: {
          action,
          requestedByAccountId: actor.accountId,
          targetAccountId: target.id,
          reason: dto.reason.trim(),
          expiresAt: new Date(now.getTime() + REQUEST_TTL_MS),
        },
        include: {
          requester: { select: { id: true, professionalIdentifier: true } },
          targetAccount: { select: { id: true, professionalIdentifier: true, status: true } },
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_ACCOUNT_LIFECYCLE_REQUESTED',
        targetAccountId: target.id,
        scope: 'ACCOUNT_LIFECYCLE',
        requestId,
        reason: `${action} : ${dto.reason.trim()}`,
        outcome: 'SUCCESS',
      });
      return request;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async approve(id: string, actor: AdminAuthenticatedPrincipal) {
    if (actor.status !== 'ACTIVE' || !actor.permissions.includes(APPROVE_PERMISSION)) {
      throw new ForbiddenException('Permission d’approbation du cycle de vie insuffisante.');
    }
    const request = await this.prisma.adminAccountLifecycleRequest.findUnique({
      where: { id },
      include: { targetAccount: true },
    });
    if (!request) throw new NotFoundException('Demande de cycle de vie introuvable.');
    if (actor.accountId === request.requestedByAccountId || actor.accountId === request.targetAccountId) {
      throw new ForbiddenException('Le demandeur et le compte cible ne peuvent pas approuver cette demande.');
    }
    if (request.status !== AdminAccountLifecycleRequestStatus.REQUESTED) {
      throw new ConflictException('Cette demande n’est plus en attente.');
    }
    const now = new Date();
    if (request.expiresAt.getTime() <= now.getTime()) {
      await this.prisma.adminAccountLifecycleRequest.updateMany({
        where: { id, status: AdminAccountLifecycleRequestStatus.REQUESTED },
        data: { status: AdminAccountLifecycleRequestStatus.EXPIRED },
      });
      throw new ConflictException('La demande a expiré.');
    }
    if (!ALLOWED_SOURCE_STATUS[request.action].includes(request.targetAccount.status)) {
      throw new ConflictException('Le statut du compte a changé depuis la création de la demande.');
    }

    const auditRequestId = randomUUID();
    return this.prisma.$transaction(async (tx) => {
      const fresh = await tx.adminAccountLifecycleRequest.findUnique({
        where: { id },
        include: { targetAccount: true },
      });
      if (
        !fresh ||
        fresh.status !== AdminAccountLifecycleRequestStatus.REQUESTED ||
        fresh.expiresAt.getTime() <= now.getTime() ||
        !ALLOWED_SOURCE_STATUS[fresh.action].includes(fresh.targetAccount.status)
      ) {
        throw new ConflictException('La demande a déjà été traitée, a expiré ou le statut cible a changé.');
      }

      await tx.adminAccount.update({
        where: { id: fresh.targetAccountId },
        data: { status: TARGET_STATUS[fresh.action] },
      });
      if (
        fresh.action === AdminAccountLifecycleAction.SUSPEND ||
        fresh.action === AdminAccountLifecycleAction.DISABLE
      ) {
        await tx.adminSession.updateMany({
          where: { adminAccountId: fresh.targetAccountId, revokedAt: null },
          data: { revokedAt: now },
        });
      }
      const applied = await tx.adminAccountLifecycleRequest.update({
        where: { id },
        data: {
          status: AdminAccountLifecycleRequestStatus.APPLIED,
          decidedByAccountId: actor.accountId,
          decidedAt: now,
          appliedAt: now,
        },
        include: {
          requester: { select: { id: true, professionalIdentifier: true } },
          targetAccount: { select: { id: true, professionalIdentifier: true, status: true } },
          decider: { select: { id: true, professionalIdentifier: true } },
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_ACCOUNT_LIFECYCLE_APPROVED_AND_APPLIED',
        targetAccountId: fresh.targetAccountId,
        scope: 'ACCOUNT_LIFECYCLE',
        requestId: auditRequestId,
        reason: `Demande ${id} : ${fresh.action} approuvée et appliquée.`,
        outcome: 'SUCCESS',
      });
      return applied;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async reject(id: string, reason: string, actor: AdminAuthenticatedPrincipal) {
    if (actor.status !== 'ACTIVE' || !actor.permissions.includes(APPROVE_PERMISSION)) {
      throw new ForbiddenException('Permission de décision du cycle de vie insuffisante.');
    }
    const request = await this.prisma.adminAccountLifecycleRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException('Demande de cycle de vie introuvable.');
    if (actor.accountId === request.requestedByAccountId || actor.accountId === request.targetAccountId) {
      throw new ForbiddenException('Le demandeur et le compte cible ne peuvent pas refuser cette demande.');
    }
    if (request.status !== AdminAccountLifecycleRequestStatus.REQUESTED) {
      throw new ConflictException('Cette demande n’est plus en attente.');
    }
    const now = new Date();
    if (request.expiresAt.getTime() <= now.getTime()) {
      await this.prisma.adminAccountLifecycleRequest.updateMany({
        where: { id, status: AdminAccountLifecycleRequestStatus.REQUESTED },
        data: { status: AdminAccountLifecycleRequestStatus.EXPIRED },
      });
      throw new ConflictException('La demande a expiré.');
    }

    return this.prisma.$transaction(async (tx) => {
      const result = await tx.adminAccountLifecycleRequest.updateMany({
        where: { id, status: AdminAccountLifecycleRequestStatus.REQUESTED, expiresAt: { gt: now } },
        data: {
          status: AdminAccountLifecycleRequestStatus.REJECTED,
          decidedByAccountId: actor.accountId,
          decidedAt: now,
          decisionReason: reason.trim(),
        },
      });
      if (result.count !== 1) throw new ConflictException('La demande a déjà été traitée.');
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_ACCOUNT_LIFECYCLE_REJECTED',
        targetAccountId: request.targetAccountId,
        scope: 'ACCOUNT_LIFECYCLE',
        requestId: randomUUID(),
        reason: reason.trim(),
        outcome: 'SUCCESS',
      });
      return tx.adminAccountLifecycleRequest.findUnique({ where: { id } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async cancel(id: string, actor: AdminAuthenticatedPrincipal) {
    if (actor.status !== 'ACTIVE') {
      throw new ForbiddenException('Un compte actif est requis pour annuler une demande.');
    }
    const request = await this.prisma.adminAccountLifecycleRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException('Demande de cycle de vie introuvable.');
    if (actor.accountId !== request.requestedByAccountId) {
      throw new ForbiddenException('Seul le demandeur initial peut annuler cette demande.');
    }
    if (!actor.permissions.includes('admin.accounts.lifecycle.cancel')) {
      throw new ForbiddenException('Permission d’annulation insuffisante.');
    }
    if (request.status !== AdminAccountLifecycleRequestStatus.REQUESTED) {
      throw new ConflictException('Cette demande n’est plus en attente.');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.adminAccountLifecycleRequest.updateMany({
        where: { id, status: AdminAccountLifecycleRequestStatus.REQUESTED, expiresAt: { gt: now } },
        data: { status: AdminAccountLifecycleRequestStatus.CANCELLED },
      });
      if (result.count !== 1) throw new ConflictException('La demande a déjà été traitée.');
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_ACCOUNT_LIFECYCLE_CANCELLED',
        targetAccountId: request.targetAccountId,
        scope: 'ACCOUNT_LIFECYCLE',
        requestId: randomUUID(),
        reason: 'Annulation par le demandeur initial.',
        outcome: 'SUCCESS',
      });
      return tx.adminAccountLifecycleRequest.findUnique({ where: { id } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
