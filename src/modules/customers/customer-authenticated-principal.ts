import { Request } from 'express';

export interface CustomerAuthenticatedPrincipal {
  customerId: string;
  sessionId: string;
}

export type CustomerAuthenticatedRequest = Request & {
  customerPrincipal?: CustomerAuthenticatedPrincipal;
};
