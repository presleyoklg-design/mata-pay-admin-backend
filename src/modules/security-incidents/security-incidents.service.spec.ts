import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { SecurityIncidentSeverity, SecurityIncidentStatus } from '@prisma/client';
import { SecurityIncidentsService } from './security-incidents.service';

describe('SecurityIncidentsService', () => {
  const prisma = {
    securityIncident: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    securityIncidentReview: {
      create: jest.fn(),
    },
    securityIncidentSlaEvent: {
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
    securityIncidentSlaDelivery: {
      createMany: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    securityCorrectiveAction: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    adminAccount: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const audit = { record: jest.fn(), recordWithinTransaction: jest.fn() };
  let service: SecurityIncidentsService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new SecurityIncidentsService(prisma as any, audit as any);
    audit.record.mockResolvedValue({});
    audit.recordWithinTransaction.mockResolvedValue({});
    prisma.$transaction.mockImplementation((callback: (tx: any) => unknown) => callback(prisma));
  });

  it('queues overdue S3/S4 SLA events once for active SEC/DG recipients', async () => {
    prisma.securityIncident.findMany.mockResolvedValue([
      {
        id: 'incident-s3',
        reference: 'MP-SEC-S3',
        severity: SecurityIncidentSeverity.S3,
        firstResponseDueAt: new Date(Date.now() - 60_000),
      },
      {
        id: 'incident-s4',
        reference: 'MP-SEC-S4',
        severity: SecurityIncidentSeverity.S4,
        firstResponseDueAt: new Date(Date.now() - 60_000),
      },
    ]);
    prisma.adminAccount.findMany.mockResolvedValue([{ id: 'sec-id' }, { id: 'dg-id' }]);
    prisma.securityIncidentSlaEvent.createMany.mockResolvedValue({ count: 2 });
    prisma.securityIncidentSlaEvent.findMany.mockResolvedValue([
      { id: 'event-s3', recipientAccountIds: ['sec-id', 'dg-id'] },
      { id: 'event-s4', recipientAccountIds: ['sec-id', 'dg-id'] },
    ]);
    prisma.securityIncidentSlaDelivery.createMany.mockResolvedValue({ count: 4 });

    await expect(service.queueOverdueSlaEvents('operator-id')).resolves.toMatchObject({
      examined: 2,
      queued: 2,
      recipients: 2,
      status: 'PENDING_DISPATCH',
    });

    expect(prisma.securityIncidentSlaEvent.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skipDuplicates: true,
        data: expect.arrayContaining([
          expect.objectContaining({
            incidentId: 'incident-s3',
            eventKey: 'FIRST_RESPONSE_OVERDUE:incident-s3',
            eventType: 'S3_ONE_HOUR_RESPONSE_OVERDUE',
            recipientAccountIds: ['sec-id', 'dg-id'],
          }),
          expect.objectContaining({
            incidentId: 'incident-s4',
            eventKey: 'FIRST_RESPONSE_OVERDUE:incident-s4',
            eventType: 'S4_IMMEDIATE_RESPONSE_OVERDUE',
          }),
        ]),
      }),
    );
    expect(prisma.securityIncidentSlaDelivery.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true, data: expect.arrayContaining([
        expect.objectContaining({ eventId: 'event-s3', recipientAccountId: 'sec-id', status: 'PENDING' }),
      ]) }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'SECURITY_INCIDENT_SLA_EVENTS_QUEUED' }),
    );
  });

  it('rejects delivery confirmation even when an unverified provider message id is supplied', async () => {
    prisma.securityIncidentSlaDelivery.findUnique.mockResolvedValue({
      id: 'delivery-id', eventId: 'event-id', attempts: 1, status: 'PROCESSING',
    });
    await expect(service.recordSlaDeliveryResult(
      'delivery-id',
      { outcome: 'DELIVERED', providerMessageId: 'unverified-message-id' },
      'worker-id',
    )).rejects.toThrow('fournisseur réel et son mécanisme de vérification cryptographique');
    expect(prisma.securityIncidentSlaDelivery.updateMany).not.toHaveBeenCalled();
  });

  it('records a provider failure with a conditional retry update', async () => {
    prisma.securityIncidentSlaDelivery.findUnique
      .mockResolvedValueOnce({
        id: 'delivery-id', eventId: 'event-id', attempts: 2, status: 'PROCESSING',
      })
      .mockResolvedValueOnce({
        id: 'delivery-id', eventId: 'event-id', attempts: 2, status: 'RETRY',
        lastError: 'Provider unavailable',
      });
    prisma.securityIncidentSlaDelivery.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.recordSlaDeliveryResult(
      'delivery-id',
      { outcome: 'FAILED', error: 'Provider unavailable' },
      'worker-id',
    )).resolves.toMatchObject({ status: 'RETRY' });

    expect(prisma.securityIncidentSlaDelivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'delivery-id', status: 'PROCESSING', attempts: 2 },
        data: expect.objectContaining({
          status: 'RETRY',
          lastError: 'Provider unavailable',
          processingStartedAt: null,
        }),
      }),
    );
  });

  it('rejects a stale provider failure after another worker changed the delivery', async () => {
    prisma.securityIncidentSlaDelivery.findUnique.mockResolvedValue({
      id: 'delivery-id', eventId: 'event-id', attempts: 2, status: 'PROCESSING',
    });
    prisma.securityIncidentSlaDelivery.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.recordSlaDeliveryResult(
      'delivery-id',
      { outcome: 'FAILED', error: 'Provider unavailable' },
      'worker-id',
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

  it('allows an authenticated administrator to report an incident', async () => {
    prisma.securityIncident.create.mockResolvedValue({
      id: 'incident-id',
      reference: 'MP-SEC-20261130-ABC123',
      severity: SecurityIncidentSeverity.S3,
      status: SecurityIncidentStatus.REPORTED,
      category: 'ACCESS',
      summary: 'Suspicious access attempt',
      firstResponseDueAt: new Date(),
      createdAt: new Date(),
    });

    const result = await service.report(
      {
        severity: SecurityIncidentSeverity.S3,
        category: ' ACCESS ',
        summary: ' Suspicious access attempt ',
        description: 'A suspicious access attempt was observed.',
      },
      'admin-id',
    );

    expect(result.id).toBe('incident-id');
    expect(prisma.securityIncident.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          reporterAccountId: 'admin-id',
          category: 'ACCESS',
          summary: 'Suspicious access attempt',
        }),
      }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'SECURITY_INCIDENT_REPORTED' }),
    );
  });

  it('assigns an incident only with the distinct permission and audits atomically', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      reporterAccountId: 'reporter-id',
      assignedToAccountId: null,
      status: SecurityIncidentStatus.REPORTED,
    });
    prisma.adminAccount.findUnique
      .mockResolvedValueOnce({ status: 'ACTIVE' })
      .mockResolvedValueOnce({ status: 'ACTIVE' });
    prisma.securityIncident.updateMany.mockResolvedValue({ count: 1 });
    prisma.securityIncident.findUniqueOrThrow.mockResolvedValue({
      id: 'incident-id',
      reference: 'MP-SEC-20261201-ABC123',
      assignedToAccountId: 'sec-id',
      status: SecurityIncidentStatus.REPORTED,
      updatedAt: new Date(),
    });

    await expect(service.assign(
      'incident-id',
      'sec-id',
      'manager-id',
      ['admin.security.incidents.assign'],
    )).resolves.toMatchObject({ assignedToAccountId: 'sec-id' });

    expect(prisma.securityIncident.updateMany).toHaveBeenCalledWith({
      where: { id: 'incident-id', assignedToAccountId: null },
      data: { assignedToAccountId: 'sec-id' },
    });
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'SECURITY_INCIDENT_ASSIGNED' }),
    );
  });

  it('rejects incident assignment without the dedicated permission', async () => {
    await expect(service.assign(
      'incident-id',
      'sec-id',
      'manager-id',
      ['admin.security.incidents.manage'],
    )).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an inactive assignee and never updates the incident', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      reporterAccountId: 'reporter-id',
      assignedToAccountId: null,
      status: SecurityIncidentStatus.REPORTED,
    });
    prisma.adminAccount.findUnique
      .mockResolvedValueOnce({ status: 'ACTIVE' })
      .mockResolvedValueOnce({ status: 'SUSPENDED' });

    await expect(service.assign(
      'incident-id',
      'suspended-id',
      'manager-id',
      ['admin.security.incidents.assign'],
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.securityIncident.updateMany).not.toHaveBeenCalled();
    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

  it('prevents assigning an incident to its own reporter', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      reporterAccountId: 'reporter-id',
      assignedToAccountId: null,
      status: SecurityIncidentStatus.REPORTED,
    });
    prisma.adminAccount.findUnique
      .mockResolvedValueOnce({ status: 'ACTIVE' })
      .mockResolvedValueOnce({ status: 'ACTIVE' });

    await expect(service.assign(
      'incident-id',
      'reporter-id',
      'manager-id',
      ['admin.security.incidents.assign'],
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.securityIncident.updateMany).not.toHaveBeenCalled();
  });

  it('designates an active CI reviewer independently and audits the assignment', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      reporterAccountId: 'reporter-id',
      assignedToAccountId: 'sec-id',
      reviewerAccountId: null,
      status: SecurityIncidentStatus.RESOLVED,
      correctiveActions: [{ ownerAccountId: 'owner-id' }],
    });
    prisma.adminAccount.findUnique
      .mockResolvedValueOnce({ status: 'ACTIVE' })
      .mockResolvedValueOnce({
        id: 'ci-id', status: 'ACTIVE', roles: [{ role: { code: 'CI' } }],
      });
    prisma.securityIncident.updateMany.mockResolvedValue({ count: 1 });
    prisma.securityIncident.findUniqueOrThrow.mockResolvedValue({
      id: 'incident-id', reference: 'MP-SEC-20261201-ABC123',
      reviewerAccountId: 'ci-id', updatedAt: new Date(),
    });

    await expect(service.assignReviewer(
      'incident-id', { reviewerAccountId: 'ci-id' }, 'dg-id', ['DG'],
      ['admin.security.incidents.assign_reviewer'],
    )).resolves.toMatchObject({ reviewerAccountId: 'ci-id' });

    expect(prisma.securityIncident.updateMany).toHaveBeenCalledWith({
      where: { id: 'incident-id', reviewerAccountId: null },
      data: { reviewerAccountId: 'ci-id' },
    });
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'SECURITY_INCIDENT_REVIEWER_ASSIGNED' }),
    );
  });

  it('freezes reviewer assignment after the post-incident review is completed', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      reporterAccountId: 'reporter-id',
      assignedToAccountId: 'sec-id',
      reviewerAccountId: 'old-ci-id',
      status: SecurityIncidentStatus.RESOLVED,
      correctiveActions: [],
      postIncidentReview: { id: 'review-id' },
    });
    prisma.adminAccount.findUnique
      .mockResolvedValueOnce({ status: 'ACTIVE' })
      .mockResolvedValueOnce({ id: 'new-ci-id', status: 'ACTIVE', roles: [{ role: { code: 'CI' } }] });

    await expect(service.assignReviewer(
      'incident-id', { reviewerAccountId: 'new-ci-id' }, 'dg-id', ['DG'],
      ['admin.security.incidents.assign_reviewer'],
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.securityIncident.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a reviewer who does not hold the active CI role', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      reporterAccountId: 'reporter-id', assignedToAccountId: 'sec-id',
      reviewerAccountId: null, status: SecurityIncidentStatus.RESOLVED,
      correctiveActions: [],
    });
    prisma.adminAccount.findUnique
      .mockResolvedValueOnce({ status: 'ACTIVE' })
      .mockResolvedValueOnce({ id: 'not-ci', status: 'ACTIVE', roles: [{ role: { code: 'SEC' } }] });

    await expect(service.assignReviewer(
      'incident-id', { reviewerAccountId: 'not-ci' }, 'dg-id', ['DG'],
      ['admin.security.incidents.assign_reviewer'],
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.securityIncident.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a CI reviewer who is also the incident reporter', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      reporterAccountId: 'ci-id', assignedToAccountId: 'sec-id',
      reviewerAccountId: null, status: SecurityIncidentStatus.RESOLVED,
      correctiveActions: [],
    });
    prisma.adminAccount.findUnique
      .mockResolvedValueOnce({ status: 'ACTIVE' })
      .mockResolvedValueOnce({ id: 'ci-id', status: 'ACTIVE', roles: [{ role: { code: 'CI' } }] });

    await expect(service.assignReviewer(
      'incident-id', { reviewerAccountId: 'ci-id' }, 'dg-id', ['DG'],
      ['admin.security.incidents.assign_reviewer'],
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.securityIncident.updateMany).not.toHaveBeenCalled();
  });

  it('rejects an invalid status transition', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      id: 'incident-id',
      reporterAccountId: 'admin-id',
      status: SecurityIncidentStatus.REPORTED,
      severity: SecurityIncidentSeverity.S2,
      postIncidentReview: null,
    });

    await expect(
      service.updateStatus(
        'incident-id',
        { status: SecurityIncidentStatus.CLOSED },
        'admin-id',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.securityIncident.updateMany).not.toHaveBeenCalled();
  });

  it('prevents changing the status of an incident outside the caller assignment', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      id: 'incident-id',
      reporterAccountId: 'another-admin',
      assignedToAccountId: 'sec-admin',
      status: SecurityIncidentStatus.REPORTED,
      severity: SecurityIncidentSeverity.S2,
      firstRespondedAt: null,
      postIncidentReview: null,
    });

    await expect(
      service.updateStatus(
        'incident-id',
        { status: SecurityIncidentStatus.QUALIFYING },
        'unrelated-admin',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.securityIncident.updateMany).not.toHaveBeenCalled();
    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

  it('requires a post-incident review before closing S3 incidents', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      id: 'incident-id',
      reporterAccountId: 'reporter-id',
      assignedToAccountId: 'sec-id',
      reviewerAccountId: 'ci-admin-id',
      status: SecurityIncidentStatus.RESOLVED,
      severity: SecurityIncidentSeverity.S3,
      postIncidentReview: null,
    });

    await expect(
      service.updateStatus(
        'incident-id',
        { status: SecurityIncidentStatus.CLOSED },
        'sec-id',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('records an incident and its audit event through the same transaction client', async () => {
    const incident = {
      id: 'incident-id',
      reference: 'MP-SEC-20261201-ABC123',
      severity: SecurityIncidentSeverity.S2,
      status: SecurityIncidentStatus.REPORTED,
      category: 'ACCESS',
      summary: 'Access issue',
      firstResponseDueAt: null,
      createdAt: new Date(),
    };
    prisma.securityIncident.create.mockResolvedValue(incident);

    await expect(service.report({
      severity: SecurityIncidentSeverity.S2,
      category: 'ACCESS',
      summary: 'Access issue',
      description: 'A documented access issue.',
    }, 'reporter-id')).resolves.toEqual(incident);

    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ isolationLevel: 'Serializable' }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'SECURITY_INCIDENT_REPORTED' }),
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('does not return a successful report when audit recording fails', async () => {
    prisma.securityIncident.create.mockResolvedValue({ id: 'incident-id' });
    audit.recordWithinTransaction.mockRejectedValue(new Error('audit unavailable'));

    await expect(service.report({
      severity: SecurityIncidentSeverity.S2,
      category: 'ACCESS',
      summary: 'Access issue',
      description: 'A documented access issue.',
    }, 'reporter-id')).rejects.toThrow('audit unavailable');
  });

  it('uses a conditional status update and audits it in the same transaction', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      id: 'incident-id',
      reporterAccountId: 'admin-id',
      status: SecurityIncidentStatus.REPORTED,
      severity: SecurityIncidentSeverity.S2,
      firstRespondedAt: null,
      postIncidentReview: null,
    });
    prisma.securityIncident.updateMany.mockResolvedValue({ count: 1 });
    prisma.securityIncident.findUniqueOrThrow.mockResolvedValue({
      id: 'incident-id', status: SecurityIncidentStatus.QUALIFYING,
    });

    await expect(service.updateStatus(
      'incident-id',
      { status: SecurityIncidentStatus.QUALIFYING },
      'admin-id',
    )).resolves.toMatchObject({ status: SecurityIncidentStatus.QUALIFYING });

    expect(prisma.securityIncident.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'incident-id', status: SecurityIncidentStatus.REPORTED },
      }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ action: 'SECURITY_INCIDENT_STATUS_CHANGED' }),
    );
  });

  it('rejects a concurrent status change instead of overwriting it', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      id: 'incident-id',
      reporterAccountId: 'admin-id',
      status: SecurityIncidentStatus.REPORTED,
      severity: SecurityIncidentSeverity.S2,
      firstRespondedAt: null,
      postIncidentReview: null,
    });
    prisma.securityIncident.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.updateStatus(
      'incident-id',
      { status: SecurityIncidentStatus.QUALIFYING },
      'admin-id',
    )).rejects.toBeInstanceOf(BadRequestException);

    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

  it('limits incident listing to incidents reported by or assigned to the current administrator', async () => {
    prisma.securityIncident.findMany.mockResolvedValue([]);

    await service.list(undefined, 'admin-id', ['admin.security.incidents.read']);

    expect(prisma.securityIncident.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { reporterAccountId: 'admin-id' },
            { assignedToAccountId: 'admin-id' },
            { reviewerAccountId: 'admin-id' },
          ],
        },
      }),
    );
  });

  it('allows global incident listing only with the separate read_all permission', async () => {
    prisma.securityIncident.findMany.mockResolvedValue([]);

    await service.list(undefined, 'auditor-id', [
      'admin.security.incidents.read',
      'admin.security.incidents.read_all',
    ]);

    expect(prisma.securityIncident.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it('does not disclose an incident outside the caller scope by identifier', async () => {
    prisma.securityIncident.findFirst.mockResolvedValue(null);

    await expect(
      service.getById('other-incident', 'admin-id', ['admin.security.incidents.read']),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.securityIncident.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'other-incident',
          OR: [
            { reporterAccountId: 'admin-id' },
            { assignedToAccountId: 'admin-id' },
            { reviewerAccountId: 'admin-id' },
          ],
        },
      }),
    );
  });

  it('returns not found for an unknown incident', async () => {
    prisma.securityIncident.findFirst.mockResolvedValue(null);
    await expect(service.getById('missing', 'admin-id', ['admin.security.incidents.read'])).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('allows only the CI role to create an independent S3/S4 review', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      id: 'incident-id',
      reporterAccountId: 'reporter-id',
      assignedToAccountId: 'sec-id',
      reviewerAccountId: 'ci-admin-id',
      status: SecurityIncidentStatus.RESOLVED,
      severity: SecurityIncidentSeverity.S3,
      postIncidentReview: null,
      correctiveActions: [],
    });
    prisma.adminAccount.findUnique.mockResolvedValue({ status: 'ACTIVE' });
    prisma.securityIncidentReview.create.mockResolvedValue({
      id: 'review-id',
      incidentId: 'incident-id',
    });

    await expect(
      service.createPostIncidentReview(
        'incident-id',
        {
          findings: 'Findings documented after independent verification.',
          rootCause: 'The root cause was identified and documented.',
          lessonsLearned: 'Access controls require an additional validation step.',
        },
        'ci-admin-id',
        ['CI'],
      ),
    ).resolves.toMatchObject({ id: 'review-id' });

    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        action: 'SECURITY_INCIDENT_POST_REVIEW_CREATED',
        actorAccountId: 'ci-admin-id',
      }),
    );
  });

  it('rejects post-incident review from a non-CI role', async () => {
    await expect(
      service.createPostIncidentReview(
        'incident-id',
        {
          findings: 'Findings documented after independent verification.',
          rootCause: 'The root cause was identified and documented.',
          lessonsLearned: 'Access controls require an additional validation step.',
        },
        'admin-id',
        ['SEC'],
      ),
    ).rejects.toThrow('La revue indépendante est réservée au profil CI.');

    expect(prisma.securityIncident.findUnique).not.toHaveBeenCalled();
  });

  it('requires evidence before submitting a corrective action for verification', async () => {
    prisma.securityCorrectiveAction.findUnique.mockResolvedValue({
      id: 'action-id', incidentId: 'incident-id', status: 'IN_PROGRESS',
    });
    prisma.securityIncident.findUnique.mockResolvedValue({
      reporterAccountId: 'sec-admin-id', assignedToAccountId: null,
    });

    await expect(
      service.updateCorrectiveAction(
        'incident-id',
        'action-id',
        { status: 'AWAITING_VERIFICATION' as any },
        'sec-admin-id',
      ),
    ).rejects.toThrow('Une référence de preuve est obligatoire');

    expect(prisma.securityCorrectiveAction.updateMany).not.toHaveBeenCalled();
  });

  it('does not assign corrective work to an inactive administrator', async () => {
    prisma.securityIncident.findUnique.mockResolvedValue({
      id: 'incident-id',
      reporterAccountId: 'sec-admin-id',
      assignedToAccountId: null,
      status: SecurityIncidentStatus.IN_PROGRESS,
      severity: SecurityIncidentSeverity.S2,
      postIncidentReview: null,
      correctiveActions: [],
    });
    prisma.adminAccount.findUnique.mockResolvedValue({
      id: 'owner-id',
      status: 'SUSPENDED',
    });

    await expect(
      service.createCorrectiveAction(
        'incident-id',
        {
          title: 'Apply additional access control',
          description: 'Review and correct the access control configuration.',
          ownerAccountId: 'owner-id',
        },
        'sec-admin-id',
      ),
    ).rejects.toThrow('Le responsable désigné doit être un administrateur actif.');

    expect(prisma.securityCorrectiveAction.create).not.toHaveBeenCalled();
  });

  it('prevents a corrective action owner from verifying their own work', async () => {
    prisma.securityCorrectiveAction.findUnique.mockResolvedValue({
      id: 'action-id',
      incidentId: 'incident-id',
      ownerAccountId: 'ci-admin-id',
      status: 'AWAITING_VERIFICATION',
      evidenceRef: 'evidence-2026-001',
    });
    prisma.securityIncident.findUnique.mockResolvedValue({ reviewerAccountId: 'ci-admin-id' });
    prisma.adminAccount.findUnique.mockResolvedValue({ status: 'ACTIVE' });

    await expect(service.verifyCorrectiveAction(
      'incident-id',
      'action-id',
      { approved: true, note: 'Evidence checked.' },
      'ci-admin-id',
      ['CI'],
    )).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.securityCorrectiveAction.updateMany).not.toHaveBeenCalled();
    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

  it('requires CI verification before marking a corrective action completed', async () => {
    prisma.securityCorrectiveAction.findUnique.mockResolvedValue({
      id: 'action-id',
      incidentId: 'incident-id',
      status: 'AWAITING_VERIFICATION',
      evidenceRef: 'evidence-2026-001',
    });
    prisma.securityIncident.findUnique.mockResolvedValue({ reviewerAccountId: 'ci-admin-id' });
    prisma.adminAccount.findUnique.mockResolvedValue({ status: 'ACTIVE' });
    prisma.securityCorrectiveAction.updateMany.mockResolvedValue({ count: 1 });
    prisma.securityCorrectiveAction.findUniqueOrThrow.mockResolvedValue({
      id: 'action-id', status: 'COMPLETED', verifiedByAccountId: 'ci-admin-id',
    });

    await expect(
      service.verifyCorrectiveAction(
        'incident-id',
        'action-id',
        { approved: true, note: 'Evidence checked and verified independently.' },
        'ci-admin-id',
        ['CI'],
      ),
    ).resolves.toMatchObject({ status: 'COMPLETED' });

    expect(prisma.securityCorrectiveAction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'AWAITING_VERIFICATION' }),
        data: expect.objectContaining({ status: 'COMPLETED', verifiedByAccountId: 'ci-admin-id' }),
      }),
    );
  });

  it('reclaims an expired worker lease and increments the attempt count', async () => {
    const expiredAt = new Date(Date.now() - 11 * 60_000);
    prisma.securityIncidentSlaDelivery.findMany.mockResolvedValue([{
      id: 'delivery-id', eventId: 'event-id', recipientAccountId: 'sec-id',
      attempts: 1, status: 'PROCESSING', processingStartedAt: expiredAt,
    }]);
    prisma.securityIncidentSlaDelivery.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.claimSlaDeliveries('worker-id')).resolves.toMatchObject({
      claimed: 1,
      deliveries: [expect.objectContaining({ id: 'delivery-id', attempt: 2 })],
    });
    expect(prisma.securityIncidentSlaDelivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'delivery-id', status: 'PROCESSING', attempts: 1, processingStartedAt: expiredAt,
        }),
        data: expect.objectContaining({ status: 'PROCESSING', attempts: { increment: 1 } }),
      }),
    );
  });

  it('marks an expired delivery DEAD when its five attempts are exhausted', async () => {
    prisma.securityIncidentSlaDelivery.updateMany.mockResolvedValue({ count: 1 });
    prisma.securityIncidentSlaDelivery.findMany.mockResolvedValue([]);

    await expect(service.claimSlaDeliveries('worker-id')).resolves.toMatchObject({
      claimed: 0, deliveries: [],
    });
    expect(prisma.securityIncidentSlaDelivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'PROCESSING', attempts: { gte: 5 } }),
        data: expect.objectContaining({ status: 'DEAD', processingStartedAt: null }),
      }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma, expect.objectContaining({ action: 'SECURITY_INCIDENT_SLA_DELIVERIES_ABANDONED' }),
    );
  });


  it('records a recipient acknowledgement once with a conditional update', async () => {
    prisma.securityIncidentSlaDelivery.findUnique
      .mockResolvedValueOnce({
        id: 'delivery-id', eventId: 'event-id', recipientAccountId: 'sec-id',
        status: 'DELIVERED', acknowledgedAt: null,
      })
      .mockResolvedValueOnce({
        id: 'delivery-id', eventId: 'event-id', recipientAccountId: 'sec-id',
        status: 'DELIVERED', acknowledgedAt: new Date(),
      });
    prisma.securityIncidentSlaDelivery.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.acknowledgeSlaDelivery('delivery-id', 'sec-id'))
      .resolves.toMatchObject({ status: 'DELIVERED', acknowledgedAt: expect.any(Date) });

    expect(prisma.securityIncidentSlaDelivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'delivery-id', recipientAccountId: 'sec-id',
          status: 'DELIVERED', acknowledgedAt: null,
        },
      }),
    );
    expect(audit.recordWithinTransaction).toHaveBeenCalledTimes(1);
    expect(audit.recordWithinTransaction).toHaveBeenCalledWith(
      prisma, expect.objectContaining({ action: 'SECURITY_INCIDENT_SLA_DELIVERY_ACKNOWLEDGED' }),
    );
  });

  it('does not create a duplicate audit event for a concurrent acknowledgement', async () => {
    prisma.securityIncidentSlaDelivery.findUnique
      .mockResolvedValueOnce({
        id: 'delivery-id', eventId: 'event-id', recipientAccountId: 'sec-id',
        status: 'DELIVERED', acknowledgedAt: null,
      })
      .mockResolvedValueOnce({
        id: 'delivery-id', eventId: 'event-id', recipientAccountId: 'sec-id',
        status: 'DELIVERED', acknowledgedAt: new Date(),
      });
    prisma.securityIncidentSlaDelivery.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.acknowledgeSlaDelivery('delivery-id', 'sec-id'))
      .resolves.toMatchObject({ acknowledgedAt: expect.any(Date) });

    expect(audit.recordWithinTransaction).not.toHaveBeenCalled();
  });

});
