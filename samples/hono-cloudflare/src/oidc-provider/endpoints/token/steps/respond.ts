import type { TokenEndpointResponse } from '../response.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'respond',
  endpoint: 'token',
  kind: 'respond',
  label: '応答する（no-store）',
  spec: 'RFC 6749 §5.1',
  function: 'respondToken',
  consumes: ['tokenResponse'],
  produces: [],
  removable: false,
});

/**
 * レスポンスに、キャッシュさせないヘッダーを付けて返す。
 *
 * `Cache-Control: no-store` と `Pragma: no-cache` を付け、レスポンスに指定されたヘッダーはその後ろに残す（同じ名前ならレスポンスの値になる）。
 * トークンレスポンスもエラーレスポンスも、キャッシュさせてはならない（MUST NOT）ためである。
 * ボディは、縁が JSON にしてそのステータスコードで返す（endpoints/handler.ts の `sendResponse()`）。
 *
 * @spec RFC 6749 §5.1
 * @spec RFC 6749 §5.2
 */
export function respondToken(response: TokenEndpointResponse): TokenEndpointResponse {
  return {
    ...response,
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers },
  };
}
