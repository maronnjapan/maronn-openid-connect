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
  const authenticationSessionResolver = deps.authenticationSessionResolver;

  const { refreshTokenInfo } = await resolveRefreshToken(
    params,
    refreshTokenResolver,
  );

  await validateRefreshTokenUnused(refreshTokenInfo, refreshTokenResolver);

  validateRefreshTokenClient(refreshTokenInfo, authenticatedClientId);

  validateRefreshTokenExpiration(refreshTokenInfo);

  validateRefreshTokenIdleTimeout(refreshTokenInfo, undefined);

  await validateRefreshTokenSession(refreshTokenInfo, authenticationSessionResolver);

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
