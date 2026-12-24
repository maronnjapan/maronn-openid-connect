/**
 * EXPERIMENTAL — OAuth 2.0 Device Authorization Grant, verification UI
 * (RFC 8628 §3.3), API layer: logic only.
 *
 * This module was generated because the OP was created with
 * `--enable device-authorization-grant`. It is backed by
 * @maronn-openid-connect/experimental, whose API is NOT stable: it may change in a breaking
 * way between releases. Do not build production code on it without pinning the
 * version.
 *
 * The end user opens /device on a second device, types the user_code the first
 * device is showing, signs in, and approves or denies. The device learns the
 * outcome only by polling the token endpoint — there is no push channel.
 *
 * The steps of steps/ are that UI: prepare-user-code-form opens it and writes
 * nothing, and the three others are its state-changing steps.
 * None of them reads the request: each takes the dependencies and the values
 * the mappers of ../../request.ts took out of it (the submission types below).
 * None of them builds an answer: each returns an outcome (which screen comes
 * next, with which cookies), and the routing layer — the handlers of
 * GET /device and the POST routes — turns it into HTTP.
 *
 * ## Why every state-changing step here demands a binding cookie
 *
 * The user_code is known to whoever started the flow, and that party can be the
 * attacker. A CSRF token stored on the record is therefore not a defense: the
 * attacker can fetch a valid one by submitting their own code. What stops both
 * consent coercion (a forged approval that ships the victim's tokens to the
 * attacker's device) and login CSRF (a forged sign-in that plants the
 * attacker's session in the victim's browser) is the binding cookie minted
 * by submit-user-code — see buildDeviceBindingCookie() in ../../cookies.ts for
 * the full model. The
 * hidden csrf_token is kept as defense in depth, never as the only check.
 */
import {
  DeviceAuthorizationError,
  DeviceVerificationError,
  type DeviceAuthorizationRecord,
} from '@maronn-openid-connect/experimental/device-authorization-grant';

/** What a verification step decided; the routing layer turns it into the next screen. */
export type DeviceOutcome =
  /** Show the code entry form, with the code of verification_uri_complete in its field (RFC 8628 §3.3.1). */
  | { kind: 'code_entry'; userCode: string }
  /**
   * The code did not match. RFC 8628 §5.1: unknown, expired and already-used
   * codes share one reason-free answer so the UI cannot reveal which codes exist.
   */
  | { kind: 'invalid_user_code'; userCode: string }
  /** A binding or CSRF failure the OP shows on its own error page. */
  | { kind: 'error'; error: string; statusCode: number }
  /** The decision step needs an OP session this browser does not have (401). */
  | { kind: 'session_required' }
  /** recordDeviceLoginFailure() denied the record: no further attempt is accepted (429). */
  | { kind: 'locked_out' }
  /** Show the sign-in form; cookies carries the binding its submission needs. */
  | { kind: 'login'; userCode: string; csrfToken: string; cookies: string[] }
  /** Wrong credentials: show the sign-in form again with the attempts left. */
  | { kind: 'invalid_credentials'; userCode: string; csrfToken: string; remainingAttempts: number }
  /** Show the approve / deny screen; cookies carries the binding and/or the new OP session. */
  | {
      kind: 'approval';
      userCode: string;
      csrfToken: string;
      clientId: string;
      scopes: string[];
      cookies: string[];
    }
  /** The decision is recorded; cookies clears the binding. */
  | { kind: 'completed'; approved: boolean; clientId: string; cookies: string[] };

/**
 * What POST /device reads from the request: the cookies of the browser and
 * the field of the code entry form (request.ts of the feature). A field the
 * form did not send is the empty string.
 */
export interface DeviceUserCodeSubmission {
  /** The value of the Cookie header (the OP session cookie is read from it), or null without one. */
  cookie: string | null;
  /** The user_code field as the End-User typed it; the step matches it whatever its case and separators. */
  userCode: string;
}

/**
 * What POST /device/login reads from the request: the cookies of the browser
 * and the fields of the sign-in form (request.ts of the feature). A field the
 * form did not send is the empty string.
 */
export interface DeviceLoginSubmission {
  /** The value of the Cookie header (the binding cookie is read from it), or null without one. */
  cookie: string | null;
  /** The hidden user_code field: the code this sign-in belongs to. */
  userCode: string;
  /** The hidden csrf_token field, checked against the record after the binding cookie. */
  csrfToken: string;
  /** The username field. */
  username: string;
  /** The password field. */
  password: string;
}

/**
 * What POST /device/approve reads from the request: the cookies of the
 * browser and the fields of the approve / deny form (request.ts of the
 * feature). A field the form did not send is the empty string.
 */
export interface DeviceDecisionSubmission {
  /** The value of the Cookie header (the OP session and the binding cookie are read from it), or null without one. */
  cookie: string | null;
  /** The hidden user_code field: the code this decision is for. */
  userCode: string;
  /** The hidden csrf_token field, checked against the record after the binding cookie. */
  csrfToken: string;
  /** 'approve' or anything else (treated as deny). */
  decision: string;
}

/**
 * レコードの有効期限までの残りの秒数を返す。
 *
 * 1 秒未満の端数は切り上げ、期限を過ぎていれば 0 を返す。
 * 切り上げるのは、バインディング Cookie がレコードより先に期限切れにならないようにするためである。
 * Cookie が先に切れると、まだ有効な検証が、理由のわからない 403 で拒否されてしまう。
 */
export function remainingTtlSeconds(record: DeviceAuthorizationRecord): number {
  return Math.max(0, Math.ceil((record.expiresAt.getTime() - Date.now()) / 1000));
}

/**
 * 検証の失敗を、エラーページに出す結果に変えて返す。
 *
 * `DeviceVerificationError`（バインディング Cookie か CSRF トークンの検証の失敗）なら、そのメッセージとステータスコード（403）を持つ `error` の結果を返す。
 * `DeviceAuthorizationError`（承認か拒否の前にレコードが決定済みになっていたとき）なら、その説明（`errorDescription`）とステータスコード 400 を持つ `error` の結果を返す。
 * それ以外のエラーは、そのまま投げ直す。
 */
export function verificationFailure(error: unknown): DeviceOutcome {
  if (error instanceof DeviceVerificationError) {
    return { kind: 'error', error: error.message, statusCode: error.statusCode };
  }
  if (error instanceof DeviceAuthorizationError) {
    return { kind: 'error', error: error.errorDescription, statusCode: 400 };
  }
  throw error;
}
