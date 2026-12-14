import {
  buildJoseHeader, decodeClientAssertion, encodeJwtSigningInput,
  type DecodedClientAssertion, type SigningKey,
} from '@maronn-openid-connect/core';
import type { Context, Fapi2Algorithm, Fapi2PublicKey } from './types.js';
import { requireValid } from './http.js';

export const algorithms = ['ES256', 'PS256', 'EdDSA'] as const;
const encoder = new TextEncoder();

/** RFC 7515 のパディングなしの base64url にする。 */
function encode(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** パディングや未使用ビットによる同じ値の別表現を拒否する。 */
function decode(value: string): Uint8Array<ArrayBuffer> {
  requireValid(typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value) && value.length <= 32768);
  const data = Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  requireValid(encode(data.buffer) === value);
  return data;
}

/** RFC 7638、8705、9449 が用いる SHA-256 の base64url 表現を求める。 */
export async function digest(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? encoder.encode(value) : new Uint8Array(value);
  return encode(await crypto.subtle.digest('SHA-256', bytes));
}

/** FAPI 2.0 SP §5.4.1 の許可リストと Web Crypto の署名パラメーターを対応付ける。 */
function parameters(alg: string) {
  switch (alg) {
    case 'PS256': return { name: 'RSA-PSS', hash: 'SHA-256', saltLength: 32 };
    case 'ES256': return { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
    case 'EdDSA': return { name: 'Ed25519' };
    default: throw new Error('Unsupported algorithm');
  }
}

/** 秘密成分・用途違い・弱い鍵を除き、RFC 7638 の必須メンバーを辞書順で取り出す。 */
function publicMembers(key: Fapi2PublicKey, alg: string): Fapi2PublicKey {
  requireValid(key && typeof key === 'object' && !Array.isArray(key));
  requireValid(!['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'].some(name => name in key));
  // Web Crypto は Ed25519 の公開鍵を RFC 9864 の完全指定名で export することがある。
  const ed25519 = alg === 'EdDSA' && key.alg === 'Ed25519';
  requireValid((key.use === undefined || key.use === 'sig') && (key.alg === undefined || key.alg === alg || ed25519));
  requireValid(key.key_ops === undefined || (Array.isArray(key.key_ops) && key.key_ops.includes('verify')));
  const { kty, crv, n, e, x, y } = key;
  if (alg === 'PS256') {
    requireValid(kty === 'RSA' && e && n && decode(e)[0]);
    const bytes = decode(n);
    requireValid(bytes[0] && bytes.length * 8 + 24 - Math.clz32(bytes[0]) >= 2048);
    return { e, kty, n };
  }
  requireValid(x && decode(x).length === 32);
  if (alg === 'ES256') {
    requireValid(kty === 'EC' && crv === 'P-256' && y && decode(y).length === 32);
    return { crv, kty, x, y };
  }
  requireValid(alg === 'EdDSA' && kty === 'OKP' && crv === 'Ed25519');
  return { crv, kty, x };
}

/** RFC 7638 の JWK Thumbprint を計算する。 */
export async function fapi2JwkThumbprint(jwk: Fapi2PublicKey): Promise<string> {
  const alg = jwk.kty === 'EC' ? 'ES256' : jwk.kty === 'RSA' ? 'PS256' : 'EdDSA';
  return digest(JSON.stringify(publicMembers(jwk, alg)));
}

/** JWS の構文を検査する。この段階の claims は署名検証まで信用しない。 */
export function unpack(jwt: string): DecodedClientAssertion {
  requireValid(jwt.length <= 65536);
  const decoded = decodeClientAssertion(jwt);
  for (const segment of jwt.split('.')) decode(segment);
  const h = decoded.header;
  requireValid(!('b64' in h || 'jku' in h || 'x5u' in h));
  requireValid(h.kid === undefined || typeof h.kid === 'string');
  return decoded;
}

/** 同じ kid の候補も鍵種・用途・アルゴリズムと署名が一致するまで照合する。 */
export async function verifySignature(jwt: DecodedClientAssertion, keys: readonly Fapi2PublicKey[]): Promise<void> {
  const params = parameters(jwt.alg);
  const signature = decode(jwt.signature);
  for (const key of keys) {
    if (jwt.kid !== undefined && jwt.kid !== key.kid) continue;
    try {
      const jwk = publicMembers(key, jwt.alg);
      const pub = await crypto.subtle.importKey('jwk', jwk, params, false, ['verify']);
      if (await crypto.subtle.verify(params, pub, signature, encoder.encode(jwt.signingInput))) return;
    } catch {
      // RFC 7517 フィールドが不適合でも次の同一 kid の候補を試す。
    }
  }
  throw new Error('Signature verification failed');
}

/** ID Token、JARM、署名付き introspection 応答に、起動時に検証した鍵を使う。 */
export async function sign(ctx: Pick<Context, 'signingKey' | 'alg'>, claims: Record<string, unknown>, typ = 'JWT'): Promise<string> {
  const header = buildJoseHeader(ctx.alg, typ, ctx.signingKey.keyId);
  const input = encodeJwtSigningInput(header, claims);
  const signature = await crypto.subtle.sign(parameters(ctx.alg), ctx.signingKey.privateKey, encoder.encode(input));
  return input + '.' + encode(signature);
}

/** 署名に使う秘密鍵と JWKS に出す公開鍵の対応を起動時に実署名で確認する。 */
export async function checkSigningKey(signingKey: SigningKey): Promise<{ alg: Fapi2Algorithm; jwk: Fapi2PublicKey }> {
  const { keyId, privateKey, publicJwk } = signingKey;
  const params = privateKey.algorithm;
  const alg = params.name === 'RSA-PSS' ? 'PS256' : params.name === 'ECDSA' ? 'ES256' : 'EdDSA';
  requireValid(keyId && privateKey.type === 'private' && params.name === parameters(alg).name);
  const jwk = { ...publicMembers(publicJwk, alg), kid: keyId, alg, use: 'sig' };
  await verifySignature(unpack(await sign({ signingKey, alg }, {})), [jwk]);
  return { alg, jwk };
}
