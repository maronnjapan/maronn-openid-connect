import { signingKeysToJwkSet, type JwkSet } from './core';
import type { ProviderDependencies } from './dependencies';

export async function idTokenHintJwks(deps: Pick<ProviderDependencies, 'jwksProvider' | 'idTokenSigningKeys'>): Promise<JwkSet> {
  if (deps.jwksProvider !== undefined) return deps.jwksProvider();
  return signingKeysToJwkSet(deps.idTokenSigningKeys);
}
