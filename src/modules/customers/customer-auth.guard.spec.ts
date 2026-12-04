import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { CustomerAuthGuard } from './customer-auth.guard';
import { CustomersService } from './customers.service';

describe('CustomerAuthGuard', () => {
  const authenticateToken = jest.fn();
  const service = { authenticateToken } as unknown as CustomersService;
  const guard = new CustomerAuthGuard(service);

  const makeContext = (authorization?: string) => {
    const request: { headers: { authorization?: string }; customerPrincipal?: unknown } = {
      headers: authorization ? { authorization } : {},
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { context, request };
  };

  beforeEach(() => {
    authenticateToken.mockReset();
  });

  it('rejects a request without a Bearer session', async () => {
    const { context } = makeContext();
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authenticateToken).not.toHaveBeenCalled();
  });

  it('rejects malformed bearer tokens before consulting the session store', async () => {
    const { context } = makeContext('Bearer invalid-token');
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authenticateToken).not.toHaveBeenCalled();
  });

  it('rejects an expired, revoked or unknown session', async () => {
    authenticateToken.mockResolvedValue(null);
    const { context } = makeContext('Bearer ' + 'a'.repeat(43));
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authenticateToken).toHaveBeenCalledWith('a'.repeat(43));
  });

  it('attaches only the server-verified customer principal', async () => {
    const principal = { customerId: 'customer-1', sessionId: 'session-1' };
    authenticateToken.mockResolvedValue(principal);
    const { context, request } = makeContext('Bearer ' + 'b'.repeat(43));

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.customerPrincipal).toEqual(principal);
  });
});
