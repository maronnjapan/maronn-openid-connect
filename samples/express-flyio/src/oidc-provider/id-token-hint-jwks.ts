import { signingKeysToJwkSet, type JwkSet } from './core/index.js';
import type { ProviderDependencies } from './dependencies.js';

export async function idTokenHintJwks(deps: Pick<ProviderDependencies, 'jwksProvider' | 'idTokenSigningKeys'>): Promise<JwkSet> {
  if (deps.jwksProvider !== undefined) return deps.jwksProvider();
  return signingKeysToJwkSet(deps.idTokenSigningKeys);
}
