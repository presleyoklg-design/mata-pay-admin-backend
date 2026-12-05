import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdminTasksService } from './admin-tasks.service';

describe('AdminTasksService security boundaries', () => {
  const prisma = {
    adminAccount: { findFirst: jest.fn() },
    adminOrgMembership: { findMany: jest.fn() },
    orgUnit: { findMany: jest.fn() },
    adminTask: { findMany: jest.fn(), count: jest.fn(), groupBy: jest.fn() },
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

  it('accepts a valid calendar month', async () => {
    const findMany = prisma.adminTask.findMany as jest.Mock;
    findMany.mockResolvedValue([]);
    await expect(service.calendar('00000000-0000-4000-8000-000000000001', '2026-12'))
      .resolves.toEqual({ month: '2026-12', timezone: 'UTC', days: [] });
  });

  it('rejects malformed date filters before querying the database', async () => {
    await expect(
      service.listOwn(
        '00000000-0000-4000-8000-000000000001',
        'not-a-date',
        undefined,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.adminTask.findMany).not.toHaveBeenCalled();
  });

  it('rejects a date range whose start is after its end', async () => {
    await expect(
      service.listOwn(
        '00000000-0000-4000-8000-000000000001',
        '2026-12-10T00:00:00.000Z',
        '2026-12-01T00:00:00.000Z',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.adminTask.findMany).not.toHaveBeenCalled();
  });

  it('always scopes the personal task list to the authenticated administrator', async () => {
    const findMany = prisma.adminTask.findMany as jest.Mock;
    findMany.mockResolvedValue([]);

    await service.listOwn(
      '00000000-0000-4000-8000-000000000001',
      '2026-12-01T00:00:00.000Z',
      '2026-12-31T23:59:59.999Z',
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          assignedToAccountId: '00000000-0000-4000-8000-000000000001',
          dueAt: {
            gte: new Date('2026-12-01T00:00:00.000Z'),
            lte: new Date('2026-12-31T23:59:59.999Z'),
          },
        }),
      }),
    );
  });
});
