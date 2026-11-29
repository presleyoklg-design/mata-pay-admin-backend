import { SetMetadata } from '@nestjs/common';

export const ADMIN_REQUIRED_PERMISSIONS = 'admin:required-permissions';

/**
 * Declares the exact server-side permissions required by a route.
 * This metadata does not grant permissions; the global guard checks the
 * authenticated principal loaded by the backend.
 */
export const RequireAdminPermissions = (...permissions: string[]) =>
  SetMetadata(ADMIN_REQUIRED_PERMISSIONS, permissions);
