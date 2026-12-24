import type { LoginError } from '../../../../endpoints/login/screen.js';
import type { StepAnswer } from '../../../../endpoints/response.js';

export type GoogleLoginOutcome =
  | LoginError
  | StepAnswer
  | { kind: 'not_configured' }
  | { kind: 'authenticated'; transactionId: string; cookies: string[] };

export interface GoogleLoginCallbackInput {
  cookie: string | null;
  params: Record<string, string>;
}
