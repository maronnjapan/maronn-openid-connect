/**
 * wag-draft-02 テスト専用フィクスチャ。
 *
 * tsconfig の exclude 対象なので dist へは出ない（公開 package に載らない）。
 * 鍵生成と JWS 組み立てを Web Crypto API だけで行い、edge-runtime 環境の
 * テストでそのまま動くようにしている。
 */
import type { Jwk, JwkSet } from '@maronn-openid-connect/core';

export interface TestEs256Key {
  privateKey: CryptoKey;
  jwk: Jwk;
  jwks: JwkSet;
}

/** ES256 鍵ペアを生成し、秘密鍵と公開 JWK セットを返す。 */
export async function generateTestEs256Key(keyId: string): Promise<TestEs256Key> {
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const jwk = (await crypto.subtle.exportKey('jwk', keyPair.publicKey)) as Jwk;
  jwk.alg = 'ES256';
  jwk.use = 'sig';
  jwk.kid = keyId;
  return { privateKey: keyPair.privateKey, jwk, jwks: { keys: [jwk] } };
}

function base64UrlFromBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlFromJson(value: unknown): string {
  return base64UrlFromBytes(new TextEncoder().encode(JSON.stringify(value)));
}

/** 任意のヘッダーとペイロードで、ES256 の compact JWS を組み立てる。 */
export async function signTestJwt(options: {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  privateKey: CryptoKey;
}): Promise<string> {
  const signingInput = `${base64UrlFromJson(options.header)}.${base64UrlFromJson(options.payload)}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    options.privateKey,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${base64UrlFromBytes(new Uint8Array(signature))}`;
}
