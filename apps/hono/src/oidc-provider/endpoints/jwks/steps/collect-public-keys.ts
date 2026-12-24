import type { SigningKey } from '../../../core/index.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'collect-public-keys',
  endpoint: 'jwks',
  kind: 'resolve',
  label: '登録済みの署名鍵をすべて集める',
  function: 'collectPublishedKeys',
  consumes: [],
  produces: ['keys'],
  removable: false,
});

export function collectPublishedKeys(
  deps: Pick<ProviderDependencies, 'signingKeys' | 'idTokenSigningKeys' | 'userinfoSigningKeys'>,
): SigningKey[] {
  return [...deps.signingKeys, ...deps.idTokenSigningKeys, ...deps.userinfoSigningKeys];
}
