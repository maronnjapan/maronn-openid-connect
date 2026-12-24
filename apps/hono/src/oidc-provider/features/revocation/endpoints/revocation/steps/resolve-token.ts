import {
  requireRevocationToken,
  requireRevocationClient,
  resolveRevocationTarget,
  type ResolvedRevocationToken,
} from '../../../../../core/index.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'resolve-token',
  endpoint: 'revocation',
  feature: 'revocation',
  kind: 'resolve',
  label: '提示されたトークンを取得する',
  spec: 'RFC 7009 §2.1',
  function: 'resolveRevocationTokenTarget',
  consumes: ['params', 'authenticatedClientId'],
  produces: ['token', 'resolved'],
  removable: false,
});

export async function resolveRevocationTokenTarget(
  deps: Pick<ProviderDependencies, 'revocationResolvers'>,
  params: Record<string, string>,
  authenticatedClientId: string,
): Promise<{ token: string; resolved: ResolvedRevocationToken | null }> {
  const resolvers = deps.revocationResolvers;

  // [^revocation.revocation.resolve-token.1]
  const token = requireRevocationToken({
    token: typeof params.token === 'string' ? params.token : undefined,
  });

  // [^revocation.revocation.resolve-token.2]
  requireRevocationClient(authenticatedClientId);

  const resolved = await resolveRevocationTarget({
    token,
    tokenTypeHint:
      typeof params.token_type_hint === 'string' ? params.token_type_hint : undefined,
    resolvers,
  });
  return { token, resolved };
}
