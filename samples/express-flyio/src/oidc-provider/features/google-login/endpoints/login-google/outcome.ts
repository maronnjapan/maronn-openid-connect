import type { LoginError } from '../../../../endpoints/login/screen.js';
import type { StepAnswer } from '../../../../endpoints/response.js';

/** What the Google login callback decided; the routing layer turns it into HTTP. */
export type GoogleLoginOutcome =
  | LoginError
  /** The response a function of steps.config.ts answered with. */
  | StepAnswer
  /** config.googleLogin is not set: the callback does not exist (404). */
  | { kind: 'not_configured' }
  /** Signed in: the OP session cookie(s) to set, then continue to the consent step. */
  | { kind: 'authenticated'; transactionId: string; cookies: string[] };

/** What POST /login/google reads from the request (request.ts of the feature). */
export interface GoogleLoginCallbackInput {
  /** `Cookie` ヘッダーの値。ヘッダーがなければ `null`。 */
  cookie: string | null;
  /** フォームの本文にある、文字列のフィールド。同じ名前が複数あれば最後の値。 */
  params: Record<string, string>;
}
