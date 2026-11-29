import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { AccessControlService } from './access-control.service';
import { ADMIN_REQUIRED_PERMISSIONS } from './require-admin-permissions.decorator';

/**
 * Server-side route authorization.
 *
 * The principal must be attached by a verified authentication layer.
 * Client-supplied role/permission fields are never read.
 */
@Injectable()
export class AdminPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessControl: AccessControlService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      ADMIN_REQUIRED_PERMISSIONS,
      [context.getHandler(), context.getClass()],
    );

    if (requiredPermissions === undefined) {
      return true;
    }

    if (
      !Array.isArray(requiredPermissions) ||
      requiredPermissions.length === 0 ||
      requiredPermissions.some(
        (permission) =>
          typeof permission !== 'string' || permission.trim().length === 0,
      )
    ) {
      return false;
    }

    const request =
      context.switchToHttp().getRequest<AdminAuthenticatedRequest>();
    const principal = request?.adminPrincipal;

    if (
      !principal ||
      typeof principal.accountId !== 'string' ||
      principal.accountId.trim().length === 0 ||
      !Array.isArray(principal.permissions)
    ) {
      return false;
    }

    return this.accessControl.hasAllPermissions(
      principal.status,
      principal.permissions,
      requiredPermissions,
    );
  }
}
