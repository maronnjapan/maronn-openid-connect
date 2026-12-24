import { generateAccessToken } from './access-token.js';
import type { AccessTokenPayload } from './access-token.js';
import { generateRandomString } from './crypto-utils.js';

export type AccessTokenFormat = 'jwt' | 'opaque';

export interface AccessTokenIssuanceContext {
  payload: AccessTokenPayload;
  privateKey?: CryptoKey;
  keyId?: string;
}

export interface AccessTokenIssuer {
  readonly format: AccessTokenFormat;
  issue(ctx: AccessTokenIssuanceContext): Promise<string>;
}

export function createJwtAccessTokenIssuer(): AccessTokenIssuer {
  return {
    format: 'jwt',
    async issue(ctx) {
      if (!ctx.privateKey) {
        throw new Error('JWT access token issuer requires a privateKey');
      }
      const payload: AccessTokenPayload =
        ctx.payload.nbf === undefined
          ? { ...ctx.payload, nbf: ctx.payload.iat }
          : ctx.payload;
      return generateAccessToken({
        payload,
        privateKey: ctx.privateKey,
        keyId: ctx.keyId,
      });
    },
  };
}

export function createOpaqueAccessTokenIssuer(byteLength = 32): AccessTokenIssuer {
  if (!Number.isInteger(byteLength) || byteLength <= 0) {
    throw new Error(`Opaque access token byteLength must be a positive integer: got ${byteLength}`);
  }
  return {
    format: 'opaque',
    async issue() {
      return generateRandomString(byteLength);
    },
  };
}
