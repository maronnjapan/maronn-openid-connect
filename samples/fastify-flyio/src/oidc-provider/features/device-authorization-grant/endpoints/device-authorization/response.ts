/**
 * What the device authorization endpoint answers, and the failure a step
 * answers with a fixed response.
 */

import type { EndpointResponse } from '../../../../endpoints/response.js';

/** What the device authorization endpoint answers; respondDeviceAuthorization() turns it into HTTP. */
export interface DeviceAuthorizationEndpointResponse {
  status: number;
  body: object;
  headers?: Record<string, string>;
}

/** A failure a step answers with a fixed response (a malformed request). */
export class DeviceAuthorizationEndpointError extends Error {
  constructor(readonly response: DeviceAuthorizationEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'device authorization endpoint error'));
    this.name = 'DeviceAuthorizationEndpointError';
  }
}

/**
 * レスポンスの記述に、キャッシュを禁じるヘッダーを足して返す。
 *
 * `Cache-Control: no-store` と `Pragma: no-cache` を足す。
 * 記述がすでに持つヘッダーは、そのまま残す。
 * `device_code` はトークンの取得に使う秘密の値なので、このエンドポイントの応答はトークンレスポンスの規則に従う。
 *
 * @spec RFC 6749 §5.1
 */
export function noStore(response: EndpointResponse): EndpointResponse {
  // RFC 8628 §3.2 にキャッシュの規則はないが、`device_code` はトークンの取得に使う秘密の値なので、トークンレスポンスと同じくキャッシュを禁じる（RFC 6749 §5.1）。
  return { ...response, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers } };
}
