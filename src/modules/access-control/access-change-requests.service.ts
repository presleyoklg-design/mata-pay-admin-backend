import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  AccessChangeKind,
  AccessChangeRequestStatus,
  AdminAccountStatus,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdminAuthenticatedPrincipal } from '../auth/admin-authenticated-principal';
import { CreateAccessChangeRequestDto } from './create-access-change-request.dto';
import { AssignmentWorkflow } from './assignment-workflow';

const REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const APPROVAL_PERMISSION = 'admin.access.requests.approve';
const CANCEL_PERMISSION = 'admin.access.requests.cancel';

const REQUIRED_PERMISSION: Record<AccessChangeKind, string> = {
  ROLE_ASSIGN: 'admin.roles.assign',
  ROLE_REVOKE: 'admin.roles.revoke',
  PERMISSION_ASSIGN: 'admin.permissions.assign',
  PERMISSION_REVOKE: 'admin.permissions.revoke',
};

@Injectable()
export class AccessChangeRequestsService {
  private readonly workflow = new AssignmentWorkflow();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AdminAuthenticatedPrincipal, status?: AccessChangeRequestStatus) {
    const canReviewQueue = actor.permissions.includes(APPROVAL_PERMISSION);
    return this.prisma.accessChangeRequest.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(!canReviewQueue
          ? {
              OR: [
                { requestedByAccountId: actor.accountId },
                { targetAccountId: actor.accountId },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        requester: {
          select: { id: true, professionalIdentifier: true },
        },
        targetAccount: {
          select: { id: true, professionalIdentifier: true, status: true },
        },
        targetRole: { select: { id: true, code: true, name: true } },
        permission: { select: { id: true, code: true, description: true } },
        approver: {
          select: { id: true, professionalIdentifier: true },
        },
        rejecter: {
          select: { id: true, professionalIdentifier: true },
        },
      },
    });
  }

  async create(
    kind: AccessChangeKind,
    dto: CreateAccessChangeRequestDto,
    actor: AdminAuthenticatedPrincipal,
  ) {
    if (actor.status !== 'ACTIVE') {
      throw new ForbiddenException('Un compte actif est requis pour cette opération.');
    }
    if (!actor.permissions.includes(REQUIRED_PERMISSION[kind])) {
      throw new ForbiddenException('Permission métier insuffisante pour cette demande.');
    }

    const role = await this.prisma.role.findUnique({
      where: { code: dto.roleCode },
      select: { id: true, code: true },
    });
    if (!role) throw new NotFoundException('Rôle administratif introuvable.');

    // SA provisioning is deliberately kept outside the ordinary workflow.
    if (role.code === 'SA') {
      throw new ForbiddenException(
        'Les attributions du profil SA exigent une procédure exceptionnelle distincte.',
      );
    }

    let targetAccountId: string | null = null;
    let permissionId: string | null = null;

    if (kind === AccessChangeKind.ROLE_ASSIGN || kind === AccessChangeKind.ROLE_REVOKE) {
      if (!dto.targetAccountId || dto.permissionCode) {
        throw new BadRequestException('Une demande de rôle exige un compte cible et aucun code permission.');
      }
      if (dto.targetAccountId === actor.accountId) {
        throw new ForbiddenException('Il est interdit de modifier ses propres rôles.');
      }
      const target = await this.prisma.adminAccount.findUnique({
        where: { id: dto.targetAccountId },
        select: { id: true, status: true },
      });
      if (!target || (target.status !== AdminAccountStatus.ACTIVE && !(kind === AccessChangeKind.ROLE_ASSIGN && target.status === AdminAccountStatus.PENDING))) {
        throw new BadRequestException('Le compte cible doit être actif, sauf demande de rôle préparée pour un compte invité en attente.');
      }
      targetAccountId = target.id;
    } else {
      if (dto.targetAccountId || !dto.permissionCode) {
        throw new BadRequestException('Une demande de permission exige un code permission et aucun compte cible.');
      }
      const permission = await this.prisma.permission.findUnique({
        where: { code: dto.permissionCode },
        select: { id: true },
      });
      if (!permission) throw new NotFoundException('Permission introuvable.');
      permissionId = permission.id;
    }

    const now = new Date();
    const auditRequestId = randomUUID();
    const request = await this.prisma.$transaction(async (tx) => {
      const created = await tx.accessChangeRequest.create({
        data: {
          kind,
          requestedByAccountId: actor.accountId,
          targetAccountId,
          targetRoleId: role.id,
          permissionId,
          reason: dto.reason.trim(),
          expiresAt: new Date(now.getTime() + REQUEST_TTL_MS),
        },
        include: {
          targetRole: { select: { code: true, name: true } },
          permission: { select: { code: true } },
          targetAccount: { select: { id: true, professionalIdentifier: true } },
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_ACCESS_CHANGE_REQUESTED',
        targetAccountId: targetAccountId ?? role.id,
        scope: 'ACCESS_CONTROL',
        requestId: auditRequestId,
        reason: dto.reason.trim(),
        outcome: 'SUCCESS',
      });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return request;
  }

  async approve(id: string, actor: AdminAuthenticatedPrincipal) {
    const request = await this.prisma.accessChangeRequest.findUnique({
      where: { id },
      include: { targetRole: true, permission: true },
    });
    if (!request) throw new NotFoundException('Demande de modification introuvable.');

    if (actor.status !== 'ACTIVE' || !actor.permissions.includes(APPROVAL_PERMISSION)) {
      throw new ForbiddenException('Un compte actif disposant de la permission indépendante d’approbation est requis.');
    }

    if (request.kind === AccessChangeKind.PERMISSION_ASSIGN || request.kind === AccessChangeKind.PERMISSION_REVOKE) {
      const isMemberOfTargetRole = await this.prisma.adminAccountRole.findFirst({
        where: { adminAccountId: actor.accountId, roleId: request.targetRoleId },
        select: { adminAccountId: true },
      });
      if (isMemberOfTargetRole) {
        throw new ForbiddenException('Un membre du rôle concerné ne peut pas approuver sa propre modification de permissions.');
      }
    }

    const now = new Date();
    const targetIdentity = request.targetAccountId ?? `ROLE:${request.targetRoleId}`;
    const decision = this.workflow.evaluate(
      {
        status: request.status,
        requestedByAccountId: request.requestedByAccountId,
        targetAccountId: targetIdentity,
        approvedByAccountId: request.approvedByAccountId ?? undefined,
        expiresAt: request.expiresAt,
      },
      'APPROVE',
      { accountId: actor.accountId, kind: 'HUMAN' },
      now,
    );
    if (!decision.allowed) {
      if (decision.reason === 'REQUEST_EXPIRED') {
        await this.prisma.accessChangeRequest.updateMany({
          where: { id, status: AccessChangeRequestStatus.REQUESTED },
          data: { status: AccessChangeRequestStatus.EXPIRED },
        });
        throw new BadRequestException('La demande a expiré et ne peut plus être approuvée.');
      }
      throw new ForbiddenException(`Approbation refusée : ${decision.reason}.`);
    }

    const auditRequestId = randomUUID();
    const applied = await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.accessChangeRequest.findUnique({ where: { id } });
      if (
        !fresh ||
        fresh.status !== AccessChangeRequestStatus.REQUESTED ||
        fresh.expiresAt.getTime() <= now.getTime()
      ) {
        throw new ConflictException('La demande a déjà été traitée ou a expiré.');
      }

      await tx.accessChangeRequest.update({
        where: { id },
        data: {
          status: AccessChangeRequestStatus.APPROVED,
          approvedByAccountId: actor.accountId,
          approvedAt: now,
        },
      });

      const applyDecision = this.workflow.evaluate(
        {
          status: AccessChangeRequestStatus.APPROVED,
          requestedByAccountId: fresh.requestedByAccountId,
          targetAccountId: targetIdentity,
          approvedByAccountId: actor.accountId,
          expiresAt: fresh.expiresAt,
        },
        'APPLY',
        { accountId: 'SYSTEM', kind: 'SYSTEM' },
        now,
      );
      if (!applyDecision.allowed) {
        throw new ConflictException(`Exécution refusée : ${applyDecision.reason}.`);
      }

      if (fresh.kind === AccessChangeKind.ROLE_ASSIGN) {
        const target = await tx.adminAccount.findUnique({
          where: { id: fresh.targetAccountId! },
          select: { status: true },
        });
        if (!target || target.status !== AdminAccountStatus.ACTIVE) {
          throw new ConflictException('Le compte cible n’est plus actif.');
        }
        await tx.adminAccountRole.upsert({
          where: {
            adminAccountId_roleId: {
              adminAccountId: fresh.targetAccountId!,
              roleId: fresh.targetRoleId,
            },
          },
          create: {
            adminAccountId: fresh.targetAccountId!,
            roleId: fresh.targetRoleId,
          },
          update: {},
        });
      } else if (fresh.kind === AccessChangeKind.ROLE_REVOKE) {
        const removed = await tx.adminAccountRole.deleteMany({
          where: {
            adminAccountId: fresh.targetAccountId!,
            roleId: fresh.targetRoleId,
          },
        });
        if (removed.count === 0) {
          throw new ConflictException('Le rôle demandé n’est pas attribué au compte cible.');
        }
      } else if (fresh.kind === AccessChangeKind.PERMISSION_ASSIGN) {
        await tx.rolePermission.upsert({
          where: {
            roleId_permissionId: {
              roleId: fresh.targetRoleId,
              permissionId: fresh.permissionId!,
            },
          },
          create: {
            roleId: fresh.targetRoleId,
            permissionId: fresh.permissionId!,
          },
          update: {},
        });
      } else {
        const removed = await tx.rolePermission.deleteMany({
          where: {
            roleId: fresh.targetRoleId,
            permissionId: fresh.permissionId!,
          },
        });
        if (removed.count === 0) {
          throw new ConflictException('Cette permission n’est pas attribuée au rôle ciblé.');
        }
      }

      const appliedRequest = await tx.accessChangeRequest.update({
        where: { id },
        data: {
          status: AccessChangeRequestStatus.APPLIED,
          appliedAt: now,
        },
        include: {
          targetRole: { select: { code: true, name: true } },
          permission: { select: { code: true } },
          targetAccount: { select: { id: true, professionalIdentifier: true } },
          approver: { select: { id: true, professionalIdentifier: true } },
        },
      });

      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_ACCESS_CHANGE_APPROVED_AND_APPLIED',
        targetAccountId: request.targetAccountId ?? request.targetRoleId,
        scope: 'ACCESS_CONTROL',
        requestId: auditRequestId,
        reason: `Demande ${id} approuvée indépendamment et appliquée.`,
        outcome: 'SUCCESS',
      });
      return appliedRequest;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return applied;
  }

  async reject(id: string, reason: string, actor: AdminAuthenticatedPrincipal) {
    const request = await this.prisma.accessChangeRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException('Demande de modification introuvable.');
    if (actor.status !== 'ACTIVE' || !actor.permissions.includes(APPROVAL_PERMISSION)) {
      throw new ForbiddenException('Un compte actif disposant de la permission indépendante de décision est requis.');
    }
    if (actor.accountId === request.requestedByAccountId || actor.accountId === request.targetAccountId) {
      throw new ForbiddenException('Le demandeur et le compte cible ne peuvent pas décider de cette demande.');
    }
    if (
      request.kind === AccessChangeKind.PERMISSION_ASSIGN ||
      request.kind === AccessChangeKind.PERMISSION_REVOKE
    ) {
      const isMemberOfTargetRole = await this.prisma.adminAccountRole.findFirst({
        where: { adminAccountId: actor.accountId, roleId: request.targetRoleId },
        select: { adminAccountId: true },
      });
      if (isMemberOfTargetRole) {
        throw new ForbiddenException('Un membre du rôle concerné ne peut pas décider de la modification de ses permissions.');
      }
    }
    if (request.status !== AccessChangeRequestStatus.REQUESTED) {
      throw new ConflictException('Seules les demandes en attente peuvent être refusées.');
    }
    const now = new Date();
    if (request.expiresAt.getTime() <= now.getTime()) {
      await this.prisma.accessChangeRequest.update({
        where: { id },
        data: { status: AccessChangeRequestStatus.EXPIRED },
      });
      throw new ConflictException('La demande a expiré.');
    }

    const auditRequestId = randomUUID();
    return this.prisma.$transaction(async (tx) => {
      const rejected = await tx.accessChangeRequest.updateMany({
        where: { id, status: AccessChangeRequestStatus.REQUESTED, expiresAt: { gt: now } },
        data: {
          status: AccessChangeRequestStatus.REJECTED,
          rejectedByAccountId: actor.accountId,
        },
      });
      if (rejected.count !== 1) throw new ConflictException('La demande a déjà été traitée.');

      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_ACCESS_CHANGE_REJECTED',
        targetAccountId: request.targetAccountId ?? request.targetRoleId,
        scope: 'ACCESS_CONTROL',
        requestId: auditRequestId,
        reason: reason.trim(),
        outcome: 'SUCCESS',
      });
      return tx.accessChangeRequest.findUnique({ where: { id } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async cancel(id: string, actor: AdminAuthenticatedPrincipal) {
    if (actor.status !== 'ACTIVE' || !actor.permissions.includes(CANCEL_PERMISSION)) {
      throw new ForbiddenException('Un compte actif disposant de la permission d’annulation est requis.');
    }
    const request = await this.prisma.accessChangeRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException('Demande de modification introuvable.');
    const decision = this.workflow.evaluate(
      {
        status: request.status,
        requestedByAccountId: request.requestedByAccountId,
        targetAccountId: request.targetAccountId ?? `ROLE:${request.targetRoleId}`,
        approvedByAccountId: request.approvedByAccountId ?? undefined,
        expiresAt: request.expiresAt,
      },
      'CANCEL',
      { accountId: actor.accountId, kind: 'HUMAN' },
      new Date(),
    );
    if (!decision.allowed) throw new ForbiddenException(`Annulation refusée : ${decision.reason}.`);

    const auditRequestId = randomUUID();
    return this.prisma.$transaction(async (tx) => {
      const cancelled = await tx.accessChangeRequest.updateMany({
        where: { id, status: AccessChangeRequestStatus.REQUESTED, expiresAt: { gt: new Date() } },
        data: { status: AccessChangeRequestStatus.CANCELLED },
      });
      if (cancelled.count !== 1) throw new ConflictException('La demande a déjà été traitée.');

      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_ACCESS_CHANGE_CANCELLED',
        targetAccountId: request.targetAccountId ?? request.targetRoleId,
        scope: 'ACCESS_CONTROL',
        requestId: auditRequestId,
        reason: 'Annulation par le demandeur initial.',
        outcome: 'SUCCESS',
      });
      return tx.accessChangeRequest.findUnique({ where: { id } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
