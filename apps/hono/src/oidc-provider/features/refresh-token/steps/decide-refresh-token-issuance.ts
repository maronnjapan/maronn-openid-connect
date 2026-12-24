import {
  type TokenClientInfo,
  type ValidatedTokenRequest,
  clientAllowsRefreshTokenGrant,
} from '../../../core/index.js';
import { step } from '../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'decide-refresh-token-issuance',
  endpoint: 'token',
  feature: 'refresh-token',
  kind: 'decide',
  label: 'リフレッシュトークンを発行するか決める',
  spec: 'OIDC Core 1.0 §11 / RFC 9700 §4.14',
  function: 'decideRefreshTokenIssuance',
  consumes: ['tokenClient', 'validatedRequest'],
  produces: ['refreshTokenDecision'],
  removable: false,
});

export interface RefreshTokenDecision {
  grantHasOfflineAccess: boolean;
  boundSessionId: string | undefined;
  issueRefreshToken: boolean;
}

export function decideRefreshTokenIssuance(
  deps: Pick<ProviderDependencies, 'config'>,
  tokenClient: TokenClientInfo,
  validatedRequest: ValidatedTokenRequest,
): RefreshTokenDecision {
  const config = deps.config;

  // [^refresh-token.decide-refresh-token-issuance.1]
  const clientAllowsRefreshGrant = clientAllowsRefreshTokenGrant(tokenClient);

  // [^refresh-token.decide-refresh-token-issuance.2]
  const grantHasOfflineAccess =
    clientAllowsRefreshGrant &&
    (validatedRequest.grantType === 'refresh_token'
      ? validatedRequest.hadOfflineAccess
      : validatedRequest.scope.includes('offline_access'));

  // [^refresh-token.decide-refresh-token-issuance.3]
  const boundSessionId = grantHasOfflineAccess ? undefined : validatedRequest.sessionId;

  // [^refresh-token.decide-refresh-token-issuance.4]
  const keepsPresentedRefreshToken =
    validatedRequest.grantType === 'refresh_token' && !config.refreshTokenRotationEnabled;

  // [^refresh-token.decide-refresh-token-issuance.5]
  const issueRefreshToken =
    clientAllowsRefreshGrant &&
    !keepsPresentedRefreshToken &&
    (grantHasOfflineAccess ||
      (config.onlineRefreshTokenEnabled && boundSessionId !== undefined));

  return { grantHasOfflineAccess, boundSessionId, issueRefreshToken };
}
