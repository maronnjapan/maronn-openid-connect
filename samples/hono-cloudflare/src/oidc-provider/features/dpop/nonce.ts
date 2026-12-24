import { shared } from '../../shared.js';
import { decodeBase64Url, encodeBase64Url } from './base64url.js';

export type DpopNonceServer = 'authorization-server' | 'resource-server';

export interface DpopNonceScope {
  server: DpopNonceServer;
  issuer: string;
}

export interface DpopNoncePolicy {
  now: number;
  lifetimeSeconds: number;
}

const DPOP_NONCE_RANDOM_BYTES = 12;

const DPOP_NONCE_PAYLOAD_BYTES = 8 + DPOP_NONCE_RANDOM_BYTES;

const DPOP_NONCE_FUTURE_SKEW_SECONDS = 5;

const MIN_DPOP_NONCE_SECRET_BYTES = 32;

let configuredDpopNonceKey: { secret: string; key: Promise<CryptoKey> } | undefined;

export async function dpopNonceKeyOf(secret: string | undefined): Promise<CryptoKey> {
  if (secret === undefined) {
    return shared('dpopNonceKey', () => importDpopNonceKey(crypto.getRandomValues(new Uint8Array(MIN_DPOP_NONCE_SECRET_BYTES))));
  }
  if (configuredDpopNonceKey?.secret !== secret) {
    const bytes = new TextEncoder().encode(secret);
    if (bytes.length < MIN_DPOP_NONCE_SECRET_BYTES) {
      throw new Error('The secret of the DPoP nonces must be at least 32 bytes long');
    }
    configuredDpopNonceKey = { secret, key: importDpopNonceKey(bytes) };
  }
  return configuredDpopNonceKey.key;
}

export async function issueDpopNonce(key: CryptoKey, scope: DpopNonceScope, now: number): Promise<string> {
  const payload = new Uint8Array(DPOP_NONCE_PAYLOAD_BYTES);
  const view = new DataView(payload.buffer);
  view.setUint32(0, Math.floor(now / 2 ** 32));
  view.setUint32(4, now >>> 0);
  payload.set(crypto.getRandomValues(new Uint8Array(DPOP_NONCE_RANDOM_BYTES)), 8);
  const mac = await crypto.subtle.sign('HMAC', key, macInputOf(scope, payload));
  return `${encodeBase64Url(payload)}.${encodeBase64Url(mac)}`;
}

export async function verifyDpopNonce(key: CryptoKey, nonce: string, scope: DpopNonceScope, policy: DpopNoncePolicy): Promise<boolean> {
  const { now, lifetimeSeconds } = policy;
  if (!Number.isFinite(lifetimeSeconds) || lifetimeSeconds < 0) {
    throw new Error('The lifetime of the DPoP nonces (dpopNonceLifetimeSeconds) must be a non-negative finite number');
  }
  const segments = nonce.split('.');
  if (segments.length !== 2) return false;
  const [payloadSegment = '', macSegment = ''] = segments;
  const payload = decodeBase64Url(payloadSegment);
  const mac = decodeBase64Url(macSegment);
  if (payload === undefined || mac === undefined) return false;
  if (!(await crypto.subtle.verify('HMAC', key, mac, macInputOf(scope, payload)))) return false;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const issuedAt = view.getUint32(0) * 2 ** 32 + view.getUint32(4);
  return issuedAt <= now + DPOP_NONCE_FUTURE_SKEW_SECONDS && now - issuedAt <= lifetimeSeconds;
}

function importDpopNonceKey(bytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function macInputOf(scope: DpopNonceScope, payload: Uint8Array): Uint8Array<ArrayBuffer> {
  const label = new TextEncoder().encode(`DPoP-Nonce\u0000${scope.server}\u0000${scope.issuer}\u0000`);
  const input = new Uint8Array(label.length + payload.length);
  input.set(label);
  input.set(payload, label.length);
  return input;
}
