import { CLIENT_ASSERTION_TYPE_JWT_BEARER, encodeJwtSigningInput, generateRandomString } from '@maronn-openid-connect/core';
import {
  createFapi2MemoryStore, createFapi2Provider, fapi2JwkThumbprint,
  type Fapi2Algorithm, type Fapi2Client, type Fapi2Options, type Fapi2Provider, type VerifiedClientCertificate,
} from './index.js';

export const issuer = 'https://op.example/fapi';
export const mtls = 'https://mtls.example/fapi';
export const callback = 'https://rp.example/cb';
export const resource = 'https://rs.example/accounts';
export const cert = { der: Uint8Array.of(48, 8, 255, 4, 19), subjectDn: 'CN=Client' };
export const otherCert = { der: Uint8Array.of(48, 8, 255, 4, 20), subjectDn: 'CN=Other' };
export const verifier = 'abCD~_-.1234'.repeat(4);
export const nonce = 'x'.repeat(64);

export function seconds() { return Math.floor(Date.now() / 1000); }

function b64(data: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hash(data: string | Uint8Array) {
  return b64(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data));
}

export async function keys(alg: Fapi2Algorithm = 'ES256', kid = 'test-key') {
  const algorithm = alg === 'PS256' ? {
    name: 'RSA-PSS', modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256', saltLength: 32,
  } : alg === 'EdDSA' ? { name: 'Ed25519' } : { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
  const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']) as CryptoKeyPair;
  const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid };
  async function jwt(claims: Record<string, unknown>, header: Record<string, unknown> = {}) {
    const input = encodeJwtSigningInput({ kid, alg, ...header }, claims);
    const signature = await crypto.subtle.sign(algorithm, pair.privateKey, new TextEncoder().encode(input));
    return input + '.' + b64(signature);
  }
  async function proof(url: string, changes: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
    return jwt({ htu: url, htm: 'POST', iat: seconds(), jti: generateRandomString(16), ...changes },
      { typ: 'dpop+jwt', jwk, kid: undefined, ...header });
  }
  return { keyId: kid, privateKey: pair.privateKey, publicJwk: jwk, algorithm, jwt, proof };
}

export type Keys = Awaited<ReturnType<typeof keys>>;

export async function verified(jwt: string, jwk: JsonWebKey, algorithm: Keys['algorithm']) {
  const [header, payload, signature] = jwt.split('.') as [string, string, string];
  const decode = (s: string) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify']);
  const valid = await crypto.subtle.verify(algorithm, key, Uint8Array.from(decode(signature), c => c.charCodeAt(0)),
    new TextEncoder().encode(header + '.' + payload));
  if (!valid) throw new Error('Invalid signature');
  return { header: JSON.parse(decode(header)), claims: JSON.parse(decode(payload)) };
}

export function post(op: Fapi2Provider, path: string, params: Record<string, string>, certificate?: VerifiedClientCertificate,
  headers: Record<string, string> = {}) {
  const url = path.startsWith('/') ? issuer + path : path;
  return op.handleRequest(new Request(url, { method: 'POST', body: new URLSearchParams(params), headers }), certificate);
}

export async function fixture(
  authentication: 'private_key_jwt' | 'tls_client_auth' = 'tls_client_auth',
  binding: 'mtls' | 'dpop' = 'mtls', jar = false, jarm = false, alg: Fapi2Algorithm = 'ES256',
  authorize?: Fapi2Options['authorize'],
) {
  const [opKey, assertionKey, jarKey, dpop] = await Promise.all([keys(alg), keys(), keys(), keys()]);
  const client: Fapi2Client = {
    clientId: 'rp', redirectUris: [callback], scopes: ['openid', 'profile', 'accounts', 'email'],
    grantTypes: ['authorization_code', 'client_credentials', 'refresh_token'],
    authentication: authentication === 'tls_client_auth' ? { method: authentication, subjectDn: cert.subjectDn }
      : { method: authentication, keys: [assertionKey.publicJwk] },
    senderConstraint: binding, resource, requireJarm: jarm, requestObjectKeys: jar ? [jarKey.publicJwk] : undefined,
  };
  const options: Fapi2Options = {
    issuer, mtlsBaseUrl: mtls, clients: [client, {
      ...client, clientId: 'other', authentication: { method: 'tls_client_auth', subjectDn: otherCert.subjectDn },
      grantTypes: ['client_credentials'], introspectionAudience: resource,
    }],
    signingKey: opKey, store: createFapi2MemoryStore(),
    authorize: authorize ?? (async () => ({ user: { sub: 'user', name: 'Pat', email: 'pat@example.org' }, authTime: seconds() })),
  };
  const op = await createFapi2Provider(options);
  async function assertion(changes: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
    return {
      client_assertion_type: CLIENT_ASSERTION_TYPE_JWT_BEARER,
      client_assertion: await assertionKey.jwt({
        iss: 'rp', sub: 'rp', aud: issuer, exp: seconds() + 120, iat: seconds(), jti: generateRandomString(16), ...changes,
      }, header),
    };
  }
  async function auth() {
    return authentication === 'private_key_jwt' ? await assertion() : { client_id: 'rp' };
  }
  const fields = {
    client_id: 'rp', redirect_uri: callback, response_type: 'code', scope: 'accounts openid profile',
    state: 'transaction', nonce, code_challenge: await hash(verifier), code_challenge_method: 'S256',
    ...(jarm ? { response_mode: 'jwt' } : {}),
  };
  async function signed(changes: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
    return jarKey.jwt({
      ...fields, iss: 'rp', aud: [issuer, 'https://other.example'], nbf: seconds() + 8, exp: seconds() + 120, ...changes,
    }, { typ: 'oauth-authz-req+jwt', ...header });
  }
  async function par(changes: Record<string, string> = {}, headers: Record<string, string> = {}) {
    const body = jar ? { request: await signed(changes) } : { ...fields, ...changes };
    return post(op, '/par', { ...body, ...await auth() }, authentication === 'tls_client_auth' ? cert : undefined, headers);
  }
  async function front(changes: Record<string, string> = {}) {
    const response = await par(changes);
    const payload = await response.json() as Record<string, string>;
    if (!payload.request_uri) throw new Error(JSON.stringify(payload));
    return issuer + '/authorize?' + new URLSearchParams({ client_id: 'rp', request_uri: payload.request_uri });
  }
  async function code(changes: Record<string, string> = {}) {
    const response = await op.handleRequest(new Request(await front(changes)));
    const query = new URL(response.headers.get('location')!).searchParams;
    return jarm ? (await verified(query.get('response')!, opKey.publicJwk, opKey.algorithm)).claims.code : query.get('code')!;
  }
  async function exchange(extra: Record<string, string>, proofKey = dpop) {
    const url = (binding === 'mtls' || authentication === 'tls_client_auth' ? mtls : issuer) + '/token';
    const header = binding === 'dpop' ? { DPoP: await proofKey.proof(url) } : undefined;
    return post(op, url, { ...await auth(), ...extra }, url.startsWith(mtls) ? cert : undefined, header);
  }
  const tokenFields = { grant_type: 'authorization_code', code_verifier: verifier, redirect_uri: callback };
  const cc = { grant_type: 'client_credentials', scope: 'accounts' };
  return { op, options, client, opKey, dpop, assertionKey, jarKey, fields, signed, assertion, auth, par, front, code,
    tokenFields, cc, exchange, jkt: await fapi2JwkThumbprint(dpop.publicJwk) };
}
