import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  CorrectiveActionStatus,
  Prisma,
  SecurityIncidentSeverity,
  SecurityIncidentStatus,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateSecurityIncidentDto } from './create-security-incident.dto';
import { CreateSecurityIncidentReviewDto } from './create-security-incident-review.dto';
import { AssignSecurityIncidentReviewDto } from './assign-security-incident-review.dto';
import { CreateCorrectiveActionDto } from './create-corrective-action.dto';
import { UpdateCorrectiveActionDto } from './update-corrective-action.dto';
import { VerifyCorrectiveActionDto } from './verify-corrective-action.dto';
import { UpdateSecurityIncidentStatusDto } from './update-security-incident-status.dto';
import { RecordSlaDeliveryResultDto } from './record-sla-delivery-result.dto';

const ALLOWED_ACTION_TRANSITIONS: Record<CorrectiveActionStatus, readonly CorrectiveActionStatus[]> = {
  OPEN: ['IN_PROGRESS', 'BLOCKED', 'CANCELLED'],
  IN_PROGRESS: ['BLOCKED', 'AWAITING_VERIFICATION'],
  BLOCKED: ['IN_PROGRESS', 'CANCELLED'],
  AWAITING_VERIFICATION: [],
  COMPLETED: [],
  CANCELLED: [],
};

const ALLOWED_TRANSITIONS: Record<SecurityIncidentStatus, readonly SecurityIncidentStatus[]> = {
  REPORTED: ['QUALIFYING'],
  QUALIFYING: ['TAKEN_IN_CHARGE', 'IN_PROGRESS', 'WAITING'],
  TAKEN_IN_CHARGE: ['IN_PROGRESS', 'WAITING'],
  IN_PROGRESS: ['WAITING', 'RESOLVED'],
  WAITING: ['IN_PROGRESS', 'RESOLVED'],
  RESOLVED: ['CLOSED', 'REOPENED'],
  CLOSED: ['REOPENED'],
  REOPENED: ['QUALIFYING', 'TAKEN_IN_CHARGE'],
};

function firstResponseDeadline(
  severity: SecurityIncidentSeverity,
  now: Date,
): Date | null {
  // S1 and S2 are business-time SLAs. Until the institution defines its
  // working calendar and holidays, do not fabricate a calendar deadline.
  if (severity === SecurityIncidentSeverity.S1 || severity === SecurityIncidentSeverity.S2) {
    return null;
  }
  if (severity === SecurityIncidentSeverity.S3) {
    return new Date(now.getTime() + 60 * 60 * 1000);
  }
  return now; // S4: immediate, 24/7.
}

