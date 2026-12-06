import type { IntrospectionEndpointResponse } from '../response.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'respond',
  endpoint: 'introspection',
  feature: 'introspection',
  kind: 'respond',
  label: '応答する（no-store）',
  spec: 'RFC 7662 §2.2',
  function: 'respondIntrospection',
  consumes: ['introspection'],
  produces: [],
  removable: false,
});

/**
 * レスポンスに、キャッシュさせないヘッダーを付けて返す。
 *
 * `Cache-Control: no-store` と `Pragma: no-cache` を付け、レスポンスに指定されたヘッダーはその後ろに残す（同じ名前ならレスポンスの値になる。RFC 7662 §2.2）。
 * `text` があれば、縁がそれをそのままボディにして返し（RFC 9701 の署名付き JWT）、なければ `body` を JSON にして返す（`body` もなければ空のオブジェクト）。
 *
 * @spec RFC 7662 §2.2
 */
export function respondIntrospection(response: IntrospectionEndpointResponse): IntrospectionEndpointResponse {
  const headers = { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers };
  if (response.text !== undefined) return { ...response, headers };
  return { ...response, body: response.body ?? {}, headers };
}
