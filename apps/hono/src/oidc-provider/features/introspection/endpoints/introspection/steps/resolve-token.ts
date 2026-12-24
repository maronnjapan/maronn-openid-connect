import {
  requireIntrospectionToken,
  requireIntrospectionClient,
  resolveIntrospectionToken,
  type ResolvedIntrospectionToken,
} from '../../../../../core/index.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'resolve-token',
  endpoint: 'introspection',
  feature: 'introspection',
  kind: 'resolve',
  label: '提示されたトークンを取得する',
  spec: 'RFC 7662 §2.1',
  function: 'resolveIntrospectedToken',
  consumes: ['params', 'authenticatedClientId'],
  produces: ['resolved'],
  removable: false,
});

export async function resolveIntrospectedToken(
  deps: Pick<ProviderDependencies, 'introspectionAccessTokenResolver' | 'introspectionRefreshTokenResolver'>,
  params: Record<string, string>,
  authenticatedClientId: string,
): Promise<ResolvedIntrospectionToken | null> {
  const accessTokenResolver = deps.introspectionAccessTokenResolver;
  const refreshTokenResolver = deps.introspectionRefreshTokenResolver;

  // [^introspection.introspection.resolve-token.1]
  const token = requireIntrospectionToken({
    token: typeof params.token === 'string' ? params.token : undefined,
  });

  // [^introspection.introspection.resolve-token.2]
  requireIntrospectionClient(authenticatedClientId);

  return resolveIntrospectionToken({
    token,
    tokenTypeHint:
      typeof params.token_type_hint === 'string' ? params.token_type_hint : undefined,
    accessTokenResolver,
    refreshTokenResolver,
  });
}
