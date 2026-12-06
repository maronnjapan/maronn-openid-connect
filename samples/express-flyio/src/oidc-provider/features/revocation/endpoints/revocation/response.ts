/**
 * What the revocation endpoint answers, and the failure a step answers with a
 * fixed response.
 */
import type { EndpointResponse } from '../../../../endpoints/response.js';

/**
 * What the revocation endpoint answers: an empty body on a success, or the
 * JSON of an OAuth error. noStore() adds the no-store pair every answer
 * carries.
 */
export type RevocationEndpointResponse = EndpointResponse;

/** A failure a step answers with a fixed response (a malformed request). */
export class RevocationEndpointError extends Error {
  constructor(readonly response: RevocationEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'revocation endpoint error'));
    this.name = 'RevocationEndpointError';
  }
}

/**
 * レスポンスに、キャッシュを禁じるヘッダーを付けて返す。
 *
 * `Cache-Control: no-store` と `Pragma: no-cache` を付け、失効エンドポイントのレスポンスをキャッシュさせない。
 * レスポンスに指定されたヘッダーはその後ろに残す（同じ名前ならレスポンスの値になる）。
 *
 * @spec RFC 7009 §2.2
 */
export function noStore(response: RevocationEndpointResponse): RevocationEndpointResponse {
  return { ...response, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers } };
}
