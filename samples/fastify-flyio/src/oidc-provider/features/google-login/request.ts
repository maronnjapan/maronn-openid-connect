/**
 * The values the Google login callback reads from a request (the mapper of
 * the google-login feature). It only takes values out: checking them is the
 * work of the verify-google-callback step.
 */
import type { GoogleLoginCallbackInput } from './endpoints/login-google/outcome.js';

/**
 * POST `/login/google` のリクエストから、コールバックの検証に使う値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、フォームの本文にある文字列のフィールドである。
 * フォームの本文は一度だけ読む。
 * 同じ名前のフィールドが複数あれば最後の値を残し、ファイルのフィールドは含めない。
 * 本文をフォームとして読めないときは、フィールドを空にする。
 */
export async function googleLoginCallbackOf(request: Request): Promise<GoogleLoginCallbackInput> {
  const form = await request.formData().catch(() => null);
  const params: Record<string, string> = {};
  for (const [name, value] of form?.entries() ?? []) {
    if (typeof value === 'string') params[name] = value;
  }
  return { cookie: request.headers.get('Cookie'), params };
}
