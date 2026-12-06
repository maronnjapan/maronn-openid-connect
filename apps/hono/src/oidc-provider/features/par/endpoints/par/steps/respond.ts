import type { ParEndpointResponse } from '../response.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'respond',
  endpoint: 'par',
  feature: 'par',
  kind: 'respond',
  label: '201 で応答する（no-store）',
  spec: 'RFC 9126 §2.2',
  function: 'respondPar',
  consumes: ['parResponse'],
  produces: [],
  removable: false,
});

/**
 * 応答の記述に、キャッシュを禁止するヘッダーを足して返す。
 *
 * `Cache-Control: no-cache, no-store` と `Pragma: no-cache` を付け、ステップが指定したヘッダー（`WWW-Authenticate` など）を加える（RFC 9126 §2.2）。
 * ステップが同じ名前のヘッダーを指定していれば、その値を使う。
 * ステータスコードとボディは変えない。
 *
 * @spec RFC 9126 §2.2
 */
export function respondPar(response: ParEndpointResponse): ParEndpointResponse {
  return { ...response, headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache', ...response.headers } };
}
