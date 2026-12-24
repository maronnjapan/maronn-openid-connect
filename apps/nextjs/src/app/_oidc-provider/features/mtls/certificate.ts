export const certificatePolicy = { trustVerifiedClientCert: false };

export interface MtlsRequestInput {
  readonly clientCert: string | null;
  readonly dpop: string | null;
}

export interface ClientCertificate {
  readonly x5tS256: string;
  readonly chainVerified: boolean;
  readonly der?: Uint8Array;
}

const BYTE_SEQUENCE = /^:([A-Za-z0-9+/]*={0,2}):$/;

export async function readClientCertificate(input: MtlsRequestInput): Promise<ClientCertificate | undefined> {
  const der = decodeClientCertHeader(input.clientCert);
  if (der === undefined) return undefined;
  return { x5tS256: await certificateThumbprintOf(der), chainVerified: certificatePolicy.trustVerifiedClientCert, der };
}

export function decodeClientCertHeader(value: string | null): Uint8Array<ArrayBuffer> | undefined {
  const match = BYTE_SEQUENCE.exec((value ?? '').trim());
  if (match === null || match[1] === undefined) return undefined;
  let binary: string;
  try {
    binary = atob(match[1]);
  } catch {
    return undefined;
  }
  if (binary === '') return undefined;
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function certificateThumbprintOf(der: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', der));
  let binary = '';
  for (const byte of digest) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
