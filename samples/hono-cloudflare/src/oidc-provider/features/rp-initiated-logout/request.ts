/**
 * The values the logout steps read from a request (the mappers of the
 * rp-initiated-logout feature). They only take values out: checking them is the
 * steps' work.
 */
import { formFieldOf, formOf, type ProviderRequest } from '../../http.js';
import type { EndSessionRequestInput, LogoutApprovalInput } from './endpoints/logout/outcome.js';

/**
 * GET `/logout` のリクエストから、ログアウトの要求の値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、URL のクエリにあるパラメータのすべてである。
 * 同じ名前のパラメータが複数あっても、どれも送られた順のまま残す。
 */
export function endSessionQueryRequestOf(request: ProviderRequest): EndSessionRequestInput {
  return {
    cookie: request.headers.cookie ?? null,
    parameters: Array.from(new URLSearchParams(request.query), ([name, value]) => ({ name, value })),
  };
}

/**
 * POST `/logout` のリクエストから、ログアウトの要求の値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、フォームの本文のフィールドである。
 * URL のクエリは読まない。
 * フォームの本文は一度だけ読む。
 * 同じ名前のフィールドが複数あれば最後の値だけを残す。
 * 本文をフォームとして読めないときは、パラメータを空にする。
 */
export async function endSessionFormRequestOf(request: ProviderRequest): Promise<EndSessionRequestInput> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    parameters: Array.from(new Map(form), ([name, value]) => ({ name, value })),
  };
}

/**
 * POST `/logout/approve` のリクエストから、確認画面の承認の値を取り出して返す。
 *
 * 取り出すのは、`Cookie` ヘッダーの値と、フォームの `csrf_token` である。
 * フォームの本文は一度だけ読む。
 * 本文をフォームとして読めないときは、`csrf_token` を空文字列にする。
 */
export async function logoutApprovalOf(request: ProviderRequest): Promise<LogoutApprovalInput> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    csrfToken: formFieldOf(form, 'csrf_token'),
  };
}
