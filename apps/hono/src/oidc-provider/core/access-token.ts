import { buildJoseHeader, signJwt } from './jwt';
import { getJwaAlgorithm } from './crypto-utils';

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
  // [^core.access-token.1]
  if (!payload.iss) {
    throw new Error('Missing required claim: iss');
  }

  if (!payload.sub) {
    throw new Error('Missing required claim: sub');
  }

  if (payload.aud === undefined || payload.aud === null) {
    throw new Error('Missing required claim: aud');
  }

  // [^core.access-token.2]
  if (!Array.isArray(payload.aud) || payload.aud.length === 0) {
    throw new Error('Invalid aud claim: must be a non-empty array');
  }

  // [^core.access-token.3]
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

  // [^core.access-token.4]
  validatePayload(payload);

  // [^core.access-token.5]
  const header = buildJoseHeader(getJwaAlgorithm(privateKey), 'at+jwt', keyId);

  return signJwt(header, payload, privateKey);
}
