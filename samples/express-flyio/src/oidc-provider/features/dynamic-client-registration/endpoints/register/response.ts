/**
 * What the client registration endpoint answers, and the failure a step
 * answers with a fixed response.
 */
import type { EndpointResponse } from '../../../../endpoints/response.js';

/**
 * What the client registration endpoint answers: the JSON of the registered
 * client, of a registration error, or no body (a 401 challenge). noStore()
 * adds the no-store pair every answer carries.
 */
export type RegistrationEndpointResponse = EndpointResponse;

/** A failure a step answers with a fixed response (a malformed request). */
export class RegistrationEndpointError extends Error {
  constructor(readonly response: RegistrationEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'client registration endpoint error'));
    this.name = 'RegistrationEndpointError';
  }
}

/**
 * 登録のレスポンスに、キャッシュを禁じるヘッダーを付けて返す。
 *
 * `Cache-Control: no-store` と `Pragma: no-cache` を付ける。
 * ステップが指定したヘッダー（`WWW-Authenticate` など）はその後ろに残す（同じ名前ならステップの値になる）。
 * ステータスコードとボディは変えない（登録できたときは 201、失敗したときはエラーのステータスコードで、401 にはボディがない）。
 *
 * @spec RFC 7591 §3.2
 */
export function noStore(response: RegistrationEndpointResponse): RegistrationEndpointResponse {
  return { ...response, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers } };
}
