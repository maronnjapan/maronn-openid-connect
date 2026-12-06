import type { JwkSet } from '@maronn-openid-connect/core';
import type { EndpointResponse } from '../../response.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'respond',
  endpoint: 'jwks',
  kind: 'respond',
  label: 'キャッシュ可能な JWK Set で応答する',
  function: 'respondJwks',
  consumes: ['jwks'],
  produces: [],
  removable: false,
});

/**
 * JWK Set を、1 時間キャッシュしてよい JSON の応答にして返す。
 *
 * `Cache-Control: public, max-age=3600` を付け、キャッシュの有効期間をディスカバリーとそろえる。
 */
export function respondJwks(jwks: JwkSet): EndpointResponse {
  return { status: 200, body: jwks, headers: { 'Cache-Control': 'public, max-age=3600' } };
}
