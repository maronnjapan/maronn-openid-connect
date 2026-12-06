import type { UserInfoEndpointResponse } from '../response.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'respond',
  endpoint: 'userinfo',
  kind: 'respond',
  label: '応答する（no-store）',
  spec: 'RFC 6750 §5.2',
  function: 'respondUserInfo',
  consumes: ['userInfoResponse'],
  produces: [],
  removable: false,
});

/**
 * UserInfo のレスポンスに、キャッシュを禁じるヘッダーを付けて返す。
 *
 * `Cache-Control: no-store` と `Pragma: no-cache` を付け、レスポンスに指定されたヘッダーはその後ろに残す（同じ名前ならレスポンスの値になる）。
 * `text`（署名した JWT）があればそのまま返し、なければ `body` を JSON のボディにする（`body` がなければ空のオブジェクト）。
 * ボディは、縁がそのステータスコードで返す（endpoints/handler.ts の `sendResponse()`）。
 *
 * UserInfo のレスポンスは成功でもエラーでも個人情報にかかわるので、プロキシなどの中継者にもキャッシュさせてはならない（RFC 6750 §5.2、OIDC Core 1.0 §16.4）。
 *
 * @spec RFC 6750 §5.2
 * @spec OIDC Core 1.0 §16.4
 */
export function respondUserInfo(response: UserInfoEndpointResponse): UserInfoEndpointResponse {
  const headers = { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers };
  if (response.text !== undefined) {
    return { ...response, headers };
  }
  return { ...response, body: response.body ?? {}, headers };
}
