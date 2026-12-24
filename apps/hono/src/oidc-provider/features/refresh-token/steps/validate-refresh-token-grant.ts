import {
  type TokenRequestParams,
  resolveRefreshToken,
  validateRefreshTokenUnused,
  validateRefreshTokenClient,
  validateRefreshTokenExpiration,
  validateRefreshTokenIdleTimeout,
  validateRefreshTokenSession,
  validateRefreshTokenScope,
  buildValidatedRefreshTokenRequest,
  type ValidatedRefreshTokenRequest,
} from '../../../core/index.js';
import { step } from '../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'validate-refresh-token-grant',
  endpoint: 'token',
  feature: 'refresh-token',
  kind: 'validate',
  label: 'refresh_token グラントを検証する',
  spec: 'OAuth 2.1 §4.3.1 / RFC 6749 §6',
  function: 'validateRefreshTokenGrant',
  consumes: ['params', 'authenticatedClientId', 'grantType'],
  produces: ['refreshTokenRequest'],
  removable: false,
});

export async function validateRefreshTokenGrant(
  deps: Pick<ProviderDependencies, 'refreshTokenResolver' | 'authenticationSessionResolver'>,
  params: TokenRequestParams,
  authenticatedClientId: string,
  grantType: string,
): Promise<ValidatedRefreshTokenRequest | undefined> {
  if (grantType !== 'refresh_token') return undefined;
  const refreshTokenResolver = deps.refreshTokenResolver;
  // [^refresh-token.validate-refresh-token-grant.1]
  const authenticationSessionResolver = deps.authenticationSessionResolver;

  // [^refresh-token.validate-refresh-token-grant.2]
  const { refreshTokenInfo } = await resolveRefreshToken(
    params,
    refreshTokenResolver,
  );

  // [^refresh-token.validate-refresh-token-grant.3]
  await validateRefreshTokenUnused(refreshTokenInfo, refreshTokenResolver);

  // [^refresh-token.validate-refresh-token-grant.4]
  validateRefreshTokenClient(refreshTokenInfo, authenticatedClientId);

  // [^refresh-token.validate-refresh-token-grant.5]
  validateRefreshTokenExpiration(refreshTokenInfo);

  // [^refresh-token.validate-refresh-token-grant.6]
  validateRefreshTokenIdleTimeout(refreshTokenInfo, undefined);

  // [^refresh-token.validate-refresh-token-grant.7]
  await validateRefreshTokenSession(refreshTokenInfo, authenticationSessionResolver);

  // [^refresh-token.validate-refresh-token-grant.8]
  const effectiveScope = validateRefreshTokenScope(
    params.scope,
    refreshTokenInfo.scope,
  );

  return buildValidatedRefreshTokenRequest(
    refreshTokenInfo,
    authenticatedClientId,
    effectiveScope,
  );
}
