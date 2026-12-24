/**
 * The values the Google login callback reads from a request (the mapper of
 * the google-login feature). It only takes values out: checking them is the
 * work of the verify-google-callback step.
 */
import { formOf, type ProviderRequest } from '../../http.js';
import type { GoogleLoginCallbackInput } from './endpoints/login-google/outcome.js';

/**
 * POST `/login/google` のリクエストから、コールバックの検証に使う値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、フォームの本文のフィールドである。
 * フォームの本文は一度だけ読む。
 * 同じ名前のフィールドが複数あれば最後の値を残す。
 * 本文をフォームとして読めないときは、フィールドを空にする。
 */
export async function googleLoginCallbackOf(request: ProviderRequest): Promise<GoogleLoginCallbackInput> {
  const form = await formOf(request);
  return { cookie: request.headers.cookie ?? null, params: Object.fromEntries(form) };
}
