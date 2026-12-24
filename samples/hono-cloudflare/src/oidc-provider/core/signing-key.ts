import { getJwaAlgorithm, rsaModulusBitLength } from './crypto-utils.js';

export interface SigningKey {
  privateKey: CryptoKey;
  publicJwk: JsonWebKey;
  keyId: string;
}

export interface SigningKeyProvider {
  getSigningKeys(): Promise<SigningKey[]>;
}

export function selectSigningKeyByAlg(
  keys: readonly SigningKey[],
  requestedAlg: string | undefined,
): SigningKey {
  if (keys.length === 0) {
    throw new Error('No signing keys available');
  }
  const alg = requestedAlg ?? 'RS256';
  for (const key of keys) {
    try {
      if (getJwaAlgorithm(key.privateKey) === alg) {
        return key;
      }
    } catch {
    }
  }
  throw new Error(`No signing key registered for alg "${alg}"`);
}

export function assertHasRs256Key(keys: CryptoKey[]): void {
  for (const key of keys) {
    try {
      if (getJwaAlgorithm(key) === 'RS256') {
        return;
      }
    } catch {
    }
  }
  throw new Error(
    'OIDC Core 1.0 §15.1 violation: at least one RS256 (RSASSA-PKCS1-v1_5 with SHA-256) key is required',
  );
}

export function assertKidStrategyConsistent(keys: readonly SigningKey[]): void {
  if (keys.length <= 1) return;
  const seen = new Set<string>();
  for (const key of keys) {
    if (!key.keyId) {
      throw new Error(
        'Multiple signing keys are published but a key has an empty kid (RFC 7517 §4.5)',
      );
    }
    if (seen.has(key.keyId)) {
      throw new Error(`Duplicate kid in signing key set: ${key.keyId} (RFC 7517 §4.5)`);
    }
    seen.add(key.keyId);
  }
}

export interface KeyStrengthPolicy {
  minRsaModulusBits?: number;
  allowedCurves?: readonly string[];
}

const DEFAULT_MIN_RSA_MODULUS_BITS = 2048;
const DEFAULT_ALLOWED_CURVES: readonly string[] = ['P-256', 'P-384', 'P-521'];

export function assertKeyStrength(
  keys: readonly SigningKey[],
  policy?: KeyStrengthPolicy,
): void {
  const minRsaModulusBits = policy?.minRsaModulusBits ?? DEFAULT_MIN_RSA_MODULUS_BITS;
  const allowedCurves = policy?.allowedCurves ?? DEFAULT_ALLOWED_CURVES;

  for (const key of keys) {
    const jwk = key.publicJwk;

    if (jwk.kty === 'RSA') {
      if (!jwk.n) {
        throw new Error(
          `Signing key "${key.keyId}" is an RSA key but its public JWK has no modulus (n)`,
        );
      }
      const bits = rsaModulusBitLength(jwk.n);
      if (bits < minRsaModulusBits) {
        throw new Error(
          `Signing key "${key.keyId}" has a ${bits}-bit RSA modulus; minimum allowed is ${minRsaModulusBits} bits (NIST SP 800-131A Rev.2)`,
        );
      }
      continue;
    }

    if (jwk.kty === 'EC') {
      if (!jwk.crv || !allowedCurves.includes(jwk.crv)) {
        throw new Error(
          `Signing key "${key.keyId}" uses unsupported EC curve "${jwk.crv ?? '(missing)'}"; allowed curves: ${allowedCurves.join(', ')}`,
        );
      }
      continue;
    }

    throw new Error(
      `Signing key "${key.keyId}" uses unsupported key type "${jwk.kty ?? '(missing)'}"`,
    );
  }
}

export interface CachedSigningKeyProvider extends SigningKeyProvider {
  invalidate(): void;
}

export function createCachedSigningKeyProvider(
  base: SigningKeyProvider,
  ttlMs: number,
): CachedSigningKeyProvider {
  let cache: { keys: SigningKey[]; expiresAt: number } | null = null;

  return {
    async getSigningKeys(): Promise<SigningKey[]> {
      if (!cache || Date.now() > cache.expiresAt) {
        const keys = await base.getSigningKeys();
        cache = { keys, expiresAt: Date.now() + ttlMs };
      }
      return cache.keys;
    },
    invalidate(): void {
      cache = null;
    },
  };
}
