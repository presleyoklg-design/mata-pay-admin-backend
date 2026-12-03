import { NotImplementedException } from '@nestjs/common';
import { AdminAccountsController } from './admin-accounts.controller';

describe('AdminAccountsController', () => {
  const principal = {
    accountId: 'a-1',
    status: 'ACTIVE' as const,
    permissions: ['admin.profile.read'],
    roleCodes: ['AG'],
    sessionId: 'session-1',
  };

  it('uses only the authenticated principal account id', async () => {
    const accounts = { getOwnProfile: jest.fn().mockResolvedValue({ id: 'a-1' }) };
    const emailVerification = { request: jest.fn(), confirm: jest.fn() };
    const controller = new AdminAccountsController(accounts as never, emailVerification as never);

    await expect(
      controller.getOwnProfile({ adminPrincipal: principal }),
    ).resolves.toEqual({ id: 'a-1' });

    expect(accounts.getOwnProfile).toHaveBeenCalledWith('a-1');
  });

  it('uses the authenticated account for its own email verification request', async () => {
    const accounts = { getOwnProfile: jest.fn() };
    const emailVerification = {
      request: jest.fn().mockResolvedValue({ status: 'PENDING' }),
      confirm: jest.fn(),
    };
    const controller = new AdminAccountsController(accounts as never, emailVerification as never);

    await expect(controller.requestOwnEmailVerification(
      { email: 'new-address@example.test' } as never,
      { adminPrincipal: principal } as never,
    )).resolves.toEqual({ status: 'PENDING' });

    expect(emailVerification.request).toHaveBeenCalledWith('a-1', 'new-address@example.test');
  });

  it('confirms email verification for the authenticated account only', async () => {
    const accounts = { getOwnProfile: jest.fn() };
    const emailVerification = {
      request: jest.fn(),
      confirm: jest.fn().mockResolvedValue({ status: 'VERIFIED' }),
    };
    const controller = new AdminAccountsController(accounts as never, emailVerification as never);

    await expect(controller.confirmOwnEmailVerification(
      { code: '123456' } as never,
      { adminPrincipal: principal } as never,
    )).resolves.toEqual({ status: 'VERIFIED' });

    expect(emailVerification.confirm).toHaveBeenCalledWith('a-1', '123456');
  });

  it('keeps the global account directory disabled until organization scopes exist', () => {
    const controller = new AdminAccountsController({} as never, {} as never);

    expect(() => controller.listAccounts()).toThrow(NotImplementedException);
  });
});
