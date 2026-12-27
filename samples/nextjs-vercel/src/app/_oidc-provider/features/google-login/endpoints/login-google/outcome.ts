import type { LoginContinuation, LoginError, LoginReturn } from '../../../../endpoints/login/screen';
import type { StepAnswer } from '../../../../endpoints/response';
import type { SessionRequestInput } from '../../../../session';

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
