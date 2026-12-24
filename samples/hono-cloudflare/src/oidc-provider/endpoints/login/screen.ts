import { AuthTransactionError } from '../../core/index.js';
import type { ClientDisplay } from '../../client-display.js';
import type { FormPostOrigin, TransactionReference } from '../../cookies.js';
import type { StepAnswer } from '../response.js';
import type { LoginMethodDisplay } from './login-method.js';

export interface LoginScreen {
  kind: 'screen';
  transactionId: string;
  csrfToken: string;
  loginHint?: string;
  client: ClientDisplay;
  loginMethods: LoginMethodDisplay[];
}

export interface LoginError {
  kind: 'error';
  error: string;
  errorDescription?: string;
  statusCode: number;
}

export type LoginPreparation = LoginScreen | LoginError | StepAnswer;

export type LoginOutcome =
  | LoginError
  | StepAnswer
  | { kind: 'locked_out' }
  | { kind: 'invalid_credentials'; screen: LoginScreen; remainingAttempts: number }
  | { kind: 'authenticated'; transactionId: string; cookies: string[] };

export type LoginRequestInput = TransactionReference;

export interface LoginSubmission extends TransactionReference, FormPostOrigin {
  transactionId: string;
  csrfToken: string;
  username: string;
  password: string;
}

export function transactionErrorOutcome(error: unknown): LoginError {
  if (!(error instanceof AuthTransactionError)) throw error;
  return { kind: 'error', error: error.message, statusCode: error.httpStatusCode };
}
