import {
  generateRandomString,
  type ValidatedTokenRequest,
  TokenError,
  TokenErrorCode,
} from '../../../core/index.js';
import { refreshTokenRecordOf, type TokenBinding } from '../../../token-binding.js';
import type { RefreshTokenDecision } from './decide-refresh-token-issuance.js';
import { step } from '../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'issue-refresh-token',
  endpoint: 'token',
  feature: 'refresh-token',
  kind: 'issue',
  label: 'リフレッシュトークンを発行して保存する',
  spec: 'OAuth 2.1 §4.3.1 / §6.1',
  function: 'issueRefreshToken',
  consumes: ['refreshTokenDecision', 'subject', 'authTime', 'nonce', 'validatedRequest', 'issuedAt', 'audience', 'acr', 'amr', 'tokenBinding'],
  optional: ['tokenBinding'],
  produces: ['refreshToken'],
  removable: false,
});

export async function issueRefreshToken(
  deps: Pick<ProviderDependencies, 'refreshTokenStore' | 'config'>,
  input: {
    decision: RefreshTokenDecision;
    subject: string;
    authTime: number | undefined;
    nonce: string | undefined;
    validatedRequest: ValidatedTokenRequest;
    issuedAt: number;
    audience: string[];
    acr: string | undefined;
    amr: string[] | undefined;
    binding?: TokenBinding;
  },
): Promise<string | undefined> {
  const { decision, subject, authTime, nonce, validatedRequest, issuedAt, audience, acr, amr, binding } = input;
  if (!decision.issueRefreshToken) return undefined;

  const refreshTokenStore = deps.refreshTokenStore;
  const config = deps.config;
  const refreshToken = generateRandomString(32);

  // [^refresh-token.issue-refresh-token.1]
  if (authTime === undefined) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'authTime is required to issue a refresh token',
    );
  }
  // [^refresh-token.issue-refresh-token.2]
  const originalIssuedAt =
    validatedRequest.grantType === 'refresh_token'
      ? validatedRequest.originalIssuedAt
      : issuedAt;
  const refreshTokenExpiresAt = originalIssuedAt + config.refreshTokenAbsoluteLifetime;
  // [^refresh-token.issue-refresh-token.3]
  const refreshTokenScope =
    decision.grantHasOfflineAccess && !validatedRequest.scope.includes('offline_access')
      ? [...validatedRequest.scope, 'offline_access']
      : validatedRequest.scope;
  await refreshTokenStore.set(refreshToken, {
    subject,
    clientId: validatedRequest.clientId,
    scope: refreshTokenScope,
    expiresAt: refreshTokenExpiresAt,
    originalIssuedAt,
    used: false,
    grantId: validatedRequest.grantId,
    iat: issuedAt,
    issuer: config.issuer,
    audience,
    authTime,
    nonce,
    acr: validatedRequest.grantType === 'refresh_token' ? validatedRequest.acr : acr,
    amr: validatedRequest.grantType === 'refresh_token' ? validatedRequest.amr : amr,
    azp: validatedRequest.grantType === 'refresh_token' ? validatedRequest.azp : undefined,
    sessionId: decision.boundSessionId,
    ...refreshTokenRecordOf(binding),
  });

  return refreshToken;
}
