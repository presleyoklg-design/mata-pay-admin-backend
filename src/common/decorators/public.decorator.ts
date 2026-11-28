import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_ROUTE = 'isPublicRoute';

/**
 * Marks a route as intentionally accessible without an admin session.
 * Use sparingly (for example, health checks and the login endpoint).
 */
export const Public = () => SetMetadata(IS_PUBLIC_ROUTE, true);
