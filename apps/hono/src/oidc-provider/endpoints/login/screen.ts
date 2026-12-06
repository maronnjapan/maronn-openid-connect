/**
 * What the login screen shows and what its form submits, and the outcomes the
 * login steps report to the edge, which turns them into a screen or a
 * redirect.
 */

import { AuthTransactionError } from '@maronn-openid-connect/core';
import type { ClientDisplay } from '../../client-display.js';
import type { LoginMethodDescription } from './login-method.js';

/** What the login form needs: prepared for GET /login and again after a failed attempt. */
export interface LoginScreen {
  kind: 'screen';
  /** The cookie and URL ID, also required as the hidden transaction_id field. */
  transactionId: string;
  /** The stored CSRF token, required as the hidden csrf_token field. */
  csrfToken: string;
  /**
   * OIDC Core 1.0 §3.1.2.1 login_hint: untrusted external value the OP MAY use
   * to pre-fill the login form.
   */
  loginHint?: string;
  /**
   * The client asking for the authorization, as the page shows it (OIDC
   * Dynamic Client Registration 1.0 §2): client_name, logo_uri, policy_uri,
   * tos_uri and client_uri (client-display.ts).
   */
  client: ClientDisplay;
  /**
   * What the other ways to sign in the features offer (loginMethods of
   * features/feature.ts) show for this transaction, each with the id of its
   * method. The edge renders them with the views of the methods.
   */
  loginMethods: LoginMethodDescription[];
}

/** A failure the OP shows on its own error page (never redirected to the client). */
export interface LoginError {
  kind: 'error';
  /**
   * The error code: the code of the AuthTransactionError of core
   * (invalid_transaction_binding, transaction_not_found, invalid_csrf_token,
   * ...), or cross_origin_request for a form posted from another origin. An
   * error page that names the error by its code shows it with the message
   * (the oidc-error page of Next.js).
   */
  code: string;
  /** What the error page of Hono, Express and Fastify shows: the message, or the code when errorDescription has the message. */
  error: string;
  errorDescription?: string;
  statusCode: number;
}

/** What the POST of the login form decided; the edge turns it into HTTP. */
export type LoginOutcome =
  | LoginError
  /** handleLoginFailure() locked the transaction: no further attempt is accepted. */
  | { kind: 'locked_out' }
  /** Wrong credentials: show the form again with the attempts left. */
  | { kind: 'invalid_credentials'; screen: LoginScreen; remainingAttempts: number }
  /** Signed in: the OP session cookie(s) to set, then continue to the consent step. */
  | { kind: 'authenticated'; transactionId: string; cookies: string[] };

/** The fields of the login form. */
export interface LoginSubmission {
  transactionId: string;
  /** The stored CSRF token, required as the hidden csrf_token field. */
  csrfToken: string;
  username: string;
  password: string;
}

/**
 * トランザクションのエラーを、画面に出すエラーに変える。
 *
 * エラーコードにはエラーの `code` を、ステータスコードにはエラーの `httpStatusCode` を使う。
 * トランザクションが見つからないとき（すでに終わったものを含む）と期限切れのときは 400、`csrf_token` がトランザクションのものでないときは 403 になる。
 *
 * このエラーは OP のエラーページに表示し、クライアントの `redirect_uri` へはリダイレクトしない。
 * トランザクションと `csrf_token` を確かめるまでは、誰のリクエストかを OP が判別できないためである。
 *
 * @throws 受け取った `error` が `AuthTransactionError` でないときは、それをそのまま投げる。
 */
export function transactionErrorOutcome(error: unknown): LoginError {
  if (!(error instanceof AuthTransactionError)) throw error;
  return { kind: 'error', code: error.code, error: error.message, statusCode: error.httpStatusCode };
}
