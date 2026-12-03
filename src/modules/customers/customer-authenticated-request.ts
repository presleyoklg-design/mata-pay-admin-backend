export interface CustomerAuthenticatedPrincipal {
  readonly customerId: string;
  readonly sessionId: string;
}

export interface CustomerAuthenticatedRequest {
  customerPrincipal?: CustomerAuthenticatedPrincipal;
  readonly ip?: string;
  readonly headers?: { readonly authorization?: string };
}
