import { getJwaAlgorithm } from '../../../core/index.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'collect-signing-algorithms',
  endpoint: 'discovery',
  kind: 'resolve',
  label: '公開する署名アルゴリズムを集める',
  spec: 'OIDC Core 1.0 §15.1 / §5.3.2',
  function: 'collectAdvertisedSigningKeys',
  consumes: [],
  produces: ['idTokenSigningKeys', 'userinfoSigningAlgValues'],
  removable: false,
});

export function collectAdvertisedSigningKeys(
  deps: Pick<ProviderDependencies, 'idTokenSigningKeys' | 'userinfoSigningKeys'>,
): {
  idTokenSigningKeys: CryptoKey[];
  userinfoSigningAlgValues: string[];
} {
  // [^discovery.collect-signing-algorithms.1]
  const idTokenSigningKeys: CryptoKey[] = deps.idTokenSigningKeys.map((k) => k.privateKey);

  // [^discovery.collect-signing-algorithms.2]
  const userinfoSigningAlgValues = [
    ...new Set(deps.userinfoSigningKeys.map((k) => getJwaAlgorithm(k.privateKey))),
  ];
  return { idTokenSigningKeys, userinfoSigningAlgValues };
}
