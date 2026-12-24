import { buildJoseHeader, signJwt } from './jwt.js';
import { getJwaAlgorithm } from './crypto-utils.js';

export interface AccessTokenPayload {
  iss: string;
  sub: string;
  aud: string[];
  exp: number;
  iat: number;
  nbf?: number;
  jti?: string;
  scope?: string;
  client_id?: string;
  acr?: string;
  [key: string]: unknown;
}

export interface GenerateAccessTokenOptions {
  payload: AccessTokenPayload;
  privateKey: CryptoKey;
  keyId?: string;
}


function validatePayload(payload: AccessTokenPayload): void {
  if (!payload.iss) {
    throw new Error('Missing required claim: iss');
  }

  if (!payload.sub) {
    throw new Error('Missing required claim: sub');
  }

  if (payload.aud === undefined || payload.aud === null) {
    throw new Error('Missing required claim: aud');
  }

  if (!Array.isArray(payload.aud) || payload.aud.length === 0) {
    throw new Error('Invalid aud claim: must be a non-empty array');
  }

  validateAccessTokenExpiration(payload.exp, Math.floor(Date.now() / 1000), 60);

  if (payload.iat === undefined || payload.iat === null) {
    throw new Error('Missing required claim: iat');
  }
}

export function validateAccessTokenExpiration(
  expiration: number | undefined | null,
  now: number,
  leeway: number,
): void {
  if (expiration === undefined || expiration === null) {
    throw new Error('Missing required claim: exp');
  }

  if (expiration < now - leeway) {
    throw new Error('Token expiration time is in the past');
  }
}

export async function generateAccessToken(options: GenerateAccessTokenOptions): Promise<string> {
  const { payload, privateKey, keyId } = options;

  validatePayload(payload);

  const header = buildJoseHeader(getJwaAlgorithm(privateKey), 'at+jwt', keyId);

  return signJwt(header, payload, privateKey);
}
