/**
 * The dependencies of provider.ts for the tests.
 */
import type { FeatureContextInput } from '../app/_oidc-provider/features/feature';
import { dependencies } from '../app/_oidc-provider/provider';

/**
 * 機能のコンテキストのフックに渡す入力を返す。
 *
 * 入力の依存は、provider.ts の `dependencies()` が返す依存から署名鍵を除き、`overrides` の値で上書きしたものである。
 *
 * @throws {Error} provider.ts の署名鍵を読み込めないとき。
 */
export async function featureContextInput(overrides: Partial<FeatureContextInput['deps']> = {}): Promise<FeatureContextInput> {
  const deps = await dependencies();
  if (deps === undefined) throw new Error('The signing keys of provider.ts did not load');
  const { signingKeys: _signingKeys, idTokenSigningKeys: _idTokenSigningKeys, userinfoSigningKeys: _userinfoSigningKeys, ...assembled } = deps;
  return { deps: { ...assembled, ...overrides } };
}
