import { signingKeysToJwkSet, type JwkSet } from '@maronn-openid-connect/core';
import type { ProviderDependencies } from './dependencies.js';

/**
 * ID トークンの検証鍵を、渡されたプロバイダか OP の ID トークンの署名鍵から読んで返す。
 *
 * 既定の振る舞いを依存のコールバックに隠さず、使うエンドポイントから呼ぶ。
 * 独自のプロバイダ（`jwksProvider`）が無ければ、OP が ID トークンに署名する鍵の公開鍵を返す。
 * 依存の組み立てが ID トークンの署名鍵を必ず入れるので、どちらも無いことはない。
 */
export async function idTokenHintJwks(deps: Pick<ProviderDependencies, 'jwksProvider' | 'idTokenSigningKeys'>): Promise<JwkSet> {
  if (deps.jwksProvider !== undefined) return deps.jwksProvider();
  return signingKeysToJwkSet(deps.idTokenSigningKeys);
}
