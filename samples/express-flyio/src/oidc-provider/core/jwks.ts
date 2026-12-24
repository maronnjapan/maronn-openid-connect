import { getJwaAlgorithm, extractAlgorithmParamsFromJwk } from './crypto-utils.js';
import type { SigningKey } from './signing-key.js';

export interface Jwk {
  kty: string;
  use: string;
  alg: string;
  kid?: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
  x5c?: string[];
  d?: undefined;
  p?: undefined;
  q?: undefined;
  dp?: undefined;
  dq?: undefined;
  qi?: undefined;
}

export interface JwkSet {
  keys: Jwk[];
}

export interface JwksKeyEntry {
  publicKey: CryptoKey;
  keyId?: string;
}

export async function exportPublicJwk(key: CryptoKey, keyId?: string): Promise<Jwk> {
  const alg = getJwaAlgorithm(key);

  const exported = await crypto.subtle.exportKey('jwk', key);

  const jwk: Jwk = {
    kty: exported.kty!,
    use: 'sig',
    alg,
  };

  if (keyId) {
    jwk.kid = keyId;
  }

  if (exported.kty === 'RSA') {
    jwk.n = exported.n;
    jwk.e = exported.e;
  } else if (exported.kty === 'EC') {
    jwk.crv = exported.crv;
    jwk.x = exported.x;
    jwk.y = exported.y;
  }

  return jwk;
}

export async function exportJwks(keys: JwksKeyEntry[]): Promise<JwkSet> {
  const jwks = await Promise.all(
    keys.map((entry) => exportPublicJwk(entry.publicKey, entry.keyId))
  );

  return { keys: jwks };
}

export async function signingKeysToJwkSet(keys: SigningKey[]): Promise<JwkSet> {
  const jwks = await Promise.all(
    keys.map(async (key) => {
      const algParams = extractAlgorithmParamsFromJwk(key.publicJwk);
      const publicKey = await crypto.subtle.importKey(
        'jwk',
        key.publicJwk,
        algParams,
        true,
        ['verify'],
      );
      return exportPublicJwk(publicKey, key.keyId);
    }),
  );

  return { keys: jwks };
}
