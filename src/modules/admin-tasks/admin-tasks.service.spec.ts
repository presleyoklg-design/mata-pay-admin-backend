import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdminTasksService } from './admin-tasks.service';

describe('AdminTasksService security boundaries', () => {
  const prisma = {
    adminAccount: { findFirst: jest.fn() },
    adminTask: { findMany: jest.fn() },
  } as unknown as PrismaService;
  const audit = {} as AuditService;
  const service = new AdminTasksService(prisma, audit);

  beforeEach(() => jest.clearAllMocks());

  it('rejects assigning a task to another administrator before database access when org scopes are not configured', async () => {
    await expect(
      service.create(
        {
          title: 'Contrôle journalier',
          assignedToAccountId: '00000000-0000-4000-8000-000000000002',
        },
        '00000000-0000-4000-8000-000000000001',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.adminAccount.findFirst).not.toHaveBeenCalled();
  });

  it('rejects invalid calendar month values', async () => {
    await expect(
      service.calendar('00000000-0000-4000-8000-000000000001', '2026-13'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.adminTask.findMany).not.toHaveBeenCalled();
  });
});
