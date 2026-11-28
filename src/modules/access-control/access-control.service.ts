import { Injectable } from '@nestjs/common';

export type AccessAccountStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'DISABLED';

/**
 * Server-side, deny-by-default permission evaluation.
 *
 * The permission list must be loaded from trusted server-side storage after
 * authentication. Never accept roles or permissions sent by the client as
 * proof of authorization.
 */
@Injectable()
export class AccessControlService {
  hasPermission(
    accountStatus: AccessAccountStatus,
    grantedPermissions: readonly string[],
    requiredPermission: string,
  ): boolean {
    if (accountStatus !== 'ACTIVE') {
      return false;
    }

    if (!requiredPermission.trim()) {
      return false;
    }

    return grantedPermissions.includes(requiredPermission);
  }

  hasAnyPermission(
    accountStatus: AccessAccountStatus,
    grantedPermissions: readonly string[],
    requiredPermissions: readonly string[],
  ): boolean {
    if (accountStatus !== 'ACTIVE' || requiredPermissions.length === 0) {
      return false;
    }

    return requiredPermissions.some((permission) =>
      this.hasPermission(accountStatus, grantedPermissions, permission),
    );
  }

  hasAllPermissions(
    accountStatus: AccessAccountStatus,
    grantedPermissions: readonly string[],
    requiredPermissions: readonly string[],
  ): boolean {
    if (accountStatus !== 'ACTIVE' || requiredPermissions.length === 0) {
      return false;
    }

    return requiredPermissions.every((permission) =>
      this.hasPermission(accountStatus, grantedPermissions, permission),
    );
  }
}
