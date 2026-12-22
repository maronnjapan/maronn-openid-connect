/**
 * EXPERIMENTAL — the values the endpoints of the device-authorization-grant
 * feature read from a request (the mappers of the device authorization
 * endpoint and of the device verification screens).
 *
 * A mapper only takes the values out of the Web-standard Request: it does not
 * check them, reads no dependency and never throws. The steps check the
 * values (endpoints/device-authorization/steps/parse-request.ts and
 * endpoints/device/steps/).
 */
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
export async function deviceAuthorizationRequestOf(request: Request): Promise<DeviceAuthorizationRequestInput> {
  return {
    contentType: request.headers.get('Content-Type'),
    authorization: request.headers.get('Authorization'),
    body: await request.text().catch(() => null),
  };
}

/**
 * GET `/device` のリクエストから、クエリの `user_code` を取り出して返す。
 *
 * `verification_uri_complete` に付いている値で、無ければ空文字列を返す。
 */
export function deviceUserCodeQueryOf(request: Request): string {
  return new URL(request.url).searchParams.get('user_code') ?? '';
}

/**
 * POST `/device` のリクエストから、ユーザーコードの送信の値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、フォームの `user_code` である。
 * フォームの本文は一度だけ読む。
 * 本文をフォームとして読めないときは、フィールドを空文字列にする。
 */
export async function deviceUserCodeSubmissionOf(request: Request): Promise<DeviceUserCodeSubmission> {
  const form = await request.formData().catch(() => null);
  return {
    cookie: request.headers.get('Cookie'),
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
export async function deviceLoginSubmissionOf(request: Request): Promise<DeviceLoginSubmission> {
  const form = await request.formData().catch(() => null);
  return {
    cookie: request.headers.get('Cookie'),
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
export async function deviceDecisionSubmissionOf(request: Request): Promise<DeviceDecisionSubmission> {
  const form = await request.formData().catch(() => null);
  return {
    cookie: request.headers.get('Cookie'),
    userCode: formFieldOf(form, 'user_code'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    decision: formFieldOf(form, 'decision'),
  };
}

/**
 * フォームのフィールドの値を文字列で返す。
 *
 * 同じ名前のフィールドが複数あれば最後の値を返す。
 * フィールドがないとき、値がファイルのときは空文字列を返す。
 */
function formFieldOf(form: FormData | null, name: string): string {
  const value = form?.getAll(name).at(-1);
  return typeof value === 'string' ? value : '';
}
