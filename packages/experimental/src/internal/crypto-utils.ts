export async function verify(data: string, signature: string, publicKey: CryptoKey): Promise<boolean> {
  const dataBuffer = stringToArrayBuffer(data);
  const signatureBuffer = base64UrlToArrayBuffer(signature);
  const algorithm = publicKey.algorithm;

  let verifyParams: AlgorithmIdentifier | EcdsaParams | RsaPssParams;

  if (algorithm.name === 'RSASSA-PKCS1-v1_5' && 'hash' in algorithm) {
    verifyParams = { name: 'RSASSA-PKCS1-v1_5' };
  } else if (algorithm.name === 'RSA-PSS' && (algorithm as RsaHashedKeyAlgorithm).hash.name === 'SHA-256') {
    // [^experimental.internal.crypto-utils.1]
    verifyParams = { name: 'RSA-PSS', saltLength: 32 };
  } else if (algorithm.name === 'ECDSA' && 'namedCurve' in algorithm) {
    const namedCurve = (algorithm as EcKeyAlgorithm).namedCurve;
    // [^experimental.internal.crypto-utils.2]
    const hash = namedCurve === 'P-256' ? 'SHA-256' : namedCurve === 'P-384' ? 'SHA-384' : 'SHA-512';
    verifyParams = { name: 'ECDSA', hash };
  } else {
    throw new Error(`Unsupported algorithm: ${algorithm.name}`);
  }

  return crypto.subtle.verify(verifyParams, publicKey, signatureBuffer, dataBuffer);
}

export function generateRandomString(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return arrayBufferToBase64Url(bytes.buffer);
}

export function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];

    // [^experimental.internal.crypto-utils.3]
    if (byte === undefined) {
      throw new Error('Unexpected undefined byte in ArrayBuffer');
    }

    binary += String.fromCharCode(byte);
  }
  const base64 = btoa(binary);
  // [^experimental.internal.crypto-utils.4]
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToArrayBuffer(base64url: string): ArrayBuffer {
  // [^experimental.internal.crypto-utils.5]
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  // [^experimental.internal.crypto-utils.6]
  const paddedBase64 = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(paddedBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    // [^experimental.internal.crypto-utils.7]
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;

export function base64UrlToArrayBufferStrict(base64url: string): ArrayBuffer {
  if (!BASE64URL_PATTERN.test(base64url)) {
    throw new Error('Invalid base64url: contains characters outside the base64url alphabet');
  }
  if (base64url.length % 4 === 1) {
    throw new Error('Invalid base64url: malformed length');
  }
  return base64UrlToArrayBuffer(base64url);
}

export function stringToArrayBuffer(str: string): ArrayBuffer {
  return new TextEncoder().encode(str).buffer;
}

export function rsaModulusBitLength(jwkN: string): number {
  const bytes = new Uint8Array(base64UrlToArrayBuffer(jwkN));
  let i = 0;
  // [^experimental.internal.crypto-utils.8]
  while (i < bytes.length && bytes[i] === 0) {
    i++;
  }
  return (bytes.length - i) * 8;
}

export function extractAlgorithmParamsFromJwk(
  jwk: JsonWebKey
): RsaHashedImportParams | EcKeyImportParams {
  if (jwk.kty === 'RSA') {
    const alg = jwk.alg;
    const hash =
      alg === 'RS256'
        ? 'SHA-256'
        : alg === 'RS384'
          ? 'SHA-384'
          : alg === 'RS512'
            ? 'SHA-512'
            : null;
    if (!hash) {
      throw new Error(`Unsupported RSA alg: ${alg ?? '(missing)'}`);
    }
    return { name: 'RSASSA-PKCS1-v1_5', hash };
  }

  if (jwk.kty === 'EC') {
    const crv = jwk.crv;
    if (crv !== 'P-256' && crv !== 'P-384' && crv !== 'P-521') {
      throw new Error(`Unsupported EC curve: ${crv ?? '(missing)'}`);
    }
    return { name: 'ECDSA', namedCurve: crv };
  }

  throw new Error(`Unsupported kty: ${jwk.kty ?? '(missing)'}`);
}

function rsaSigningHashOf(alg: string): 'SHA-256' | 'SHA-384' | 'SHA-512' | undefined {
  switch (alg) {
    case 'RS256':
    case 'PS256':
      return 'SHA-256';
    case 'RS384':
      return 'SHA-384';
    case 'RS512':
      return 'SHA-512';
    default:
      return undefined;
  }
}

function ecSigningCurveOf(alg: string): 'P-256' | 'P-384' | 'P-521' | undefined {
  switch (alg) {
    case 'ES256':
      return 'P-256';
    case 'ES384':
      return 'P-384';
    case 'ES512':
      return 'P-521';
    default:
      return undefined;
  }
}

function ecSigningAlgOfCurve(crv: string | undefined): 'ES256' | 'ES384' | 'ES512' | undefined {
  switch (crv) {
    case 'P-256':
      return 'ES256';
    case 'P-384':
      return 'ES384';
    case 'P-521':
      return 'ES512';
    default:
      return undefined;
  }
}

const MIN_RSA_VERIFICATION_MODULUS_BITS = 2048;

export function resolveJwkSigningAlg(jwk: JsonWebKey): string | undefined {
  if (jwk.kty === 'RSA') {
    if (jwk.alg === undefined) {
      return 'RS256';
    }
    return rsaSigningHashOf(jwk.alg) === undefined ? undefined : jwk.alg;
  }
  if (jwk.kty === 'EC') {
    const curveAlg = ecSigningAlgOfCurve(jwk.crv);
    if (curveAlg === undefined || (jwk.alg !== undefined && jwk.alg !== curveAlg)) {
      return undefined;
    }
    return curveAlg;
  }
  return undefined;
}

export async function importJwkForJwsVerification(
  jwk: JsonWebKey,
  alg: string,
): Promise<CryptoKey> {
  if (resolveJwkSigningAlg(jwk) !== alg) {
    throw new Error(`The JWK cannot be used with ${alg}`);
  }

  const hash = rsaSigningHashOf(alg);
  if (hash !== undefined) {
    if (typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
      throw new Error('The RSA JWK has no n or e');
    }
    if (rsaModulusBitLength(jwk.n) < MIN_RSA_VERIFICATION_MODULUS_BITS) {
      throw new Error('RSA keys shorter than 2048 bits are not accepted (RFC 7518 §3.3)');
    }
    return crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e },
      { name: alg === 'PS256' ? 'RSA-PSS' : 'RSASSA-PKCS1-v1_5', hash },
      false,
      ['verify'],
    );
  }

  const namedCurve = ecSigningCurveOf(alg);
  if (namedCurve !== undefined) {
    if (typeof jwk.x !== 'string' || typeof jwk.y !== 'string') {
      throw new Error('The EC JWK has no x or y');
    }
    return crypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: namedCurve, x: jwk.x, y: jwk.y },
      { name: 'ECDSA', namedCurve },
      false,
      ['verify'],
    );
  }

  // [^experimental.internal.crypto-utils.9]
  throw new Error(`The JWK cannot be used with ${alg}`);
}