@Injectable()
export class SecurityIncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async assertIncidentAssignment(
    tx: Prisma.TransactionClient,
    incidentId: string,
    actorAccountId: string,
  ): Promise<void> {
    const incident = await tx.securityIncident.findUnique({
      where: { id: incidentId },
      select: { reporterAccountId: true, assignedToAccountId: true },
    });
    if (!incident) throw new NotFoundException('Incident introuvable.');
    if (
      incident.reporterAccountId !== actorAccountId &&
      incident.assignedToAccountId !== actorAccountId
    ) {
      throw new ForbiddenException(
        'Cet incident ne fait pas partie des signalements ou dossiers qui vous sont attribués.',
      );
    }
  }

  async queueOverdueSlaEvents(actorAccountId: string) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const overdue = await tx.securityIncident.findMany({
        where: {
          firstResponseDueAt: { not: null, lte: now },
          firstRespondedAt: null,
          status: { notIn: [SecurityIncidentStatus.RESOLVED, SecurityIncidentStatus.CLOSED] },
          severity: { in: [SecurityIncidentSeverity.S3, SecurityIncidentSeverity.S4] },
        },
        select: { id: true, reference: true, severity: true, firstResponseDueAt: true },
        take: 500,
        orderBy: { firstResponseDueAt: 'asc' },
      });
      if (overdue.length === 0) {
        return { examined: 0, queued: 0, recipients: 0, status: 'NO_OVERDUE_INCIDENTS' };
      }
      const recipients = await tx.adminAccount.findMany({
        where: {
          status: 'ACTIVE',
          roles: { some: { role: { code: { in: ['SEC', 'DG'] } } } },
        },
        select: { id: true },
      });
      const recipientAccountIds = recipients.map((account) => account.id);
      const created = await tx.securityIncidentSlaEvent.createMany({
        data: overdue.map((incident) => ({
          incidentId: incident.id,
          eventKey: `FIRST_RESPONSE_OVERDUE:${incident.id}`,
          eventType: incident.severity === SecurityIncidentSeverity.S4
            ? 'S4_IMMEDIATE_RESPONSE_OVERDUE'
            : 'S3_ONE_HOUR_RESPONSE_OVERDUE',
          recipientAccountIds,
          status: 'PENDING',
        })),
        skipDuplicates: true,
      });
      const eventKeys = overdue.map((incident) => `FIRST_RESPONSE_OVERDUE:${incident.id}`);
      const queuedEvents = await tx.securityIncidentSlaEvent.findMany({
        where: { eventKey: { in: eventKeys } },
        select: { id: true, recipientAccountIds: true },
      });
      const deliveries = queuedEvents.flatMap((event) =>
        event.recipientAccountIds.map((recipientAccountId) => ({
          eventId: event.id,
          recipientAccountId,
          status: 'PENDING',
        })),
      );
      if (deliveries.length > 0) {
        await tx.securityIncidentSlaDelivery.createMany({
          data: deliveries,
          skipDuplicates: true,
        });
      }
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId,
        actorType: 'HUMAN',
        action: 'SECURITY_INCIDENT_SLA_EVENTS_QUEUED',
        targetAccountId: overdue[0].id,
        scope: 'SECURITY_INCIDENT',
        requestId: randomUUID(),
        reason: `${created.count} événement(s) d'escalade SLA mis en file ; ${recipientAccountIds.length} destinataire(s) SEC/DG actif(s).`,
        outcome: 'SUCCESS',
      });
      return {
        examined: overdue.length,
        queued: created.count,
        recipients: recipientAccountIds.length,
        status: recipientAccountIds.length ? 'PENDING_DISPATCH' : 'PENDING_NO_ACTIVE_SEC_DG_RECIPIENT',
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }


  async claimSlaDeliveries(actorAccountId: string, limit = 50) {
    const now = new Date();
    // A worker lease expires after ten minutes; expired work can be safely reclaimed.
    const leaseExpiredAt = new Date(now.getTime() - 10 * 60_000);
    const boundedLimit = Math.max(1, Math.min(limit, 100));
    return this.prisma.$transaction(async (tx) => {
      const exhausted = await tx.securityIncidentSlaDelivery.updateMany({
        where: {
          status: 'PROCESSING',
          attempts: { gte: 5 },
          processingStartedAt: { lte: leaseExpiredAt },
        },
        data: {
          status: 'DEAD',
          processingStartedAt: null,
          nextAttemptAt: null,
          lastError: 'Lease du worker expiré après la cinquième tentative.',
        },
      });
      if (exhausted.count > 0) {
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId, actorType: 'HUMAN',
          action: 'SECURITY_INCIDENT_SLA_DELIVERIES_ABANDONED',
          targetAccountId: 'SYSTEM', scope: 'SECURITY_INCIDENT',
          requestId: randomUUID(),
          reason: `${exhausted.count} livraison(s) passées en DEAD après expiration du lease et épuisement des tentatives.`,
          outcome: 'FAILED',
        });
      }
      const pending = await tx.securityIncidentSlaDelivery.findMany({
        where: {
          OR: [
            {
              status: { in: ['PENDING', 'RETRY'] },
              AND: [{ OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] }],
            },
            {
              status: 'PROCESSING',
              attempts: { lt: 5 },
              processingStartedAt: { lte: leaseExpiredAt },
            },
          ],
        },
        orderBy: [{ createdAt: 'asc' }],
        take: boundedLimit,
        select: {
          id: true, eventId: true, recipientAccountId: true, attempts: true,
          status: true, processingStartedAt: true,
        },
      });
      const claimed = [];
      for (const item of pending) {
        const changed = await tx.securityIncidentSlaDelivery.updateMany({
          where: {
            id: item.id,
            status: item.status,
            attempts: item.attempts,
            processingStartedAt: item.processingStartedAt,
          },
          data: {
            status: 'PROCESSING',
            attempts: { increment: 1 },
            lastAttemptAt: now,
            processingStartedAt: now,
          },
        });
        if (changed.count === 1) claimed.push({ ...item, attempt: item.attempts + 1 });
      }
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId, actorType: 'HUMAN', action: 'SECURITY_INCIDENT_SLA_DELIVERIES_CLAIMED',
        targetAccountId: claimed[0]?.eventId ?? 'SYSTEM', scope: 'SECURITY_INCIDENT',
        requestId: randomUUID(),
        reason: `${claimed.length} livraison(s) SLA prises en charge ou récupérées après expiration du lease.`,
        outcome: 'SUCCESS',
      });
      return { claimed: claimed.length, deliveries: claimed };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async recordSlaDeliveryResult(
    deliveryId: string,
    dto: RecordSlaDeliveryResultDto,
    actorAccountId: string,
  ) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.securityIncidentSlaDelivery.findUnique({ where: { id: deliveryId } });
      if (!delivery) throw new NotFoundException('Livraison SLA introuvable.');
      if (delivery.status !== 'PROCESSING') {
        throw new BadRequestException('Cette livraison ne se trouve pas dans un état permettant un résultat fournisseur.');
      }
      const failed = dto.outcome === 'FAILED';
      if (!failed) {
        throw new BadRequestException('La confirmation DELIVERED est désactivée tant qu’un fournisseur réel et son mécanisme de vérification cryptographique ne sont pas configurés. Un identifiant de message seul ne constitue pas une preuve de livraison.');
      }
      const terminal = failed && delivery.attempts >= 5;
      const delayMinutes = Math.min(60, 2 ** Math.max(0, delivery.attempts - 1));
      if (!failed && !dto.providerMessageId?.trim()) {
        throw new BadRequestException('Un identifiant de confirmation du fournisseur est obligatoire pour confirmer une livraison.');
      }
      const changed = await tx.securityIncidentSlaDelivery.updateMany({
        where: { id: deliveryId, status: 'PROCESSING', attempts: delivery.attempts },
        data: {
          status: failed ? (terminal ? 'DEAD' : 'RETRY') : 'DELIVERED',
          deliveredAt: failed ? null : now,
          processingStartedAt: null,
          providerMessageId: dto.providerMessageId?.trim() ?? null,
          lastError: failed ? dto.error!.trim().slice(0, 500) : null,
          nextAttemptAt: failed && !terminal ? new Date(now.getTime() + delayMinutes * 60_000) : null,
        },
      });
      if (changed.count !== 1) {
        throw new BadRequestException('Le résultat de cette livraison a déjà été traité ou le traitement a changé.');
      }
      const updated = await tx.securityIncidentSlaDelivery.findUnique({ where: { id: deliveryId } });
      if (!updated) throw new NotFoundException('Livraison SLA introuvable après mise à jour.');
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId, actorType: 'HUMAN', action: failed ? 'SECURITY_INCIDENT_SLA_DELIVERY_FAILED' : 'SECURITY_INCIDENT_SLA_DELIVERY_CONFIRMED',
        targetAccountId: delivery.eventId, scope: 'SECURITY_INCIDENT',
        requestId: randomUUID(), reason: failed
          ? `Échec fournisseur ; tentative ${delivery.attempts}/5 ; statut ${terminal ? 'DEAD' : 'RETRY'}.`
          : 'Le fournisseur a confirmé la livraison.',
        outcome: failed ? 'FAILED' : 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async acknowledgeSlaDelivery(deliveryId: string, recipientAccountId: string) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.securityIncidentSlaDelivery.findUnique({ where: { id: deliveryId } });
      if (!delivery) throw new NotFoundException('Livraison SLA introuvable.');
      if (delivery.recipientAccountId !== recipientAccountId) {
        throw new ForbiddenException('Seul le destinataire de cette notification peut accuser réception.');
      }
      if (delivery.status !== 'DELIVERED') {
        throw new BadRequestException('Seule une notification livrée peut être accusée réception.');
      }
      if (delivery.acknowledgedAt) return delivery;

      // Conditional write guarantees that concurrent acknowledgements create one audit event only.
      const changed = await tx.securityIncidentSlaDelivery.updateMany({
        where: {
          id: deliveryId,
          recipientAccountId,
          status: 'DELIVERED',
          acknowledgedAt: null,
        },
        data: { acknowledgedAt: new Date() },
      });
      const updated = await tx.securityIncidentSlaDelivery.findUnique({ where: { id: deliveryId } });
      if (!updated) throw new NotFoundException('Livraison SLA introuvable après accusé de réception.');
      if (changed.count === 0) {
        if (updated.acknowledgedAt) return updated;
        throw new BadRequestException('L’accusé de réception n’a pas pu être enregistré ; rechargez la notification.');
      }

      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: recipientAccountId, actorType: 'HUMAN',
        action: 'SECURITY_INCIDENT_SLA_DELIVERY_ACKNOWLEDGED',
        targetAccountId: delivery.eventId, scope: 'SECURITY_INCIDENT',
        requestId: randomUUID(), reason: 'Accusé de réception confirmé par le destinataire.',
        outcome: 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async report(dto: CreateSecurityIncidentDto, reporterAccountId: string) {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const incident = await tx.securityIncident.create({
        data: {
          reference: `MP-SEC-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`,
          reporterAccountId,
          severity: dto.severity,
          category: dto.category.trim(),
          summary: dto.summary.trim(),
          description: dto.description.trim(),
          firstResponseDueAt: firstResponseDeadline(dto.severity, now),
        },
        select: {
          id: true, reference: true, severity: true, status: true,
          category: true, summary: true, firstResponseDueAt: true, createdAt: true,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: reporterAccountId,
        actorType: 'HUMAN',
        action: 'SECURITY_INCIDENT_REPORTED',
        targetAccountId: incident.id,
        scope: 'SECURITY_INCIDENT',
        requestId: randomUUID(),
        reason: 'Signalement d’un incident de sécurité.',
        outcome: 'SUCCESS',
      });
      return incident;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async list(status: SecurityIncidentStatus | undefined, actorAccountId: string, permissions: readonly string[]) {
    const canReadAll = permissions.includes('admin.security.incidents.read_all');
    return this.prisma.securityIncident.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(!canReadAll ? { OR: [
          { reporterAccountId: actorAccountId },
          { assignedToAccountId: actorAccountId },
          { reviewerAccountId: actorAccountId },
        ] } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
      select: {
        id: true,
        reference: true,
        severity: true,
        status: true,
        category: true,
        summary: true,
        reporterAccountId: true,
        assignedToAccountId: true,
        reviewerAccountId: true,
        firstResponseDueAt: true,
        firstRespondedAt: true,
        resolvedAt: true,
        closedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getById(id: string, actorAccountId: string, permissions: readonly string[]) {
    const canReadAll = permissions.includes('admin.security.incidents.read_all');
    const incident = await this.prisma.securityIncident.findFirst({
      where: {
        id,
        ...(!canReadAll ? { OR: [
          { reporterAccountId: actorAccountId },
          { assignedToAccountId: actorAccountId },
          { reviewerAccountId: actorAccountId },
        ] } : {}),
      },
      include: {
        correctiveActions: { orderBy: { createdAt: 'asc' } },
        postIncidentReview: true,
      },
    });
    if (!incident) throw new NotFoundException('Incident introuvable.');
    return incident;
  }


  async assign(
    id: string,
    assignedToAccountId: string,
    actorAccountId: string,
    permissions: readonly string[],
  ) {
    if (!permissions.includes('admin.security.incidents.assign')) {
      throw new ForbiddenException('La permission distincte d’affectation des incidents est requise.');
    }
    return this.prisma.$transaction(async (tx) => {
      const [incident, actor, assignee] = await Promise.all([
        tx.securityIncident.findUnique({
          where: { id },
          select: { reporterAccountId: true, assignedToAccountId: true, status: true },
        }),
        tx.adminAccount.findUnique({ where: { id: actorAccountId }, select: { status: true } }),
        tx.adminAccount.findUnique({ where: { id: assignedToAccountId }, select: { status: true } }),
      ]);
      if (!incident) throw new NotFoundException('Incident introuvable.');
      if (!actor || actor.status !== 'ACTIVE') {
        throw new ForbiddenException('Seul un administrateur actif peut affecter un incident.');
      }
      if (!assignee || assignee.status !== 'ACTIVE') {
        throw new BadRequestException('Le responsable désigné doit être un administrateur actif.');
      }
      if (assignedToAccountId === incident.reporterAccountId) {
        throw new BadRequestException('Le déclarant ne peut pas être désigné comme responsable du même incident.');
      }
      if (incident.status === SecurityIncidentStatus.CLOSED) {
        throw new BadRequestException('Un incident clôturé ne peut pas être réaffecté.');
      }
      const changed = await tx.securityIncident.updateMany({
        where: { id, assignedToAccountId: incident.assignedToAccountId },
        data: { assignedToAccountId },
      });
      if (changed.count !== 1) {
        throw new BadRequestException('L’affectation a été modifiée simultanément. Rechargez le dossier.');
      }
      const updated = await tx.securityIncident.findUniqueOrThrow({
        where: { id },
        select: { id: true, reference: true, assignedToAccountId: true, status: true, updatedAt: true },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId,
        actorType: 'HUMAN',
        action: 'SECURITY_INCIDENT_ASSIGNED',
        targetAccountId: id,
        scope: 'SECURITY_INCIDENT',
        requestId: randomUUID(),
        reason: 'Affectation ou réaffectation du dossier à un administrateur actif.',
        outcome: 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async assignReviewer(
    id: string,
    dto: AssignSecurityIncidentReviewDto,
    actorAccountId: string,
    actorRoleCodes: readonly string[],
    permissions: readonly string[],
  ) {
    if (!permissions.includes('admin.security.incidents.assign_reviewer')) {
      throw new ForbiddenException('La permission distincte de désignation du réviseur est requise.');
    }
    if (!actorRoleCodes.includes('SEC') && !actorRoleCodes.includes('DG')) {
      throw new ForbiddenException('La désignation du réviseur est réservée aux profils SEC ou DG autorisés.');
    }
    return this.prisma.$transaction(async (tx) => {
      const [incident, actor, reviewer] = await Promise.all([
        tx.securityIncident.findUnique({
          where: { id },
          select: {
            reporterAccountId: true,
            assignedToAccountId: true,
            reviewerAccountId: true,
            status: true,
            correctiveActions: { select: { ownerAccountId: true } },
            postIncidentReview: { select: { id: true } },
          },
        }),
        tx.adminAccount.findUnique({ where: { id: actorAccountId }, select: { status: true } }),
        tx.adminAccount.findUnique({
          where: { id: dto.reviewerAccountId },
          select: { id: true, status: true, roles: { select: { role: { select: { code: true } } } } },
        }),
      ]);
      if (!incident) throw new NotFoundException('Incident introuvable.');
      if (!actor || actor.status !== 'ACTIVE') throw new ForbiddenException('Un administrateur actif est requis.');
      if (!reviewer || reviewer.status !== 'ACTIVE' || !reviewer.roles.some((item) => item.role.code === 'CI')) {
        throw new BadRequestException('Le réviseur doit être un administrateur actif possédant le profil CI.');
      }
      if (
        dto.reviewerAccountId === incident.reporterAccountId ||
        dto.reviewerAccountId === incident.assignedToAccountId ||
        incident.correctiveActions.some((action) => action.ownerAccountId === dto.reviewerAccountId)
      ) {
        throw new BadRequestException('Le réviseur doit être indépendant du déclarant, du responsable de traitement et des responsables d’actions correctives.');
      }
      if (incident.status === SecurityIncidentStatus.CLOSED || incident.postIncidentReview) {
        throw new BadRequestException('Le réviseur ne peut pas être modifié après clôture ou réalisation de la revue post-incident.');
      }
      const changed = await tx.securityIncident.updateMany({
        where: { id, reviewerAccountId: incident.reviewerAccountId },
        data: { reviewerAccountId: dto.reviewerAccountId },
      });
      if (changed.count !== 1) throw new BadRequestException('La désignation du réviseur a changé simultanément. Rechargez le dossier.');
      const updated = await tx.securityIncident.findUniqueOrThrow({
        where: { id },
        select: { id: true, reference: true, reviewerAccountId: true, updatedAt: true },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId, actorType: 'HUMAN', action: 'SECURITY_INCIDENT_REVIEWER_ASSIGNED',
        targetAccountId: id, scope: 'SECURITY_INCIDENT', requestId: randomUUID(),
        reason: 'Désignation ou remplacement du réviseur indépendant CI.',
        outcome: 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async updateStatus(
    id: string,
    dto: UpdateSecurityIncidentStatusDto,
    actorAccountId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.securityIncident.findUnique({
        where: { id },
        include: { postIncidentReview: true },
      });
      if (!current) throw new NotFoundException('Incident introuvable.');
      if (current.reporterAccountId !== actorAccountId && current.assignedToAccountId !== actorAccountId) {
        throw new ForbiddenException('Cet incident ne vous est pas attribué.');
      }
      if (!ALLOWED_TRANSITIONS[current.status].includes(dto.status)) {
        throw new BadRequestException(`Transition interdite : ${current.status} vers ${dto.status}.`);
      }
      if (dto.status === SecurityIncidentStatus.RESOLVED && !dto.resolutionSummary?.trim()) {
        throw new BadRequestException('Un résumé de résolution est obligatoire.');
      }
      if (
        dto.status === SecurityIncidentStatus.CLOSED &&
        (current.severity === SecurityIncidentSeverity.S3 || current.severity === SecurityIncidentSeverity.S4) &&
        !current.postIncidentReview
      ) {
        throw new BadRequestException('Une revue post-incident est obligatoire avant la clôture des incidents S3 et S4.');
      }
      const now = new Date();
      const changed = await tx.securityIncident.updateMany({
        where: { id, status: current.status },
        data: {
          status: dto.status,
          ...(current.firstRespondedAt === null && dto.status !== SecurityIncidentStatus.REPORTED ? { firstRespondedAt: now } : {}),
          ...(dto.status === SecurityIncidentStatus.RESOLVED ? { resolvedAt: now, resolutionSummary: dto.resolutionSummary!.trim() } : {}),
          ...(dto.status === SecurityIncidentStatus.CLOSED ? { closedAt: now } : {}),
          ...(dto.status === SecurityIncidentStatus.REOPENED ? { resolvedAt: null, closedAt: null, resolutionSummary: null } : {}),
        },
      });
      if (changed.count !== 1) {
        throw new BadRequestException('L’incident a été modifié simultanément. Rechargez-le avant de réessayer.');
      }
      const updated = await tx.securityIncident.findUniqueOrThrow({ where: { id } });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId,
        actorType: 'HUMAN',
        action: 'SECURITY_INCIDENT_STATUS_CHANGED',
        targetAccountId: id,
        scope: 'SECURITY_INCIDENT',
        requestId: randomUUID(),
        reason: `Statut modifié de ${current.status} vers ${dto.status}.`,
        outcome: 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async createCorrectiveAction(
    incidentId: string,
    dto: CreateCorrectiveActionDto,
    actorAccountId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const incident = await tx.securityIncident.findUnique({ where: { id: incidentId }, select: { status: true, reporterAccountId: true, assignedToAccountId: true, reviewerAccountId: true } });
      if (!incident) throw new NotFoundException('Incident introuvable.');
      if (incident.reporterAccountId !== actorAccountId && incident.assignedToAccountId !== actorAccountId) {
        throw new ForbiddenException('Cet incident ne vous est pas attribué.');
      }
      if (incident.status === SecurityIncidentStatus.CLOSED) {
        throw new BadRequestException('Impossible d’ajouter une action à un incident clôturé.');
      }
      const owner = await tx.adminAccount.findUnique({
        where: { id: dto.ownerAccountId }, select: { id: true, status: true },
      });
      if (!owner || owner.status !== 'ACTIVE') {
        throw new BadRequestException('Le responsable désigné doit être un administrateur actif.');
      }
      if (incident.reviewerAccountId && dto.ownerAccountId === incident.reviewerAccountId) {
        throw new BadRequestException('Le réviseur indépendant ne peut pas être responsable de l’action corrective.');
      }
      const action = await tx.securityCorrectiveAction.create({
        data: {
          incidentId, title: dto.title.trim(), description: dto.description.trim(),
          ownerAccountId: dto.ownerAccountId, dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId, actorType: 'HUMAN', action: 'SECURITY_CORRECTIVE_ACTION_CREATED',
        targetAccountId: incidentId, scope: 'SECURITY_INCIDENT', requestId: randomUUID(),
        reason: 'Création d’une action corrective avec responsable désigné.', outcome: 'SUCCESS',
      });
      return action;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async updateCorrectiveAction(
    incidentId: string,
    actionId: string,
    dto: UpdateCorrectiveActionDto,
    actorAccountId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.securityCorrectiveAction.findUnique({ where: { id: actionId } });
      if (!current || current.incidentId !== incidentId) throw new NotFoundException('Action corrective introuvable.');
      await this.assertIncidentAssignment(tx, incidentId, actorAccountId);
      if (!ALLOWED_ACTION_TRANSITIONS[current.status].includes(dto.status)) {
        throw new BadRequestException(`Transition d’action interdite : ${current.status} vers ${dto.status}.`);
      }
      if (dto.status === CorrectiveActionStatus.AWAITING_VERIFICATION && !dto.evidenceRef?.trim()) {
        throw new BadRequestException('Une référence de preuve est obligatoire pour soumettre l’action à vérification.');
      }
      const changed = await tx.securityCorrectiveAction.updateMany({
        where: { id: actionId, incidentId, status: current.status },
        data: {
          status: dto.status,
          ...(dto.status === CorrectiveActionStatus.AWAITING_VERIFICATION
            ? { evidenceRef: dto.evidenceRef!.trim() }
            : dto.evidenceRef ? { evidenceRef: dto.evidenceRef.trim() } : {}),
        },
      });
      if (changed.count !== 1) throw new BadRequestException('L’action a été modifiée simultanément. Rechargez-la avant de réessayer.');
      const updated = await tx.securityCorrectiveAction.findUniqueOrThrow({ where: { id: actionId } });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId, actorType: 'HUMAN', action: 'SECURITY_CORRECTIVE_ACTION_UPDATED',
        targetAccountId: incidentId, scope: 'SECURITY_INCIDENT', requestId: randomUUID(),
        reason: `Action corrective modifiée vers le statut ${dto.status}.`, outcome: 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async verifyCorrectiveAction(
    incidentId: string,
    actionId: string,
    dto: VerifyCorrectiveActionDto,
    reviewerAccountId: string,
    roleCodes: readonly string[],
  ) {
    if (!roleCodes.includes('CI')) throw new ForbiddenException('La vérification indépendante est réservée au profil CI.');
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.securityCorrectiveAction.findUnique({ where: { id: actionId } });
      if (!current || current.incidentId !== incidentId) throw new NotFoundException('Action corrective introuvable.');
      const [incident, reviewer] = await Promise.all([
        tx.securityIncident.findUnique({ where: { id: incidentId }, select: { reviewerAccountId: true } }),
        tx.adminAccount.findUnique({ where: { id: reviewerAccountId }, select: { status: true } }),
      ]);
      if (!incident || incident.reviewerAccountId !== reviewerAccountId) {
        throw new ForbiddenException('Seul le réviseur CI désigné pour cet incident peut vérifier les actions.');
      }
      if (!reviewer || reviewer.status !== 'ACTIVE') {
        throw new ForbiddenException('Le compte du réviseur CI doit être actif au moment de la vérification.');
      }
      if (current.ownerAccountId === reviewerAccountId) {
        throw new ForbiddenException('Le responsable de l’action corrective ne peut pas vérifier sa propre action.');
      }
      if (current.status !== CorrectiveActionStatus.AWAITING_VERIFICATION) {
        throw new BadRequestException('Cette action ne nécessite pas actuellement de vérification.');
      }
      if (!current.evidenceRef) throw new BadRequestException('Aucune preuve n’est jointe à cette action.');
      const now = new Date();
      const nextStatus = dto.approved ? CorrectiveActionStatus.COMPLETED : CorrectiveActionStatus.IN_PROGRESS;
      const changed = await tx.securityCorrectiveAction.updateMany({
        where: { id: actionId, incidentId, status: CorrectiveActionStatus.AWAITING_VERIFICATION },
        data: {
          status: nextStatus, verificationNote: dto.note.trim(), verifiedAt: now,
          verifiedByAccountId: reviewerAccountId, ...(dto.approved ? { completedAt: now } : { completedAt: null }),
        },
      });
      if (changed.count !== 1) throw new BadRequestException('Cette action a déjà été vérifiée ou modifiée. Rechargez-la.');
      const updated = await tx.securityCorrectiveAction.findUniqueOrThrow({ where: { id: actionId } });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: reviewerAccountId, actorType: 'HUMAN',
        action: dto.approved ? 'SECURITY_CORRECTIVE_ACTION_VERIFIED' : 'SECURITY_CORRECTIVE_ACTION_REJECTED',
        targetAccountId: incidentId, scope: 'SECURITY_INCIDENT', requestId: randomUUID(),
        reason: dto.approved
          ? 'Preuve d’action corrective vérifiée indépendamment par CI.'
          : 'Preuve d’action corrective refusée par CI ; action renvoyée en cours.',
        outcome: 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async createPostIncidentReview(
    id: string,
    dto: CreateSecurityIncidentReviewDto,
    reviewerAccountId: string,
    roleCodes: readonly string[],
  ) {
    if (!roleCodes.includes('CI')) throw new ForbiddenException('La revue indépendante est réservée au profil CI.');
    return this.prisma.$transaction(async (tx) => {
      const incident = await tx.securityIncident.findUnique({ where: { id }, include: { postIncidentReview: true } });
      if (!incident) throw new NotFoundException('Incident introuvable.');
      if (incident.reviewerAccountId !== reviewerAccountId) {
        throw new ForbiddenException('Seul le réviseur CI désigné pour cet incident peut réaliser la revue.');
      }
      const reviewer = await tx.adminAccount.findUnique({
        where: { id: reviewerAccountId }, select: { status: true },
      });
      if (!reviewer || reviewer.status !== 'ACTIVE') {
        throw new ForbiddenException('Le compte du réviseur CI doit être actif au moment de la revue.');
      }
      if (incident.reporterAccountId === reviewerAccountId || incident.assignedToAccountId === reviewerAccountId) {
        throw new ForbiddenException('Le réviseur ne peut pas être le déclarant ou le responsable opérationnel.');
      }
      if (incident.severity !== SecurityIncidentSeverity.S3 && incident.severity !== SecurityIncidentSeverity.S4) {
        throw new BadRequestException('La revue obligatoire concerne les incidents S3 et S4.');
      }
      if (incident.status !== SecurityIncidentStatus.RESOLVED) {
        throw new BadRequestException('La revue intervient après la résolution de l’incident.');
      }
      if (incident.postIncidentReview) throw new BadRequestException('Une revue post-incident existe déjà.');
      const review = await tx.securityIncidentReview.create({
        data: {
          incidentId: id, reviewerAccountId, findings: dto.findings.trim(),
          rootCause: dto.rootCause.trim(), lessonsLearned: dto.lessonsLearned.trim(),
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: reviewerAccountId, actorType: 'HUMAN',
        action: 'SECURITY_INCIDENT_POST_REVIEW_CREATED', targetAccountId: id,
        scope: 'SECURITY_INCIDENT', requestId: randomUUID(),
        reason: 'Revue post-incident indépendante réalisée par le profil CI.', outcome: 'SUCCESS',
      });
      return review;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
