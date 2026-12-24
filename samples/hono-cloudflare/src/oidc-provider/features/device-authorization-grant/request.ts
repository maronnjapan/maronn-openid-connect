/**
 * EXPERIMENTAL — the values the endpoints of the device-authorization-grant
 * feature read from a request (the mappers of the device authorization
 * endpoint and of the device verification screens).
 *
 * A mapper only takes the values out of the request: it does not
 * check them, reads no dependency and never throws. The steps check the
 * values (endpoints/device-authorization/steps/parse-request.ts and
 * endpoints/device/steps/).
 */
import { formFieldOf, formOf, type ProviderRequest } from '../../http.js';
import type { DeviceAuthorizationRequestInput } from './endpoints/device-authorization/steps/parse-request.js';
import type {
  DeviceDecisionSubmission,
  DeviceLoginSubmission,
  DeviceUserCodeSubmission,
} from './endpoints/device/outcome.js';

/**
 * デバイス認可リクエストから、`Content-Type` と `Authorization` のヘッダーの値と、ボディの文字列を取り出す。
 *
 * ボディは一度だけ読む。
 * 読めなかったときは、ボディを `null` にする。
 */
export async function deviceAuthorizationRequestOf(request: ProviderRequest): Promise<DeviceAuthorizationRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}

/**
 * GET `/device` のリクエストから、クエリの `user_code` を取り出して返す。
 *
 * `verification_uri_complete` に付いている値で、無ければ空文字列を返す。
 */
export function deviceUserCodeQueryOf(request: ProviderRequest): string {
  return new URLSearchParams(request.query).get('user_code') ?? '';
}

/**
 * POST `/device` のリクエストから、ユーザーコードの送信の値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、フォームの `user_code` である。
 * フォームの本文は一度だけ読む。
 * 本文をフォームとして読めないときは、フィールドを空文字列にする。
 */
export async function deviceUserCodeSubmissionOf(request: ProviderRequest): Promise<DeviceUserCodeSubmission> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    userCode: formFieldOf(form, 'user_code'),
  };
}

/**
 * POST `/device/login` のリクエストから、ログインフォームの送信の値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、フォームの `user_code`、`csrf_token`、`username`、`password` である。
 * フォームの本文は一度だけ読む。
 * 本文をフォームとして読めないときは、どのフィールドも空文字列にする。
 */
export async function deviceLoginSubmissionOf(request: ProviderRequest): Promise<DeviceLoginSubmission> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    userCode: formFieldOf(form, 'user_code'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    username: formFieldOf(form, 'username'),
    password: formFieldOf(form, 'password'),
  };
}

/**
 * POST `/device/approve` のリクエストから、承認と拒否のフォームの送信の値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、フォームの `user_code`、`csrf_token`、`decision` である。
 * フォームの本文は一度だけ読む。
 * 本文をフォームとして読めないときは、どのフィールドも空文字列にする。
 */
export async function deviceDecisionSubmissionOf(request: ProviderRequest): Promise<DeviceDecisionSubmission> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    userCode: formFieldOf(form, 'user_code'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    decision: formFieldOf(form, 'decision'),
  };
}
