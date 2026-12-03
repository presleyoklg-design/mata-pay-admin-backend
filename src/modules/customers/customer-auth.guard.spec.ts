import { createHash } from 'node:crypto';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { CustomerAuthGuard } from './customer-auth.guard';

describe('CustomerAuthGuard', () => {
  const token = 'A'.repeat(43);
  const tokenHash = createHash('sha256').update(token).digest('hex');
  let prisma: { customerSession: { findUnique: jest.Mock } };
  let guard: CustomerAuthGuard;

  function context(authorization?: string): ExecutionContext {
    const request: { headers: { authorization?: string }; customerPrincipal?: unknown } = {
      headers: authorization ? { authorization } : {},
    };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
      request,
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    prisma = { customerSession: { findUnique: jest.fn() } };
    guard = new CustomerAuthGuard(prisma as never);
  });

  it('rejects requests without a customer bearer token', async () => {
    await expect(guard.canActivate(context())).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.customerSession.findUnique).not.toHaveBeenCalled();
  });

  it('attaches only the customer identity after database session validation', async () => {
    prisma.customerSession.findUnique.mockResolvedValue({
      id: 'session-1',
      customerAccountId: 'customer-1',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      customerAccount: { status: 'ACTIVE' },
    });
    const ctx = context(`Bearer ${token}`);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    const request = ctx.switchToHttp().getRequest() as { customerPrincipal?: unknown };
    expect(request.customerPrincipal).toEqual({ customerId: 'customer-1', sessionId: 'session-1' });
    expect(prisma.customerSession.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { tokenHash },
    }));
  });

  it.each([
    ['revoked session', { revokedAt: new Date(), expiresAt: new Date(Date.now() + 60_000), customerAccount: { status: 'ACTIVE' } }],
    ['expired session', { revokedAt: null, expiresAt: new Date(Date.now() - 60_000), customerAccount: { status: 'ACTIVE' } }],
    ['suspended customer', { revokedAt: null, expiresAt: new Date(Date.now() + 60_000), customerAccount: { status: 'SUSPENDED' } }],
  ])('rejects a %s', async (_label, values) => {
    prisma.customerSession.findUnique.mockResolvedValue({
      id: 'session-1', customerAccountId: 'customer-1', ...values,
    });
    await expect(guard.canActivate(context(`Bearer ${token}`))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
