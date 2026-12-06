/**
 * What the device authorization endpoint answers, and the failure a step
 * answers with a fixed response.
 */
import type { EndpointResponse } from '../../../../endpoints/response.js';

/**
 * What the device authorization endpoint answers: the JSON of the device
 * authorization response, or of an OAuth error. noStore() adds the no-store
 * pair every answer carries.
 */
export type DeviceAuthorizationEndpointResponse = EndpointResponse;

/** A failure a step answers with a fixed response (a malformed request). */
export class DeviceAuthorizationEndpointError extends Error {
  constructor(readonly response: DeviceAuthorizationEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'device authorization endpoint error'));
    this.name = 'DeviceAuthorizationEndpointError';
  }
}

/**
 * レスポンスに、キャッシュを禁じるヘッダーを付けて返す。
 *
 * `Cache-Control: no-store` と `Pragma: no-cache` を付ける。
 * レスポンスに指定されたヘッダーはその後ろに残す（同じ名前ならレスポンスの値になる）。
 * `device_code` はトークンの取得に使う秘密の値なので、このエンドポイントの応答はトークンレスポンスの規則に従う。
 *
 * @spec RFC 6749 §5.1
 */
export function noStore(response: DeviceAuthorizationEndpointResponse): DeviceAuthorizationEndpointResponse {
  // RFC 8628 §3.2 にキャッシュの規則はないが、`device_code` はトークンの取得に使う秘密の値なので、トークンレスポンスと同じくキャッシュを禁じる（RFC 6749 §5.1）。
  return { ...response, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers } };
}
