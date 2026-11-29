import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { CustomerService } from './customer.service';

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly customers: CustomerService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<any>();
    const authorization = request?.headers?.authorization;
    const match = typeof authorization === 'string'
      ? /^Bearer ([A-Za-z0-9_-]{40,64})$/.exec(authorization)
      : null;
    if (!match) throw new UnauthorizedException('Session client requise.');
    const principal = await this.customers.authenticate(match[1]);
    if (!principal) throw new UnauthorizedException('Session client invalide ou expirée.');
    request.customerPrincipal = principal;
    return true;
  }
}
