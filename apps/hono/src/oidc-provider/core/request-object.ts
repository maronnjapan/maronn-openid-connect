import { isClientJwksUriError } from './client-jwks-uri';
import {
  base64UrlToArrayBuffer,
  importJwkForJwsVerification,
  resolveJwkSigningAlg,
  verify,
} from './crypto-utils';
import type { Jwk, JwkSet } from './jwks';

export class RequestObjectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestObjectError';
  }
}

export interface ParseRequestObjectOptions {
  loadJwks?: (header: { alg: string; kid?: string }) => Promise<JwkSet>;
  supportedSigningAlgs: string[];
  allowUnsigned: boolean;
  requiredSigningAlg?: string;
}

function decodeJwtSegment(segment: string): unknown {
  const json = new TextDecoder().decode(base64UrlToArrayBuffer(segment));
  return JSON.parse(json);
}

export async function parseRequestObject(
  request: string,
  options: ParseRequestObjectOptions,
): Promise<Record<string, unknown>> {
  if (typeof request !== 'string' || request.length === 0) {
    throw new RequestObjectError('request object is empty');
  }

  const parts = request.split('.');
  // [^core.request-object.1]
  if (parts.length !== 3) {
    throw new RequestObjectError(
      'request object is not a JWS compact serialization',
    );
  }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];

  let header: Record<string, unknown>;
  try {
    const decoded = decodeJwtSegment(headerB64);
    if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
      throw new Error('header is not a JSON object');
    }
    header = decoded as Record<string, unknown>;
  } catch {
    throw new RequestObjectError('request object header is not valid base64url JSON');
  }

  if ('crit' in header || 'b64' in header) {
    throw new RequestObjectError('unsupported request object header parameters');
  }
  let payload: unknown;
  try {
    payload = decodeJwtSegment(payloadB64);
  } catch {
    throw new RequestObjectError('request object payload is not valid base64url JSON');
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new RequestObjectError('request object payload is not a JSON object');
  }

  const alg = typeof header['alg'] === 'string' ? (header['alg'] as string) : undefined;
  if (!alg) {
    throw new RequestObjectError('request object header is missing alg');
  }

  // [^core.request-object.2]
  if (options.requiredSigningAlg !== undefined && alg !== options.requiredSigningAlg) {
    throw new RequestObjectError(
      'request object alg does not match the registered request_object_signing_alg',
    );
  }

  if (alg === 'none') {
    if (!options.allowUnsigned) {
      throw new RequestObjectError('unsigned request object (alg=none) is not supported');
    }
    // [^core.request-object.3]
    if (signatureB64 !== '') {
      throw new RequestObjectError('unsigned request object must not carry a signature');
    }
    return payload as Record<string, unknown>;
  }

  if (!options.supportedSigningAlgs.includes(alg)) {
    throw new RequestObjectError(`unsupported request object signing alg: ${alg}`);
  }

  const kid = typeof header['kid'] === 'string' ? (header['kid'] as string) : undefined;

  const keys: Jwk[] = (options.loadJwks ? await loadVerificationKeys(options.loadJwks, alg, kid) : undefined)?.keys ?? [];
  if (keys.length === 0) {
    throw new RequestObjectError('no JWKS registered to verify the request object signature');
  }

  // [^core.request-object.4]
  const keysOfKid: Jwk[] = kid === undefined ? keys.slice() : keys.filter((k) => k.kid === kid);
  if (keysOfKid.length === 0) {
    throw new RequestObjectError('no JWK matched the request object header (kid)');
  }

  // [^core.request-object.5]
  const candidates = keysOfKid.filter(
    (jwk) => (jwk.use === undefined || jwk.use === 'sig') && resolveJwkSigningAlg(jwk) === alg,
  );
  if (candidates.length === 0) {
    throw new RequestObjectError('no signing JWK matched the request object header (alg)');
  }

  const signingInput = `${headerB64}.${payloadB64}`;
  for (const jwk of candidates) {
    let publicKey: CryptoKey;
    try {
      publicKey = await importJwkForJwsVerification(jwk, alg);
    } catch {
      // [^core.request-object.6]
      continue;
    }
    try {
      if (await verify(signingInput, signatureB64, publicKey)) {
        return payload as Record<string, unknown>;
      }
    } catch {
    }
  }

  throw new RequestObjectError('request object signature verification failed');
}

async function loadVerificationKeys(
  loadJwks: NonNullable<ParseRequestObjectOptions['loadJwks']>,
  alg: string,
  kid: string | undefined,
): Promise<JwkSet> {
  try {
    return await loadJwks(kid === undefined ? { alg } : { alg, kid });
  } catch (e) {
    // [^core.request-object.7]
    if (isClientJwksUriError(e)) {
      throw new RequestObjectError('the client jwks_uri could not be retrieved');
    }
    throw e;
  }
}
