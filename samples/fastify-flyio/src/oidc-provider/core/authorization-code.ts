import { generateRandomString } from './crypto-utils.js';
import type { AuthorizationResponseParams } from './auth-transaction.js';
import type { ClaimsParameter } from './userinfo.js';

export interface AuthorizationCodeData {
  code: string;
  grantId: string;
  clientId: string;
  redirectUri: string;
  redirectUriExplicit: boolean;
  scope: string[];
  subject: string;
  codeChallenge?: string;
  codeChallengeMethod?: 'S256';
  used: boolean;
  expiresAt: number;
  nonce?: string;
  authTime?: number;
  audience?: string[];
  acrValues?: string;
  claims?: ClaimsParameter;
  sessionId?: string;
  transactionId?: string;
}

export interface CreateAuthorizationCodeOptions {
  authorizationResponse: AuthorizationResponseParams;
  subject: string;
  authTime: number;
  ttlSeconds?: number;
  sessionId?: string;
}

const DEFAULT_AUTH_CODE_TTL_SECONDS = 300;

export async function createAuthorizationCode(
  options: CreateAuthorizationCodeOptions,
): Promise<AuthorizationCodeData> {
  const { authorizationResponse, subject, authTime, ttlSeconds, sessionId } = options;

  return buildAuthorizationCodeData(authorizationResponse, {
    code: generateRandomString(32),
    grantId: generateRandomString(32),
    subject,
    authTime,
    ttlSeconds: ttlSeconds ?? DEFAULT_AUTH_CODE_TTL_SECONDS,
    now: Math.floor(Date.now() / 1000),
    sessionId,
  });
}

export function buildAuthorizationCodeData(
  authorizationResponse: AuthorizationResponseParams,
  options: {
    code: string;
    grantId: string;
    subject: string;
    authTime: number;
    ttlSeconds: number;
    now: number;
    sessionId?: string;
  },
): AuthorizationCodeData {
  const { code, grantId, subject, authTime, ttlSeconds, now, sessionId } = options;

  const data: AuthorizationCodeData = {
    code,
    grantId,
    clientId: authorizationResponse.clientId,
    redirectUri: authorizationResponse.redirectUri,
    redirectUriExplicit: authorizationResponse.redirectUriExplicit,
    scope: authorizationResponse.scope,
    subject,
    used: false,
    expiresAt: now + ttlSeconds,
    authTime,
  };

  if (authorizationResponse.codeChallenge !== undefined) {
    data.codeChallenge = authorizationResponse.codeChallenge;
  }
  if (authorizationResponse.codeChallengeMethod !== undefined) {
    data.codeChallengeMethod = authorizationResponse.codeChallengeMethod;
  }
  if (authorizationResponse.nonce !== undefined) {
    data.nonce = authorizationResponse.nonce;
  }
  if (authorizationResponse.audience !== undefined) {
    data.audience = authorizationResponse.audience;
  }
  if (authorizationResponse.acrValues !== undefined) {
    data.acrValues = authorizationResponse.acrValues;
  }
  if (authorizationResponse.claims !== undefined) {
    data.claims = authorizationResponse.claims;
  }
  if (sessionId !== undefined) {
    data.sessionId = sessionId;
  }
  if (authorizationResponse.transactionId !== undefined) {
    data.transactionId = authorizationResponse.transactionId;
  }

  return data;
}
