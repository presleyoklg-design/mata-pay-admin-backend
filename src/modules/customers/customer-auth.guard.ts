import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { CustomerAuthenticatedRequest } from './customer-authenticated-principal';
import { CustomersService } from './customers.service';

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly customers: CustomersService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CustomerAuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const match = typeof authorization === 'string'
      ? /^Bearer ([A-Za-z0-9_-]{40,64})$/.exec(authorization)
      : null;
    if (!match) throw new UnauthorizedException('Session client requise.');
    const principal = await this.customers.authenticateToken(match[1]);
    if (!principal) throw new UnauthorizedException('Session client invalide ou expirée.');
    request.customerPrincipal = principal;
    return true;
  }
}
