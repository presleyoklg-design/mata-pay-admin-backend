import { AdminAccountsController } from './admin-accounts.controller';

describe('AdminAccountsController', () => {
  it('uses only the authenticated principal account id', async () => {
    const accounts = { getOwnProfile: jest.fn().mockResolvedValue({ id: 'a-1' }) };
    const emailVerification = { request: jest.fn(), confirm: jest.fn() };
    const controller = new AdminAccountsController(accounts as never, emailVerification as never);

    await expect(
      controller.getOwnProfile({
        adminPrincipal: {
          accountId: 'a-1',
          status: 'ACTIVE',
          permissions: ['admin.profile.read'],
          roleCodes: ['AG'],
          sessionId: 'session-1',
        },
      }),
    ).resolves.toEqual({ id: 'a-1' });

    expect(accounts.getOwnProfile).toHaveBeenCalledWith('a-1');
  });
});
