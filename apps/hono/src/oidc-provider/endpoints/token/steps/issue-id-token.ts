import {
  type SigningKey,
  buildIdTokenPayload,
  computeAtHash,
  generateIdToken,
  type ValidatedTokenRequest,
} from '../../../core/index.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { idTokenSidOf } from '../../../logged-in-clients.js';

export const meta = step({
  id: 'issue-id-token',
  endpoint: 'token',
  kind: 'issue',
  label: 'ID トークンを発行する',
  spec: 'OIDC Core 1.0 §3.1.3.6 / §12.1',
  function: 'issueIdToken',
  consumes: ['idTokenSigningKey', 'accessToken', 'subject', 'authTime', 'nonce', 'validatedRequest', 'issuedAt', 'acr', 'amr'],
  produces: ['idToken'],
  removable: true,
  fallback: true,
});

export async function issueIdToken(
  deps: Pick<ProviderDependencies, 'config'>,
  input: {
    idTokenSigningKey: SigningKey;
    accessToken: string;
    subject: string;
    authTime: number | undefined;
    nonce: string | undefined;
    validatedRequest: ValidatedTokenRequest;
    issuedAt: number;
    acr: string | undefined;
    amr: string[] | undefined;
  },
): Promise<string | undefined> {
  const { idTokenSigningKey, accessToken, subject, authTime, nonce, validatedRequest, issuedAt, acr, amr } = input;
  const config = deps.config;

  // [^token.issue-id-token.1]
  if (!validatedRequest.scope.includes('openid')) {
    return undefined;
  }

  // [^token.issue-id-token.2]
  const atHash = await computeAtHash(accessToken, idTokenSigningKey.privateKey);

  const idTokenPayload = buildIdTokenPayload({
    issuer: config.issuer,
    subject,
    clientId: validatedRequest.clientId,
    scope: validatedRequest.scope,
    expiresIn: config.idTokenExpiresIn,
    issuedAt,
    atHash,
    nonce,
    authTime,
    acr,
    amr,
  });

  // [^token.issue-id-token.3]
  const sid = await idTokenSidOf(validatedRequest.sessionId);
  if (sid !== undefined) idTokenPayload.sid = sid;

  // [^token.issue-id-token.4]
  return generateIdToken({
    payload: idTokenPayload,
    privateKey: idTokenSigningKey.privateKey,
    keyId: idTokenSigningKey.keyId,
  });
}
