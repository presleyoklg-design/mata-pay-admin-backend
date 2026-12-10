import {
  AccessChangeKind,
  AccessChangeRequestStatus,
  AdminAccountLifecycleAction,
  AdminAccountLifecycleRequestStatus,
  AdminAccountStatus,
  PrismaClient,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PendingRequestExpiryService } from '../src/modules/request-expiry/pending-request-expiry.service';
import { PrismaAuditEventStore } from '../src/modules/audit/prisma-audit-event.store';
import { AuditService } from '../src/modules/audit/audit.service';

const runPostgresIntegration = process.env.RUN_POSTGRES_INTEGRATION === 'true'
  && Boolean(process.env.DATABASE_URL);
const integrationDescribe = runPostgresIntegration ? describe : describe.skip;

integrationDescribe('PendingRequestExpiryService (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const createdAccountIds: string[] = [];
  const createdRoleIds: string[] = [];
  const createdAccessRequestIds: string[] = [];
  const createdLifecycleRequestIds: string[] = [];
  let service: PendingRequestExpiryService;

  beforeAll(async () => {
    await prisma.$connect();
    const auditStore = new PrismaAuditEventStore(prisma as any);
    const audit = new AuditService(auditStore as any);
    service = new PendingRequestExpiryService(prisma as any, audit);
  });

  afterEach(async () => {
    if (createdAccessRequestIds.length) {
      await prisma.accessChangeRequest.deleteMany({
        where: { id: { in: createdAccessRequestIds.splice(0) } },
      });
    }
    if (createdLifecycleRequestIds.length) {
      await prisma.adminAccountLifecycleRequest.deleteMany({
        where: { id: { in: createdLifecycleRequestIds.splice(0) } },
      });
    }
    if (createdRoleIds.length) {
      await prisma.role.deleteMany({ where: { id: { in: createdRoleIds.splice(0) } } });
    }
    if (createdAccountIds.length) {
      await prisma.adminAccount.deleteMany({
        where: { id: { in: createdAccountIds.splice(0) } },
      });
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function createAccount(identifier: string): Promise<string> {
    const account = await prisma.adminAccount.create({
      data: {
        professionalIdentifier: identifier,
        passwordHash: 'integration-test-hash-not-for-authentication',
        status: AdminAccountStatus.ACTIVE,
      },
      select: { id: true },
    });
    createdAccountIds.push(account.id);
    return account.id;
  }

  it('persists access-request expiry and its audit event in PostgreSQL', async () => {
    const requesterId = await createAccount(`expiry-access-requester-${randomUUID()}`);
    const targetId = await createAccount(`expiry-access-target-${randomUUID()}`);
    const role = await prisma.role.create({
      data: {
        code: `EXPIRY_TEST_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
        name: 'Integration expiry test role',
      },
      select: { id: true },
    });
    createdRoleIds.push(role.id);

    const request = await prisma.accessChangeRequest.create({
      data: {
        kind: AccessChangeKind.ROLE_ASSIGN,
        requestedByAccountId: requesterId,
        targetAccountId: targetId,
        targetRoleId: role.id,
        reason: 'PostgreSQL integration test',
        expiresAt: new Date(Date.now() - 60_000),
      },
      select: { id: true },
    });
    createdAccessRequestIds.push(request.id);

    await expect(service.expireDueRequests()).resolves.toBe(1);

    const persisted = await prisma.accessChangeRequest.findUniqueOrThrow({
      where: { id: request.id },
      select: { status: true },
    });
    expect(persisted.status).toBe(AccessChangeRequestStatus.EXPIRED);

    const auditEvent = await prisma.auditEvent.findFirst({
      where: {
        action: 'ADMIN_ACCESS_CHANGE_REQUEST_EXPIRED',
        targetAccountId: targetId,
      },
      orderBy: { occurredAt: 'desc' },
    });
    expect(auditEvent).toMatchObject({
      actorAccountId: 'SYSTEM',
      actorType: 'SYSTEM',
      outcome: 'SUCCESS',
    });
  });

  it('persists lifecycle-request expiry and its audit event in PostgreSQL', async () => {
    const requesterId = await createAccount(`expiry-lifecycle-requester-${randomUUID()}`);
    const targetId = await createAccount(`expiry-lifecycle-target-${randomUUID()}`);

    const request = await prisma.adminAccountLifecycleRequest.create({
      data: {
        action: AdminAccountLifecycleAction.SUSPEND,
        requestedByAccountId: requesterId,
        targetAccountId: targetId,
        reason: 'PostgreSQL integration test',
        expiresAt: new Date(Date.now() - 60_000),
      },
      select: { id: true },
    });
    createdLifecycleRequestIds.push(request.id);

    await expect(service.expireDueRequests()).resolves.toBe(1);

    const persisted = await prisma.adminAccountLifecycleRequest.findUniqueOrThrow({
      where: { id: request.id },
      select: { status: true },
    });
    expect(persisted.status).toBe(AdminAccountLifecycleRequestStatus.EXPIRED);

    const auditEvent = await prisma.auditEvent.findFirst({
      where: {
        action: 'ADMIN_ACCOUNT_LIFECYCLE_REQUEST_EXPIRED',
        targetAccountId: targetId,
      },
      orderBy: { occurredAt: 'desc' },
    });
    expect(auditEvent).toMatchObject({
      actorAccountId: 'SYSTEM',
      actorType: 'SYSTEM',
      outcome: 'SUCCESS',
    });
  });
});
