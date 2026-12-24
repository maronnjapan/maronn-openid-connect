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
  // [^1]
  const authenticationSessionResolver = deps.authenticationSessionResolver;

  // [^2]
  const { refreshTokenInfo } = await resolveRefreshToken(
    params,
    refreshTokenResolver,
  );

  // [^3]
  await validateRefreshTokenUnused(refreshTokenInfo, refreshTokenResolver);

  // [^4]
  validateRefreshTokenClient(refreshTokenInfo, authenticatedClientId);

  // [^5]
  validateRefreshTokenExpiration(refreshTokenInfo);

  // [^6]
  validateRefreshTokenIdleTimeout(refreshTokenInfo, undefined);

  // [^7]
  await validateRefreshTokenSession(refreshTokenInfo, authenticationSessionResolver);

  // [^8]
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
