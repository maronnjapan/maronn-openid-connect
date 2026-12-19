/**
 * src/internal/ のテストが使う、テスト専用の関数。
 *
 * core のテストは、core の `sign()`、`signJwt()`、`encodeJwtSigningInput()`、`generateIdToken()`、
 * `exportPublicJwk()` で署名や JWK を作る。experimental はこれらを写していないので、同じ値を作る関数をここに置く。
 * テストされる関数（`./crypto-utils.ts` など）は使わない。
 * tsconfig の exclude 対象なので、dist へは出ない（公開 package に載らない）。
 */
import type { Jwk } from './jwks.js';

function encodeTestBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 鍵のアルゴリズムに合う JWA の `alg` を返す。core の `getJwaAlgorithm()` と同じ規則で選ぶ。 */
function testJwaAlgorithmOf(key: CryptoKey): string {
  const algorithm = key.algorithm;
  if (algorithm.name === 'RSASSA-PKCS1-v1_5') {
    const hash = (algorithm as RsaHashedKeyAlgorithm).hash.name;
    return hash === 'SHA-256' ? 'RS256' : hash === 'SHA-384' ? 'RS384' : 'RS512';
  }
  if (algorithm.name === 'ECDSA') {
    const curve = (algorithm as EcKeyAlgorithm).namedCurve;
    return curve === 'P-256' ? 'ES256' : curve === 'P-384' ? 'ES384' : 'ES512';
  }
  throw new Error(`Unsupported algorithm: ${algorithm.name}`);
}

/**
 * 文字列の UTF-8 のバイト列に署名し、署名を base64url で返す。core の `sign()` と同じ規則で署名する。
 *
 * RSASSA-PKCS1-v1_5 の鍵はその鍵のハッシュ関数で、ECDSA の鍵は曲線から選んだハッシュ関数で署名する。
 */
export async function signTestData(data: string, privateKey: CryptoKey): Promise<string> {
  const algorithm = privateKey.algorithm;
  let signParams: AlgorithmIdentifier | EcdsaParams;
  if (algorithm.name === 'RSASSA-PKCS1-v1_5') {
    signParams = { name: 'RSASSA-PKCS1-v1_5' };
  } else if (algorithm.name === 'ECDSA') {
    const namedCurve = (algorithm as EcKeyAlgorithm).namedCurve;
    const hash = namedCurve === 'P-256' ? 'SHA-256' : namedCurve === 'P-384' ? 'SHA-384' : 'SHA-512';
    signParams = { name: 'ECDSA', hash };
  } else {
    throw new Error(`Unsupported algorithm: ${algorithm.name}`);
  }
  const signature = await crypto.subtle.sign(signParams, privateKey, new TextEncoder().encode(data));
  return encodeTestBase64Url(new Uint8Array(signature));
}

/** JWS の署名入力を返す。core の `encodeJwtSigningInput()` と同じ文字列を作る。 */
export function encodeTestSigningInput(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): string {
  const encode = (value: Record<string, unknown>) =>
    encodeTestBase64Url(new TextEncoder().encode(JSON.stringify(value)));
  return `${encode(header)}.${encode(payload)}`;
}

/** ヘッダーとペイロードに署名し、JWS のコンパクト形式を返す。core の `signJwt()` と同じ文字列を作る。 */
export async function signTestJws(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: CryptoKey,
): Promise<string> {
  const signingInput = encodeTestSigningInput(header, payload);
  return `${signingInput}.${await signTestData(signingInput, privateKey)}`;
}

/**
 * ID トークンに署名する。core の `generateIdToken()` と同じヘッダー（`alg`、`typ`、`kid`）で署名する。
 *
 * core の `generateIdToken()` と違い、ペイロードを検証しない。
 */
export async function signTestIdToken(options: {
  payload: Record<string, unknown>;
  privateKey: CryptoKey;
  keyId?: string;
}): Promise<string> {
  const header: Record<string, string> = { alg: testJwaAlgorithmOf(options.privateKey), typ: 'JWT' };
  if (options.keyId) header.kid = options.keyId;
  return signTestJws(header, options.payload, options.privateKey);
}

/** 公開鍵を JWK にして返す。core の `exportPublicJwk()` と同じメンバーを持つ JWK を作る。 */
export async function exportTestPublicJwk(key: CryptoKey, keyId?: string): Promise<Jwk> {
  const exported = await crypto.subtle.exportKey('jwk', key);
  const jwk: Jwk = { kty: exported.kty!, use: 'sig', alg: testJwaAlgorithmOf(key) };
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
