import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class AdminAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(from?: string, to?: string) {
    const end = to ? new Date(to) : new Date();
    const start = from ? new Date(from) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      throw new BadRequestException('Période statistique invalide.');
    }
    const period = { gte: start, lte: end };
    const [adminAccounts, activeAdmins, customerAccounts, activeCustomers, newCustomers, openIncidents, taskGroups, tasksCreated, completedTasks] =
      await Promise.all([
        this.prisma.adminAccount.count(),
        this.prisma.adminAccount.count({ where: { status: 'ACTIVE' } }),
        this.prisma.customerAccount.count(),
        this.prisma.customerAccount.count({ where: { status: 'ACTIVE' } }),
        this.prisma.customerAccount.count({ where: { createdAt: period } }),
        this.prisma.securityIncident.count({ where: { status: { notIn: ['RESOLVED', 'CLOSED'] } } }),
        this.prisma.adminTask.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.adminTask.count({ where: { createdAt: period } }),
        this.prisma.adminTask.count({ where: { status: 'COMPLETED', updatedAt: period } }),
      ]);

    const taskCounts = {
      TODO: 0,
      IN_PROGRESS: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const group of taskGroups) taskCounts[group.status] = group._count._all;

    return {
      generatedAt: new Date().toISOString(),
      period: { from: start.toISOString(), to: end.toISOString() },
      source: 'POSTGRESQL_LIVE_COUNTS',
      customers: {
        total: customerAccounts,
        active: activeCustomers,
        newInPeriod: newCustomers,
      },
      administrators: {
        total: adminAccounts,
        active: activeAdmins,
      },
      tasks: {
        createdInPeriod: tasksCreated,
        completedInPeriod: completedTasks,
        byStatus: taskCounts,
      },
      security: {
        openIncidents,
      },
      financialOperations: {
        available: false,
        note: 'Les opérations financières restent simulées ; aucun volume monétaire réel n’est calculé ici.',
      },
    };
  }
}
