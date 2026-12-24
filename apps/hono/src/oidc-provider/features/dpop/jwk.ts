import { decodeBase64Url, encodeBase64Url } from './base64url.js';
import { DpopError } from './errors.js';

export const SUPPORTED_DPOP_SIGNING_ALGS = [
  'ES256',
  'ES384',
  'ES512',
  'PS256',
  'PS384',
  'PS512',
  'RS256',
  'RS384',
  'RS512',
  'EdDSA',
] as const;

export type DpopSigningAlg = (typeof SUPPORTED_DPOP_SIGNING_ALGS)[number];

export interface DpopPublicJwk {
  kty: 'RSA' | 'EC' | 'OKP';
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
  [member: string]: unknown;
}

const PRIVATE_KEY_MEMBERS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'] as const;

const MIN_RSA_MODULUS_BITS = 2048;

interface AlgorithmProfile {
  kty: DpopPublicJwk['kty'];
  crv?: string;
  coordinateLength?: number;
  importParams: { name: string; hash?: string; namedCurve?: string };
  verifyParams: { name: string; saltLength?: number; hash?: string };
  signatureLength?: number;
}

function profileOf(alg: string): AlgorithmProfile | undefined {
  const rsaHash = /^(?:RS|PS)(256|384|512)$/.exec(alg)?.[1];
  if (rsaHash !== undefined) {
    const bits = Number(rsaHash);
    // [^dpop.jwk.1]
    return alg.startsWith('PS')
      ? { kty: 'RSA', importParams: { name: 'RSA-PSS', hash: `SHA-${bits}` }, verifyParams: { name: 'RSA-PSS', saltLength: bits / 8 } }
      : { kty: 'RSA', importParams: { name: 'RSASSA-PKCS1-v1_5', hash: `SHA-${bits}` }, verifyParams: { name: 'RSASSA-PKCS1-v1_5' } };
  }
  switch (alg) {
    case 'ES256':
      return ecProfile('P-256', 'SHA-256', 32);
    case 'ES384':
      return ecProfile('P-384', 'SHA-384', 48);
    case 'ES512':
      return ecProfile('P-521', 'SHA-512', 66);
    case 'EdDSA':
      return { kty: 'OKP', crv: 'Ed25519', coordinateLength: 32, importParams: { name: 'Ed25519' }, verifyParams: { name: 'Ed25519' } };
    default:
      return undefined;
  }
}

function ecProfile(crv: string, hash: string, coordinateLength: number): AlgorithmProfile {
  return {
    kty: 'EC',
    crv,
    coordinateLength,
    importParams: { name: 'ECDSA', namedCurve: crv },
    verifyParams: { name: 'ECDSA', hash },
    signatureLength: coordinateLength * 2,
  };
}

export function isSupportedDpopSigningAlg(alg: string): alg is DpopSigningAlg {
  return (SUPPORTED_DPOP_SIGNING_ALGS as readonly string[]).includes(alg);
}

export function validateDpopProofJwk(jwk: unknown, alg: string): DpopPublicJwk {
  if (typeof jwk !== 'object' || jwk === null || Array.isArray(jwk)) {
    throw invalidJwk('The DPoP proof jwk header is not a JSON object');
  }
  const key = jwk as Record<string, unknown>;
  if (PRIVATE_KEY_MEMBERS.some((member) => member in key)) {
    throw invalidJwk('The DPoP proof jwk header must not contain a private key');
  }
  const profile = profileOf(alg);
  if (profile === undefined || key.kty !== profile.kty) {
    throw invalidJwk('The DPoP proof jwk header does not match the alg');
  }
  if (profile.crv !== undefined && key.crv !== profile.crv) {
    throw invalidJwk('The DPoP proof jwk header does not match the alg');
  }
  const members = profile.kty === 'RSA' ? ['n', 'e'] : profile.kty === 'EC' ? ['x', 'y'] : ['x'];
  for (const member of members) {
    const value = key[member];
    const bytes = typeof value === 'string' && value !== '' ? decodeBase64Url(value) : undefined;
    if (bytes === undefined || !hasPublicKeyLength(bytes, profile)) {
      throw invalidJwk('The DPoP proof jwk header is not a valid public key');
    }
  }
  if (profile.kty === 'RSA' && rsaModulusBits(key.n as string) < MIN_RSA_MODULUS_BITS) {
    throw invalidJwk('RSA keys shorter than 2048 bits are not accepted');
  }
  return key as DpopPublicJwk;
}

function hasPublicKeyLength(bytes: Uint8Array, profile: AlgorithmProfile): boolean {
  if (profile.coordinateLength !== undefined) return bytes.length === profile.coordinateLength;
  return bytes.length > 0 && bytes[0] !== 0;
}

function rsaModulusBits(n: string): number {
  const bytes = decodeBase64Url(n) ?? new Uint8Array();
  if (bytes.length === 0) return 0;
  return (bytes.length - 1) * 8 + (32 - Math.clz32(bytes[0] as number));
}

export async function computeJwkThumbprint(jwk: DpopPublicJwk): Promise<string> {
  const required: Record<string, unknown> =
    jwk.kty === 'RSA'
      ? { e: jwk.e, kty: jwk.kty, n: jwk.n }
      : jwk.kty === 'EC'
        ? { crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }
        : { crv: jwk.crv, kty: jwk.kty, x: jwk.x };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(required)));
  return encodeBase64Url(digest);
}

export async function verifyJwsSignature(
  jwk: DpopPublicJwk,
  alg: string,
  signingInput: string,
  signature: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const profile = profileOf(alg);
  if (profile === undefined) return false;
  if (profile.signatureLength !== undefined && signature.length !== profile.signatureLength) return false;
  const publicMembers =
    profile.kty === 'RSA'
      ? { kty: 'RSA', n: jwk.n, e: jwk.e }
      : profile.kty === 'EC'
        ? { kty: 'EC', crv: jwk.crv, x: jwk.x, y: jwk.y }
        : { kty: 'OKP', crv: jwk.crv, x: jwk.x };
  try {
    const key = await crypto.subtle.importKey('jwk', publicMembers as JsonWebKey, profile.importParams, false, ['verify']);
    return await crypto.subtle.verify(profile.verifyParams, key, signature, new TextEncoder().encode(signingInput));
  } catch {
    return false;
  }
}

function invalidJwk(description: string): DpopError {
  return new DpopError('invalid_dpop_proof', description);
}
