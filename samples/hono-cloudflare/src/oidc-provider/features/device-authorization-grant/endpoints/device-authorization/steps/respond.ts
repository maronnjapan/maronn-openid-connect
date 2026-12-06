import {
  type DeviceAuthorizationRecord,
  buildDeviceAuthorizationResponse,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import type { ProviderDependencies } from '../../../../../dependencies.js';
import { noStore, type DeviceAuthorizationEndpointResponse } from '../response.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'respond',
  endpoint: 'device-authorization',
  feature: 'device-authorization-grant',
  kind: 'respond',
  label: 'デバイス認可レスポンスで応答する（no-store）',
  spec: 'RFC 8628 §3.2',
  function: 'respondDeviceAuthorization',
  consumes: ['record'],
  produces: [],
  removable: false,
});

/**
 * デバイス認可レスポンスを、200 の JSON の記述にして返す。
 *
 * ボディは `device_code`、`user_code`（表示用の形式）、`verification_uri`（発行者の URL に `/device` を付けたもの）、`verification_uri_complete`（`verification_uri` に `user_code` をクエリで付けたもの）、`expires_in`、`interval` である（RFC 8628 §3.2）。
 * 発行者の URL は、依存の設定の `issuer` である。
 * RFC 8628 §3.2 にキャッシュの規則はないが、`device_code` はトークンの取得に使う秘密の値なので、`noStore()` でトークンレスポンスと同じくキャッシュを禁じる（RFC 6749 §5.1）。
 *
 * @spec RFC 8628 §3.2
 * @spec RFC 6749 §5.1
 */
export function respondDeviceAuthorization(
  deps: Pick<ProviderDependencies, 'config'>,
  record: DeviceAuthorizationRecord,
): DeviceAuthorizationEndpointResponse {
  return noStore({ status: 200, body: buildDeviceAuthorizationResponse(record, deps.config.issuer) });
}
