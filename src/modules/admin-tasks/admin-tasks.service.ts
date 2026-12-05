import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AdminTaskStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateAdminTaskDto } from './dto/create-admin-task.dto';

const TASK_TRANSITIONS: Record<AdminTaskStatus, readonly AdminTaskStatus[]> = {
  TODO: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['TODO', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

@Injectable()
export class AdminTasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private dateRange(from?: string, to?: string) {
    const start = from ? new Date(from) : undefined;
    const end = to ? new Date(to) : undefined;
    if ((start && Number.isNaN(start.getTime())) || (end && Number.isNaN(end.getTime()))) {
      throw new BadRequestException('Période de calendrier invalide.');
    }
    if (start && end && start > end) {
      throw new BadRequestException('La date de début doit précéder la date de fin.');
    }
    return {
      ...(start || end ? {
        dueAt: {
          ...(start ? { gte: start } : {}),
          ...(end ? { lte: end } : {}),
        },
      } : {}),
    };
  }

  async create(dto: CreateAdminTaskDto, actorAccountId: string) {
    const assignedToAccountId = dto.assignedToAccountId ?? actorAccountId;
    // Cross-account assignment is intentionally blocked until administrator
    // organizational units and their server-side membership scopes exist.
    if (assignedToAccountId !== actorAccountId) {
      throw new ForbiddenException(
        'L’affectation à un autre administrateur sera activée après configuration des unités organisationnelles et de leurs périmètres.',
      );
    }
    const assignee = await this.prisma.adminAccount.findFirst({
      where: { id: assignedToAccountId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!assignee) throw new BadRequestException('Le compte administrateur destinataire est introuvable ou inactif.');

    const dueAt = dto.dueAt ? new Date(dto.dueAt) : null;
    if (dueAt && Number.isNaN(dueAt.getTime())) throw new BadRequestException('Échéance invalide.');

    return this.prisma.$transaction(async (tx) => {
      const task = await tx.adminTask.create({
        data: {
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          priority: dto.priority ?? 'NORMAL',
          dueAt,
          createdByAccountId: actorAccountId,
          assignedToAccountId,
        },
      });
      await tx.adminTaskEvent.create({
        data: {
          taskId: task.id,
          actorAccountId,
          action: 'CREATED',
          toStatus: 'TODO',
          note: 'Tâche créée et inscrite au calendrier.',
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId,
        actorType: 'HUMAN',
        action: 'ADMIN_TASK_CREATED',
        targetAccountId: task.id,
        scope: 'ADMIN_TASKS',
        requestId: randomUUID(),
        reason: `Création d'une tâche attribuée à un compte administrateur actif ; priorité ${task.priority}.`,
        outcome: 'SUCCESS',
      });
      return task;
    });
  }

  async listOwn(actorAccountId: string, from?: string, to?: string, status?: AdminTaskStatus) {
    return this.prisma.adminTask.findMany({
      where: {
        assignedToAccountId: actorAccountId,
        ...this.dateRange(from, to),
        ...(status ? { status } : {}),
      },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async listTeam(from?: string, to?: string, status?: AdminTaskStatus) {
    return this.prisma.adminTask.findMany({
      where: {
        ...this.dateRange(from, to),
        ...(status ? { status } : {}),
      },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
      include: {
        assignee: { select: { id: true, professionalIdentifier: true } },
        events: { orderBy: { createdAt: 'asc' } },
      },
    });
  }

  async calendar(actorAccountId: string, month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new BadRequestException('Le mois doit respecter le format YYYY-MM.');
    }
    const start = new Date(`${month}-01T00:00:00.000Z`);
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const tasks = await this.prisma.adminTask.findMany({
      where: {
        assignedToAccountId: actorAccountId,
        OR: [
          { dueAt: { gte: start, lt: end } },
          { dueAt: null, createdAt: { gte: start, lt: end } },
        ],
      },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
    const grouped = new Map<string, typeof tasks>();
    for (const task of tasks) {
      const date = (task.dueAt ?? task.createdAt).toISOString().slice(0, 10);
      grouped.set(date, [...(grouped.get(date) ?? []), task]);
    }
    return {
      month,
      timezone: 'UTC',
      days: [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, dayTasks]) => ({
        date,
        total: dayTasks.length,
        completed: dayTasks.filter((task) => task.status === 'COMPLETED').length,
        tasks: dayTasks,
      })),
    };
  }

  async updateStatus(
    taskId: string,
    status: AdminTaskStatus,
    note: string | undefined,
    actorAccountId: string,
    permissions: readonly string[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const task = await tx.adminTask.findUnique({ where: { id: taskId } });
      if (!task) throw new NotFoundException('Tâche introuvable.');
      const mayManage = permissions.includes('admin.tasks.manage');
      if (task.assignedToAccountId !== actorAccountId && !mayManage) {
        throw new ForbiddenException('Vous ne pouvez modifier que les tâches qui vous sont attribuées.');
      }
      if (!TASK_TRANSITIONS[task.status].includes(status)) {
        throw new BadRequestException('Cette transition de statut est interdite. Les tâches terminées ou annulées restent dans l’historique.');
      }
      const now = new Date();
      const updated = await tx.adminTask.update({
        where: { id: taskId },
        data: {
          status,
          completedAt: status === 'COMPLETED' ? now : null,
          completedByAccountId: status === 'COMPLETED' ? actorAccountId : null,
        },
      });
      await tx.adminTaskEvent.create({
        data: {
          taskId,
          actorAccountId,
          action: 'STATUS_CHANGED',
          fromStatus: task.status,
          toStatus: status,
          note: note?.trim() || null,
        },
      });
      await this.audit.recordWithinTransaction(tx, {
        actorAccountId,
        actorType: 'HUMAN',
        action: 'ADMIN_TASK_STATUS_CHANGED',
        targetAccountId: taskId,
        scope: 'ADMIN_TASKS',
        requestId: randomUUID(),
        reason: `Statut de la tâche modifié de ${task.status} vers ${status}.`,
        outcome: 'SUCCESS',
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async history(taskId: string, actorAccountId: string, permissions: readonly string[]) {
    const task = await this.prisma.adminTask.findUnique({
      where: { id: taskId },
      select: { id: true, assignedToAccountId: true, createdByAccountId: true },
    });
    if (!task) throw new NotFoundException('Tâche introuvable.');
    if (
      task.assignedToAccountId !== actorAccountId &&
      task.createdByAccountId !== actorAccountId &&
      !permissions.includes('admin.tasks.read.all') &&
      !permissions.includes('admin.tasks.manage')
    ) {
      throw new ForbiddenException('Historique non autorisé.');
    }
    return this.prisma.adminTaskEvent.findMany({
      where: { taskId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
