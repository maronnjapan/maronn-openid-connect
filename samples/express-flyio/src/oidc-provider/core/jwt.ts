import { arrayBufferToBase64Url, sign, stringToArrayBuffer } from './crypto-utils.js';

export function buildJoseHeader(
  algorithm: string,
  type: string,
  keyId?: string,
): Record<string, string> {
  const header: Record<string, string> = { alg: algorithm, typ: type };
  if (keyId) header.kid = keyId;
  return header;
}

export function encodeJwtSigningInput(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): string {
  const encode = (value: Record<string, unknown>) =>
    arrayBufferToBase64Url(stringToArrayBuffer(JSON.stringify(value)));
  return `${encode(header)}.${encode(payload)}`;
}

export async function signJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: CryptoKey,
): Promise<string> {
  const signingInput = encodeJwtSigningInput(header, payload);
  const signature = await sign(signingInput, privateKey);
  return `${signingInput}.${signature}`;
}
