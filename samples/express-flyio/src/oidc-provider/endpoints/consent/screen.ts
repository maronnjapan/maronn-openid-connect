import {
  AuthTransactionError,
  type AuthorizationCodeData,
  type AuthorizationResponseParams,
} from '../../core/index.js';
import type { ClientDisplay } from '../../client-display.js';
import type { AuthorizationResponse } from '../authorize/response-mode.js';
import type { StepAnswer } from '../response.js';
import type { FormPostOrigin, TransactionReference } from '../../cookies.js';

export interface ConsentScreen {
  kind: 'screen';
  transactionId: string;
  csrfToken: string;
  scopes: string[];
  client: ClientDisplay;
}

export interface ConsentError {
  kind: 'error';
  error: string;
  errorDescription?: string;
  statusCode: number;
}

export type ConsentPreparation = ConsentScreen | ConsentError | StepAnswer;

export type ConsentOutcome =
  | ConsentError
  | StepAnswer
  | { kind: 'invalid_decision' }
  | { kind: 'session_missing' }
  | { kind: 'authorization_response'; response: AuthorizationResponse; cookies: string[] };

export type ConsentRequestInput = TransactionReference;

export interface ConsentSubmission extends TransactionReference, FormPostOrigin {
  transactionId: string;
  csrfToken: string;
  action: string;
}

export interface ConsentedAuthorization {
  responseParams: AuthorizationResponseParams;
  authCodeData: AuthorizationCodeData;
  grantedScope: string[];
}

export function transactionErrorOutcome(error: unknown): ConsentError {
  if (!(error instanceof AuthTransactionError)) throw error;
  return { kind: 'error', error: error.message, statusCode: error.httpStatusCode };
}
