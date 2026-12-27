import type { LoginContinuation, LoginError, LoginReturn } from '../../../../endpoints/login/screen.js';
import type { StepAnswer } from '../../../../endpoints/response.js';
import type { SessionRequestInput } from '../../../../session.js';

export type GoogleLoginOutcome =
  | LoginError
  | StepAnswer
  | LoginContinuation
  | LoginReturn
  | { kind: 'not_configured' }
  | { kind: 'authenticated'; transactionId: string; cookies: string[] };

export interface GoogleLoginCallbackInput {
  cookie: string | null;
  params: Record<string, string>;
  request: SessionRequestInput;
}
