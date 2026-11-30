import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { AdminAuthenticatedRequest } from '../auth/admin-authenticated-principal';
import { AuditService } from '../audit/audit.service';
import { AccessControlService } from './access-control.service';
import { ADMIN_REQUIRED_PERMISSIONS } from './require-admin-permissions.decorator';

/**
 * Server-side route authorization.
 *
 * The principal must be attached by a verified authentication layer.
 * Client-supplied role/permission fields are never read. Explicit permission
 * denials are written to the tamper-evident audit chain before access is denied.
 */
@Injectable()
export class AdminPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessControl: AccessControlService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      ADMIN_REQUIRED_PERMISSIONS,
      [context.getHandler(), context.getClass()],
    );

    if (requiredPermissions === undefined) {
      return true;
    }

    const request =
      context.switchToHttp().getRequest<AdminAuthenticatedRequest>();
    const principal = request?.adminPrincipal;

    const validRequirements =
      Array.isArray(requiredPermissions) &&
      requiredPermissions.length > 0 &&
      requiredPermissions.every(
        (permission) =>
          typeof permission === 'string' && permission.trim().length > 0,
      );

    const validPrincipal =
      !!principal &&
      typeof principal.accountId === 'string' &&
      principal.accountId.trim().length > 0 &&
      Array.isArray(principal.permissions);

    if (
      !validRequirements ||
      !validPrincipal ||
      !this.accessControl.hasAllPermissions(
        principal.status,
        principal.permissions,
        requiredPermissions,
      )
    ) {
      const route = context.getClass().name + '.' + context.getHandler().name;
      const actorAccountId = validPrincipal ? principal.accountId : 'SYSTEM';

      await this.audit.record({
        actorAccountId,
        actorType: validPrincipal ? 'HUMAN' : 'SYSTEM',
        action: 'ADMIN_ACCESS_DENIED',
        targetAccountId: validPrincipal ? principal.accountId : 'SYSTEM',
        scope: route,
        requestId: randomUUID(),
        reason: 'Permission requise absente, exigences invalides ou compte non actif.',
        outcome: 'DENIED',
      });

      return false;
    }

    return true;
  }
}
