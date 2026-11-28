import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_ROUTE } from '../../common/decorators/public.decorator';

/**
 * Fail-closed authentication boundary.
 *
 * Until a real token verifier and database-backed session/account lookup are
 * implemented, every non-public route is denied. This guard deliberately
 * does not trust client-provided roles, permissions, or actor identifiers.
 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_ROUTE,
      [context.getHandler(), context.getClass()],
    );

    if (isPublic) {
      return true;
    }

    throw new UnauthorizedException(
      'Authentification administrateur non disponible.',
    );
  }
}
