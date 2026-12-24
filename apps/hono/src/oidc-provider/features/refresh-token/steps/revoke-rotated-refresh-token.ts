import type { TokenRequestParams, ValidatedTokenRequest } from '../../../core/index.js';
import { step } from '../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'revoke-rotated-refresh-token',
  endpoint: 'token',
  feature: 'refresh-token',
  kind: 'persist',
  label: '古いリフレッシュトークンを失効させる',
  spec: 'OAuth 2.1 §4.3.1',
  function: 'revokeRotatedRefreshToken',
  consumes: ['params', 'validatedRequest'],
  produces: [],
  removable: true,
  after: ['issue-refresh-token'],
});

export async function revokeRotatedRefreshToken(
  deps: Pick<ProviderDependencies, 'config' | 'refreshTokenResolver'>,
  params: TokenRequestParams,
  validatedRequest: ValidatedTokenRequest,
): Promise<void> {
  if (validatedRequest.grantType !== 'refresh_token' || !params.refresh_token) return;
  // [^refresh-token.revoke-rotated-refresh-token.1]
  if (!deps.config.refreshTokenRotationEnabled) return;
  const refreshTokenResolver = deps.refreshTokenResolver;
  await refreshTokenResolver.revokeRefreshToken(params.refresh_token);
}
