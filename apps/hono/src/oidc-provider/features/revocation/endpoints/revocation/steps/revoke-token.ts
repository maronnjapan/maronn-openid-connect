import {
  type ResolvedRevocationToken,
  validateRevocationTokenClient,
  revokeResolvedToken,
  revokeGrantAccessTokens,
} from '../../../../../core/index.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'revoke-token',
  endpoint: 'revocation',
  feature: 'revocation',
  kind: 'persist',
  label: 'トークンと同じグラントのトークンを失効させる',
  spec: 'RFC 7009 §2.1',
  function: 'revokeToken',
  consumes: ['token', 'resolved', 'authenticatedClientId'],
  produces: [],
  removable: false,
});

export async function revokeToken(
  deps: Pick<ProviderDependencies, 'revocationResolvers'>,
  token: string,
  resolved: ResolvedRevocationToken | null,
  authenticatedClientId: string,
): Promise<void> {
  if (resolved === null) return;
  const resolvers = deps.revocationResolvers;

  // [^revocation.revocation.revoke-token.1]
  validateRevocationTokenClient(resolved, authenticatedClientId);

  await revokeResolvedToken(token, resolved, resolvers);

  // [^revocation.revocation.revoke-token.2]
  await revokeGrantAccessTokens(resolved, resolvers);
}
