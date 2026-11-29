import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_ROUTE } from '../../common/decorators/public.decorator';
import { AdminAuthenticatedRequest } from './admin-authenticated-principal';
import { AuthService } from './auth.service';

/**
 * Fail-closed authentication boundary.
 *
 * Public routes are explicitly marked. Every other route requires a valid,
 * unexpired, non-revoked database session for an ACTIVE account.
 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_ROUTE,
      [context.getHandler(), context.getClass()],
    );

    if (isPublic) {
      return true;
    }

    const request =
      context.switchToHttp().getRequest<AdminAuthenticatedRequest>();
    const authorization = request?.headers?.authorization;
    const match =
      typeof authorization === 'string'
        ? /^Bearer ([A-Za-z0-9_-]{40,64})$/i.exec(authorization)
        : null;

    if (!match) {
      throw new UnauthorizedException('Session administrateur requise.');
    }

    const principal = await this.authService.authenticateToken(match[1]);
    if (!principal) {
      throw new UnauthorizedException('Session administrateur invalide ou expirée.');
    }

    request.adminPrincipal = principal;
    return true;
  }
}
