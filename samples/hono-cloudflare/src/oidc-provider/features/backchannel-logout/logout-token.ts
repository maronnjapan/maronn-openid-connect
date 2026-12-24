import {
  buildJoseHeader,
  generateRandomString,
  getJwaAlgorithm,
  selectSigningKeyByAlg,
  signJwt,
  type SigningKey,
} from '../../core/index.js';
import { LOGOUT_TOKEN_TYPE, buildLogoutTokenClaims } from './logout-token-claims.js';
import type { RegisteredClient } from '../../config.js';
import type { ProviderDependencies } from '../../dependencies.js';
import { backchannelLogoutConfig } from './config.js';

export function selectLogoutTokenSigningKey(
  deps: Pick<ProviderDependencies, 'config' | 'idTokenSigningKeys'>,
  client: RegisteredClient,
): SigningKey {
  const required = deps.config.requiredResponseSigningAlg;
  const alg = client.idTokenSignedResponseAlg ?? required;
  if (required !== undefined && required !== alg) {
    throw new Error(`The client registered the ID Token signing alg ${alg ?? 'RS256'}, not ${required}`);
  }
  return selectSigningKeyByAlg(deps.idTokenSigningKeys, alg);
}

export async function signLogoutToken(
  deps: Pick<ProviderDependencies, 'config'>,
  input: { signingKey: SigningKey; clientId: string; subject: string; sid: string; issuedAt: number },
): Promise<string> {
  const { signingKey, clientId, subject, sid, issuedAt } = input;
  const claims = buildLogoutTokenClaims({
    issuer: deps.config.issuer,
    clientId,
    subject,
    sessionId: sid,
    issuedAt,
    expiresIn: backchannelLogoutConfig.logoutTokenExpiresIn,
    jti: generateRandomString(32),
  });
  const header = buildJoseHeader(getJwaAlgorithm(signingKey.privateKey), LOGOUT_TOKEN_TYPE, signingKey.keyId);
  return signJwt(header, { ...claims }, signingKey.privateKey);
}
