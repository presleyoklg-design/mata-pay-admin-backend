import { AccessAccountStatus } from '../access-control/access-control.service';

/**
 * Trusted identity shape attached by the server-side authentication layer.
 * It must be populated only after token/session verification and database lookup.
 * Never build this object from request body, query parameters or client headers.
 */
export interface AdminAuthenticatedPrincipal {
  readonly accountId: string;
  readonly status: AccessAccountStatus;
  readonly permissions: readonly string[];
  readonly roleCodes: readonly string[];
  readonly sessionId: string;
  readonly mfaEnabledAt?: Date | null;
}

export interface AdminAuthenticatedRequest {
  adminPrincipal?: AdminAuthenticatedPrincipal;
  readonly ip?: string;
  readonly headers?: {
    readonly authorization?: string;
  };
}
