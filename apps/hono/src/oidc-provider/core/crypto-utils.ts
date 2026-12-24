export async function sign(data: string, privateKey: CryptoKey): Promise<string> {
  const dataBuffer = stringToArrayBuffer(data);
  const algorithm = privateKey.algorithm;

  let signParams: AlgorithmIdentifier | EcdsaParams;

  if (algorithm.name === 'RSASSA-PKCS1-v1_5' && 'hash' in algorithm) {
    signParams = { name: 'RSASSA-PKCS1-v1_5' };
  } else if (algorithm.name === 'ECDSA' && 'namedCurve' in algorithm) {
    const namedCurve = (algorithm as EcKeyAlgorithm).namedCurve;
    // [^core.crypto-utils.1]
    const hash = namedCurve === 'P-256' ? 'SHA-256' : namedCurve === 'P-384' ? 'SHA-384' : 'SHA-512';
    signParams = { name: 'ECDSA', hash };
  } else {
    throw new Error(`Unsupported algorithm: ${algorithm.name}`);
  }

  const signature = await crypto.subtle.sign(signParams, privateKey, dataBuffer);
  return arrayBufferToBase64Url(signature);
}

export async function verify(data: string, signature: string, publicKey: CryptoKey): Promise<boolean> {
  const dataBuffer = stringToArrayBuffer(data);
  const signatureBuffer = base64UrlToArrayBuffer(signature);
  const algorithm = publicKey.algorithm;

  let verifyParams: AlgorithmIdentifier | EcdsaParams | RsaPssParams;

  if (algorithm.name === 'RSASSA-PKCS1-v1_5' && 'hash' in algorithm) {
    verifyParams = { name: 'RSASSA-PKCS1-v1_5' };
  } else if (algorithm.name === 'RSA-PSS' && (algorithm as RsaHashedKeyAlgorithm).hash.name === 'SHA-256') {
    // [^core.crypto-utils.2]
    verifyParams = { name: 'RSA-PSS', saltLength: 32 };
  } else if (algorithm.name === 'ECDSA' && 'namedCurve' in algorithm) {
    const namedCurve = (algorithm as EcKeyAlgorithm).namedCurve;
    // [^core.crypto-utils.3]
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

export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.generateKey(
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const [sigA, sigB] = await Promise.all([
    crypto.subtle.sign('HMAC', key, encoder.encode(a)),
    crypto.subtle.sign('HMAC', key, encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(sigA);
  const bytesB = new Uint8Array(sigB);
  if (bytesA.length !== bytesB.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i]! ^ bytesB[i]!;
  }
  return diff === 0;
}

export async function sha256(data: string): Promise<string> {
  const buffer = stringToArrayBuffer(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return arrayBufferToBase64Url(hashBuffer);
}

export function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];

    // [^core.crypto-utils.4]
    if (byte === undefined) {
      throw new Error('Unexpected undefined byte in ArrayBuffer');
    }

    binary += String.fromCharCode(byte);
  }
  const base64 = btoa(binary);
  // [^core.crypto-utils.5]
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToArrayBuffer(base64url: string): ArrayBuffer {
  // [^core.crypto-utils.6]
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  // [^core.crypto-utils.7]
  const paddedBase64 = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(paddedBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    // [^core.crypto-utils.8]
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
  // [^core.crypto-utils.9]
  while (i < bytes.length && bytes[i] === 0) {
    i++;
  }
  return (bytes.length - i) * 8;
}

async function importKeyFromJwk(
  jwkString: string,
  algorithm: RsaHashedImportParams | EcKeyImportParams = {
    name: 'RSASSA-PKCS1-v1_5',
    hash: 'SHA-256',
  },
  extractable = true,
  keyUsages?: KeyUsage[]
): Promise<CryptoKey> {
  const jwk = JSON.parse(jwkString) as JsonWebKey;

  // [^core.crypto-utils.10]
  const isPrivateKey = jwk.kty === 'RSA' ? 'd' in jwk : 'd' in jwk;

  // [^core.crypto-utils.11]
  const usages = keyUsages ?? (isPrivateKey ? ['sign'] : ['verify']);

  return crypto.subtle.importKey('jwk', jwk, algorithm, extractable, usages);
}

export async function importPrivateKeyFromJwk(
  jwkString: string,
  algorithm: RsaHashedImportParams | EcKeyImportParams = {
    name: 'RSASSA-PKCS1-v1_5',
    hash: 'SHA-256',
  },
  keyUsages?: KeyUsage[]
): Promise<CryptoKey> {

  return importKeyFromJwk(jwkString, algorithm, false, keyUsages);
}


export async function importPublicKeyFromJwk(
  jwkString: string,
  algorithm: RsaHashedImportParams | EcKeyImportParams = {
    name: 'RSASSA-PKCS1-v1_5',
    hash: 'SHA-256',
  },
  keyUsages?: KeyUsage[]
): Promise<CryptoKey> {
  return importKeyFromJwk(jwkString, algorithm, true, keyUsages);
}



export function extractAlgorithmParams(key: CryptoKey): RsaHashedImportParams | EcKeyImportParams {
  const algorithm = key.algorithm;

  if (algorithm.name === 'RSASSA-PKCS1-v1_5' && 'hash' in algorithm) {
    const rsaAlgo = algorithm as RsaHashedKeyAlgorithm;
    const hashName = rsaAlgo.hash.name;

    // [^core.crypto-utils.12]
    if (hashName === 'SHA-1') {
      throw new Error('Unsupported hash algorithm: SHA-1');
    }

    return {
      name: algorithm.name,
      hash: hashName as 'SHA-256' | 'SHA-384' | 'SHA-512',
    };
  }

  if (algorithm.name === 'ECDSA' && 'namedCurve' in algorithm) {
    const ecAlgo = algorithm as EcKeyAlgorithm;
    return {
      name: 'ECDSA',
      namedCurve: ecAlgo.namedCurve as 'P-256' | 'P-384' | 'P-521',
    };
  }

  throw new Error(`Unsupported algorithm: ${algorithm.name}`);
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

  // [^core.crypto-utils.13]
  throw new Error(`The JWK cannot be used with ${alg}`);
}

export function jwaToHashName(alg: string): 'SHA-256' | 'SHA-384' | 'SHA-512' {
  if (alg.endsWith('256')) return 'SHA-256';
  if (alg.endsWith('384')) return 'SHA-384';
  if (alg.endsWith('512')) return 'SHA-512';
  throw new Error(`Unsupported alg for hash claim: ${alg}`);
}

export function getJwaAlgorithm(key: CryptoKey): string {
  const algorithm = key.algorithm;

  if (algorithm.name === 'RSASSA-PKCS1-v1_5' && 'hash' in algorithm) {
    const hash = (algorithm as RsaHashedKeyAlgorithm).hash.name;
    return hash === 'SHA-256' ? 'RS256' : hash === 'SHA-384' ? 'RS384' : 'RS512';
  }

  if (algorithm.name === 'ECDSA' && 'namedCurve' in algorithm) {
    const curve = (algorithm as EcKeyAlgorithm).namedCurve;
    return curve === 'P-256' ? 'ES256' : curve === 'P-384' ? 'ES384' : 'ES512';
  }

  throw new Error(`Unsupported algorithm: ${algorithm.name}`);
}
