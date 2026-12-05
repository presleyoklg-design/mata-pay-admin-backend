import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerAuthenticatedRequest } from './customer-authenticated-request';

describe('CustomersController API contract', () => {
  let controller: CustomersController;
  let customers: {
    register: jest.Mock;
    resendVerification: jest.Mock;
    confirmEmail: jest.Mock;
    login: jest.Mock;
    getProfile: jest.Mock;
    updateProfile: jest.Mock;
    logout: jest.Mock;
  };

  beforeEach(() => {
    customers = {
      register: jest.fn(),
      resendVerification: jest.fn(),
      confirmEmail: jest.fn(),
      login: jest.fn(),
      getProfile: jest.fn(),
      updateProfile: jest.fn(),
      logout: jest.fn(),
    };
    controller = new CustomersController(customers as unknown as CustomersService);
  });

  it('forwards registration fields and the request IP', async () => {
    const body = { email: 'client@example.test', fullName: 'Client Test', password: 'StrongPass123!', phone: '+242060000000', birthDate: '1990-01-01', birthPlace: 'Brazzaville', gender: 'MAN' as never, country: 'Congo', city: 'Brazzaville' };
    const request = { ip: '192.0.2.10' } as CustomerAuthenticatedRequest;
    customers.register.mockResolvedValue({ status: 'PENDING_EMAIL_VERIFICATION' });

    await expect(controller.register(body, request)).resolves.toEqual({ status: 'PENDING_EMAIL_VERIFICATION' });
    expect(customers.register).toHaveBeenCalledWith(body, '192.0.2.10');
  });

  it('uses a safe fallback IP when the request has no IP', async () => {
    const body = { email: 'client@example.test', fullName: 'Client Test', password: 'StrongPass123!', birthDate: '1990-01-01', birthPlace: 'Brazzaville', gender: 'MAN' as never, country: 'Congo', city: 'Brazzaville' };
    customers.register.mockResolvedValue({ status: 'PENDING_EMAIL_VERIFICATION' });

    await controller.register(body, {} as CustomerAuthenticatedRequest);
    expect(customers.register).toHaveBeenCalledWith(body, 'unknown');
  });

  it('forwards resend and email confirmation requests', async () => {
    customers.resendVerification.mockResolvedValue({ status: 'PENDING_IF_ACCOUNT_EXISTS' });
    customers.confirmEmail.mockResolvedValue({ status: 'VERIFIED' });

    await controller.resendVerification({ email: 'client@example.test' });
    await controller.confirmEmail({ email: 'client@example.test', code: '123456' });

    expect(customers.resendVerification).toHaveBeenCalledWith('client@example.test');
    expect(customers.confirmEmail).toHaveBeenCalledWith('client@example.test', '123456');
  });

  it('forwards login credentials and request IP', async () => {
    const body = { email: 'client@example.test', password: 'StrongPass123!' };
    customers.login.mockResolvedValue({ accessToken: 'opaque-token' });

    await controller.login(body, { ip: '192.0.2.11' } as CustomerAuthenticatedRequest);

    expect(customers.login).toHaveBeenCalledWith(body.email, body.password, '192.0.2.11');
  });

  it('scopes profile reads and updates to the authenticated customer', async () => {
    const request = {
      customerPrincipal: { customerId: 'customer-1', sessionId: 'session-1' },
    } as CustomerAuthenticatedRequest;
    const update = { fullName: 'Updated Client', phone: '+242061111111' };

    await controller.getOwnProfile(request);
    await controller.updateOwnProfile(update, request);

    expect(customers.getProfile).toHaveBeenCalledWith('customer-1');
    expect(customers.updateProfile).toHaveBeenCalledWith('customer-1', update);
  });

  it('revokes the authenticated customer session on logout', async () => {
    const request = {
      customerPrincipal: { customerId: 'customer-1', sessionId: 'session-1' },
    } as CustomerAuthenticatedRequest;

    await expect(controller.logout(request)).resolves.toBeUndefined();
    expect(customers.logout).toHaveBeenCalledWith('customer-1', 'session-1');
  });
});
