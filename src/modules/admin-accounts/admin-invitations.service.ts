import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AdminInvitationStatus, Prisma } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { AdminAuthenticatedPrincipal } from '../auth/admin-authenticated-principal';
import { BrevoEmailService } from './brevo-email.service';

const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;
const ALLOWED_INVITATION_ROLES = new Set(['DG', 'ADM', 'RS', 'AG', 'CI', 'SEC', 'AC']);

@Injectable()
export class AdminInvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly brevo: BrevoEmailService,
    private readonly config: ConfigService,
  ) {}

  private tokenHash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async create(emailInput: string, roleCode: string, actor: AdminAuthenticatedPrincipal) {
    if (actor.status !== 'ACTIVE' ||
      !actor.permissions.includes('admin.invitations.create') ||
      !actor.permissions.includes('admin.roles.assign')) {
      throw new ForbiddenException('Droits insuffisants pour inviter un administrateur et préparer son rôle.');
    }
    const email = emailInput.trim().toLowerCase();
    const normalizedRole = roleCode.trim().toUpperCase();
    if (!ALLOWED_INVITATION_ROLES.has(normalizedRole)) {
      throw new BadRequestException('Ce rôle ne peut pas être attribué par une invitation ordinaire.');
    }

    const role = await this.prisma.role.findUnique({ where: { code: normalizedRole }, select: { id: true, code: true } });
    if (!role) throw new NotFoundException('Rôle administratif inconnu.');

    const existingAccount = await this.prisma.adminAccount.findFirst({
      where: { OR: [{ email }, { pendingEmail: email }] },
      select: { id: true },
    });
    if (existingAccount) throw new ConflictException('Cette adresse est déjà associée à un compte administratif.');

    const now = new Date();
    await this.prisma.adminInvitation.updateMany({
      where: { email, status: AdminInvitationStatus.PENDING, expiresAt: { lte: now } },
      data: { status: AdminInvitationStatus.EXPIRED },
    });
    const pending = await this.prisma.adminInvitation.findFirst({
      where: { email, status: AdminInvitationStatus.PENDING, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (pending) throw new ConflictException('Une invitation valide existe déjà pour cette adresse.');

    const token = randomBytes(32).toString('base64url');
    const id = randomUUID();
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
    const portalUrl = this.config.get<string>('ADMIN_PORTAL_URL') || 'https://mata-pay-admin-portail.onrender.com';
    if (!portalUrl) throw new ServiceUnavailableException('Le portail administrateur n’est pas configuré pour les invitations.');
    let acceptUrl: URL;
    try {
      acceptUrl = new URL('/invitation/accept', portalUrl);
    } catch {
      throw new ServiceUnavailableException('L’adresse du portail administrateur est invalide.');
    }
    acceptUrl.searchParams.set('token', token);

    const invitation = await this.prisma.$transaction(async tx => {
      const created = await tx.adminInvitation.create({
        data: {
          id,
          email,
          roleId: role.id,
          invitedByAccountId: actor.accountId,
          tokenHash: this.tokenHash(token),
          expiresAt,
        },
        select: { id: true, email: true, status: true, expiresAt: true, role: { select: { code: true } } },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId: actor.accountId,
        actorType: 'HUMAN',
        action: 'ADMIN_INVITATION_CREATED',
        targetAccountId: actor.accountId,
        scope: 'ADMIN_INVITATIONS',
        requestId: id,
        reason: 'Invitation administrative créée pour une adresse et un rôle déterminés.',
        outcome: 'SUCCESS',
      });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    try {
      await this.brevo.sendAdminInvitation(email, acceptUrl.toString(), normalizedRole, expiresAt);
    } catch {
      await this.prisma.adminInvitation.updateMany({
        where: { id, status: AdminInvitationStatus.PENDING },
        data: { status: AdminInvitationStatus.REVOKED, revokedAt: new Date() },
      });
      throw new ServiceUnavailableException('Invitation enregistrée puis neutralisée : l’envoi e-mail a échoué. Vérifiez la configuration du service e-mail.');
    }

    return {
      id: invitation.id,
      email: invitation.email,
      roleCode: invitation.role.code,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      message: 'Invitation envoyée. Le compte sera créé après validation du lien et du formulaire.',
    };
  }

  async accept(input: {
    token: string;
    email: string;
    fullName: string;
    professionalIdentifier: string;
    password: string;
  }) {
    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim().replace(/\s+/g, ' ');
    const professionalIdentifier = input.professionalIdentifier.trim();
    const invitation = await this.prisma.adminInvitation.findUnique({
      where: { tokenHash: this.tokenHash(input.token) },
      include: { role: { select: { id: true, code: true } } },
    });
    if (!invitation || invitation.email !== email || invitation.status !== AdminInvitationStatus.PENDING) {
      throw new NotFoundException('Invitation invalide, déjà utilisée ou destinée à une autre adresse.');
    }
    const now = new Date();
    if (invitation.expiresAt <= now) {
      await this.prisma.adminInvitation.updateMany({
        where: { id: invitation.id, status: AdminInvitationStatus.PENDING },
        data: { status: AdminInvitationStatus.EXPIRED },
      });
      throw new BadRequestException('Cette invitation a expiré. Demandez une nouvelle invitation.');
    }
    if (!ALLOWED_INVITATION_ROLES.has(invitation.role.code)) {
      throw new ForbiddenException('Le rôle associé à cette invitation n’est pas autorisé.');
    }
    const passwordHash = await this.auth.hashPasswordForProvisioning(input.password);
    const accountId = randomUUID();

    try {
      return await this.prisma.$transaction(async tx => {
        const current = await tx.adminInvitation.findUnique({
          where: { id: invitation.id },
          select: { status: true, expiresAt: true, email: true, roleId: true },
        });
        if (!current || current.status !== AdminInvitationStatus.PENDING ||
          current.expiresAt <= new Date() || current.email !== email) {
          throw new ConflictException('Cette invitation n’est plus utilisable.');
        }
        const account = await tx.adminAccount.create({
          data: {
            id: accountId,
            email,
            emailVerifiedAt: new Date(),
            professionalIdentifier,
            passwordHash,
            status: 'PENDING',
          },
          select: { id: true, email: true, professionalIdentifier: true, status: true, createdAt: true },
        });
        const consumed = await tx.adminInvitation.updateMany({
          where: { id: invitation.id, status: AdminInvitationStatus.PENDING, expiresAt: { gt: new Date() } },
          data: { status: AdminInvitationStatus.ACCEPTED, acceptedAt: new Date() },
        });
        if (consumed.count !== 1) throw new ConflictException('Cette invitation a déjà été utilisée.');
        // The invited role is not granted here. A separate access-change request
        // is created for independent approval after the account is activated.
        await tx.accessChangeRequest.create({
          data: {
            kind: 'ROLE_ASSIGN',
            requestedByAccountId: invitation.invitedByAccountId,
            targetAccountId: account.id,
            targetRoleId: current.roleId,
            reason: 'Attribution du rôle prévu par une invitation administrative acceptée.',
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });
        await this.audit.recordWithinTransaction(tx, {
          actorAccountId: account.id,
          actorType: 'SYSTEM',
          action: 'ADMIN_INVITATION_ACCEPTED_ACCOUNT_PENDING',
          targetAccountId: account.id,
          scope: 'ADMIN_INVITATIONS',
          requestId: invitation.id,
          reason: 'Invitation validée ; compte créé en attente de validation administrative.',
          outcome: 'SUCCESS',
        });
        return {
          status: account.status,
          account,
          roleCode: invitation.role.code,
          message: 'Votre demande est enregistrée. Le compte reste en attente d’activation et l’attribution du rôle exige une approbation indépendante.',
        };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Cette adresse ou cet identifiant professionnel est déjà utilisé.');
      }
      throw error;
    }
  }

  async revoke(invitationId: string, actor: AdminAuthenticatedPrincipal) {
    if (actor.status !== 'ACTIVE' ||
      !actor.permissions.includes('admin.invitations.revoke')) {
      throw new ForbiddenException('Permission de révocation d’invitation absente.');
    }
    const invitation = await this.prisma.adminInvitation.findUnique({ where: { id: invitationId } });
    if (!invitation || invitation.status !== AdminInvitationStatus.PENDING) {
      throw new NotFoundException('Invitation en attente introuvable.');
    }
    const changed = await this.prisma.adminInvitation.updateMany({
      where: { id: invitationId, status: AdminInvitationStatus.PENDING, expiresAt: { gt: new Date() } },
      data: { status: AdminInvitationStatus.REVOKED, revokedAt: new Date() },
    });
    if (changed.count !== 1) throw new ConflictException('Invitation déjà consommée, expirée ou révoquée.');
    await this.audit.record({
      actorAccountId: actor.accountId,
      actorType: 'HUMAN',
      action: 'ADMIN_INVITATION_REVOKED',
      targetAccountId: actor.accountId,
      scope: 'ADMIN_INVITATIONS',
      requestId: invitationId,
      reason: 'Invitation révoquée par un administrateur autorisé.',
      outcome: 'SUCCESS',
    });
    return { id: invitationId, status: AdminInvitationStatus.REVOKED };
  }
}
