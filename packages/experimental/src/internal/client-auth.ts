/**
 * core の `client-auth.ts` から、experimental の機能が使う関数と、その関数が呼ぶ関数を、JSDoc ごと写した。
 *
 * experimental は core を import しないので、使う関数と型の写しを持つ（`packages/experimental/README.md`）。
 * core のこれらを直したときは、ここも同じように直すかを確かめる。
 */

import type { ClientAuthMethod, TokenClientInfo } from './token-request.js';

/**
 * クライアントが使ってよい認証方式の一覧を返す。
 *
 * `tokenEndpointAuthMethods` が登録されていれば、その複製を返す。
 * 登録されていなければ、既定の `client_secret_basic` だけの一覧を返す。
 *
 * @spec OIDC Core 1.0 §9
 * @spec RFC 7591 §2
 * @throws {Error} 登録で `none` をほかの方式と並べているとき（パブリッククライアントかどうかが決まらないため）
 */
export function selectRegisteredClientAuthMethods(
  client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>,
): ClientAuthMethod[] {
  const methods = client.tokenEndpointAuthMethods;
  if (methods === undefined) return ['client_secret_basic'];
  if (methods.includes('none') && methods.length > 1) {
    throw new Error('tokenEndpointAuthMethods must not list none together with another method');
  }
  return [...methods];
}

/**
 * パブリッククライアントなら true を返す。
 *
 * パブリッククライアントは登録した方式が `none` のクライアントで、クライアント認証をせず、`client_id` だけで自分を示す。
 * 方式が登録されていなければ、既定の `client_secret_basic` として扱うので false を返す。
 *
 * @spec OAuth 2.1 §2.4
 * @spec RFC 7591 §2
 * @throws {Error} 登録で `none` をほかの方式と並べているとき（{@link selectRegisteredClientAuthMethods}）
 */
export function isPublicTokenClient(client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>): boolean {
  return selectRegisteredClientAuthMethods(client).includes('none');
}
