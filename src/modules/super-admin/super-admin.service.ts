import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class SuperAdminService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Read-only technical/governance overview. It intentionally excludes
   * individual customer records, secrets, credentials and transaction details.
   */
  async getOverview() {
    const [
      adminAccounts,
      activeAdmins,
      pendingAdmins,
      suspendedAdmins,
      customers,
      activeCustomers,
      openRegisters,
      pendingCashOperations,
      confirmedCashOperations,
      securityIncidents,
      pendingAccessRequests,
    ] = await Promise.all([
      this.prisma.adminAccount.count(),
      this.prisma.adminAccount.count({ where: { status: 'ACTIVE' } }),
      this.prisma.adminAccount.count({ where: { status: 'PENDING' } }),
      this.prisma.adminAccount.count({ where: { status: 'SUSPENDED' } }),
      this.prisma.customerAccount.count(),
      this.prisma.customerAccount.count({ where: { status: 'ACTIVE' } }),
      this.prisma.cashRegister.count({ where: { status: 'OPEN' } }),
      this.prisma.cashOperation.count({ where: { status: 'PENDING_CONFIRMATION' } }),
      this.prisma.cashOperation.count({ where: { status: 'CONFIRMED' } }),
      this.prisma.securityIncident.count({ where: { status: { notIn: ['CLOSED', 'RESOLVED'] } } }),
      this.prisma.accessChangeRequest.count({ where: { status: 'REQUESTED' } }),
    ]);

    return {
      generatedAt: new Date().toISOString(),
      financialMode: 'simulation-only' as const,
      operationalReadiness: 'NOT_AUTHORIZED_FOR_REAL_MONEY' as const,
      administrators: {
        total: adminAccounts,
        active: activeAdmins,
        pending: pendingAdmins,
        suspended: suspendedAdmins,
      },
      customers: { total: customers, active: activeCustomers },
      cash: {
        openRegisters,
        pendingOperations: pendingCashOperations,
        confirmedOperations: confirmedCashOperations,
      },
      security: { incidentsToFollowUp: securityIncidents },
      governance: { pendingAccessChangeRequests: pendingAccessRequests },
      restrictions: [
        'Aucun accès global aux dossiers individuels n’est accordé par ce tableau.',
        'Aucun secret, mot de passe, jeton ou code MFA n’est exposé.',
        'Les opérations financières restent en simulation.',
      ],
    };
  }
}