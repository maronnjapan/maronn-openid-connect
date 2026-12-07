import type { LoginError } from '../../../../endpoints/login/screen.js';

/**
 * EXTENSION (google-login) — what the steps of the Google login callback (POST
 * /login/google) read from the request and what the callback decided.
 *
 * None of the steps builds a Response, and none takes the request context of a
 * router: they take the dependencies they use and the values the mappers of
 * request.ts read from the Web standard Request (or the handler from the
 * form). The edge turns what they report into HTTP.
 */

/**
 * What the Google login callback decided; the edge turns it into HTTP. The
 * edge runs the callback only while config.googleLogin is set, and answers 404
 * itself otherwise.
 */
export type GoogleLoginOutcome =
  | LoginError
  /** Signed in: the OP session cookie(s) to set, then continue to the consent step. */
  | { kind: 'authenticated'; transactionId: string; cookies: string[] };

/**
 * What verify-google-callback reads from the request (googleCallbackCookiesOf()
 * of request.ts): the Cookie header, which carries the g_csrf_token cookie that
 * Google Identity Services set for the Double Submit Cookie check.
 */
export interface GoogleCallbackCookieInput {
  /** The Cookie header of the request; null when absent. */
  cookie: string | null;
}

/**
 * The fields Google posts to the callback (redirect mode), as the handler read
 * them from the form: undefined for a field that is absent or not a string (a
 * file part, say), which verify-google-callback refuses as missing.
 */
export interface GoogleCallbackSubmission {
  /** credential: the ID token Google issued, not verified yet. */
  credential: string | undefined;
  /** g_csrf_token: the value of the Double Submit Cookie, as posted. */
  csrfToken: string | undefined;
}
