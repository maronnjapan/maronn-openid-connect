/**
 * The recipes of the DPoP cases (RFC 9449) on the live OP: a client that
 * signs DPoP proofs with a key it made for itself, at the token endpoint
 * (the code, the refresh token, client_credentials), at UserInfo with the
 * token bound to the key, at PAR and the authorization endpoint (the key to
 * bind the code to), and at registration (dpop_bound_access_tokens).
 *
 * The key of a case is a fresh ES256 key pair, as a client makes one (a
 * DPoP key is not registered: RFC 9449 §1), and each proof is signed for
 * the request it is sent with, at the OP's clock. Only the proofs a case is
 * about are made otherwise: for another endpoint, ten minutes old, or signed
 * with another key than the one the code or the token is bound to.
 */
import type { LiveRequest } from '../api.js';
import { base64Url, type StepResponse } from '../grant.js';
import type { ScenarioContext, ScenarioRecipe } from '../scenario-runtime.js';
import { authorizationQuery, clientForm, codeGrant, codeRequest, get, grantOf, jsonField, randomValue, register, requireStatus, signJwt, withGrant } from './steps.js';

/** The public client of the code flow that sends DPoP proofs when it chooses to. */
const PUBLIC_CLIENT = 'public-client';
/** The public client registered with dpop_bound_access_tokens (seed.ts). */
const DPOP_CLIENT = 'dpop-client';
/** The client of the pushed authorization requests (client_secret_basic). */
const PAR_CLIENT = 'client-1';

/** A DPoP key of a client: the public JWK a proof carries, its JWK Thumbprint (RFC 7638), and the private JWK that signs. */
interface DpopKey {
  publicJwk: Readonly<Record<string, string>>;
  privateJwk: Readonly<Record<string, string>>;
  jkt: string;
}

/** The SHA-256 of a text, as unpadded base64url. */
async function sha256(text: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

/** A fresh ES256 key pair of a client (RFC 9449 §4.1). */
async function dpopKey(): Promise<DpopKey> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { kty = '', crv = '', x = '', y = '', d = '' } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  // The required members of an EC key in lexicographic order (RFC 7638 §3.2).
  return { publicJwk: { kty, crv, x, y }, privateJwk: { kty, crv, x, y, d }, jkt: await sha256(JSON.stringify({ crv, kty, x, y })) };
}

/**
 * The DPoP header of a request (RFC 9449 §4.2): a proof signed with the key
 * for the method and the URI of the endpoint at the path, issued at the
 * OP's clock (or `age` seconds before it), with the hash of the access token
 * it is sent with (`ath`, RFC 9449 §7.1).
 */
async function dpopHeader(context: ScenarioContext, key: DpopKey, method: string, path: string, { accessToken, age = 0 }: { accessToken?: string; age?: number } = {}): Promise<[string, string]> {
  const claims = { jti: randomValue(), htm: method, htu: `${context.issuer}${path}`, iat: context.now() - age, ...(accessToken === undefined ? {} : { ath: await sha256(accessToken) }) };
  return ['dpop', await signJwt({ typ: 'dpop+jwt', alg: 'ES256', jwk: key.publicJwk }, claims, key.privateJwk)];
}

/** The tokens the code of the case's grant was exchanged for with a proof of the key, sent as a step of the case. */
async function dpopTokens(context: ScenarioContext, key: DpopKey): Promise<StepResponse> {
  const exchange = codeRequest(context, grantOf(context), {}, [await dpopHeader(context, key, 'POST', '/token')]);
  return requireStatus(await context.send(exchange), 200, 'DPoP proof を添えたコードの交換');
}

/** Which key signs the proof of a request that presents a code or a token bound to a key: that key, or another one. */
type Signer = 'bound-key' | 'other-key';

/** The key of a proof, by its signer. */
async function signerKey(bound: DpopKey, signer: Signer): Promise<DpopKey> {
  return signer === 'bound-key' ? bound : dpopKey();
}

/** The refresh request of the public client (RFC 6749 §6) for the refresh token its code was exchanged for with a proof of a key (bound to it: RFC 9449 §5), with a proof of the signer. */
async function dpopRefresh(context: ScenarioContext, signer: Signer): Promise<LiveRequest> {
  const key = await dpopKey();
  const refreshToken = jsonField(await dpopTokens(context, key), 'refresh_token');
  const proof = await dpopHeader(context, await signerKey(key, signer), 'POST', '/token');
  return clientForm(context, '/token', PUBLIC_CLIENT, { grant_type: 'refresh_token', refresh_token: refreshToken }, 'registered', [proof]);
}

/** The exchange of a code bound to a key by dpop_jkt (RFC 9449 §10), with a proof of the signer: the grant runs as a step of the case. */
async function boundCodeRequest(context: ScenarioContext, signer: Signer): Promise<LiveRequest> {
  const key = await dpopKey();
  const grant = await context.grant(await codeGrant(PUBLIC_CLIENT, false, undefined, { dpop_jkt: key.jkt }));
  return codeRequest(context, grant, {}, [await dpopHeader(context, await signerKey(key, signer), 'POST', '/token')]);
}

/** A client_credentials request of service-1 (RFC 6749 §4.4) with the DPoP header given. */
function serviceRequest(context: ScenarioContext, dpop: [string, string]): LiveRequest {
  return clientForm(context, '/token', 'service-1', { grant_type: 'client_credentials', scope: 'reports.read' }, 'registered', [dpop]);
}

/**
 * A UserInfo request with the access token the code of the case's grant was
 * exchanged for with a proof of a key: presented with the DPoP scheme and a
 * proof of the signer (RFC 9449 §7.1), with the DPoP scheme and no proof, or
 * as a Bearer token (RFC 6750 §2.1).
 */
async function userinfo(context: ScenarioContext, presentation: Signer | 'without-proof' | 'bearer'): Promise<LiveRequest> {
  const key = await dpopKey();
  const accessToken = jsonField(await dpopTokens(context, key), 'access_token');
  if (presentation === 'bearer') return get('/userinfo', [['authorization', `Bearer ${accessToken}`]]);
  const headers: LiveRequest['headers'] = [['authorization', `DPoP ${accessToken}`]];
  if (presentation !== 'without-proof') headers.push(await dpopHeader(context, await signerKey(key, presentation), 'GET', '/userinfo', { accessToken }));
  return get('/userinfo', headers);
}

/** The pushed authorization request of client-1 (RFC 9126 §2.1) with a proof of the key (RFC 9449 §10.1), and the dpop_jkt given. */
async function pushedRequest(context: ScenarioContext, key: DpopKey, dpopJkt?: string): Promise<LiveRequest> {
  const { query: { client_id: _clientId, ...fields } } = await authorizationQuery(PAR_CLIENT, dpopJkt === undefined ? {} : { dpop_jkt: dpopJkt });
  return clientForm(context, '/par', PAR_CLIENT, fields, 'registered', [await dpopHeader(context, key, 'POST', '/par')]);
}

/** The authorization request of the public client with the dpop_jkt given (RFC 9449 §10). */
async function authorization(dpopJkt: string): Promise<LiveRequest> {
  return get(`/authorize?${new URLSearchParams((await authorizationQuery(PUBLIC_CLIENT, { dpop_jkt: dpopJkt })).query)}`);
}

export const dpopRecipes: Record<string, ScenarioRecipe> = {
  'token-dpop-authorization-code': {
    grants: withGrant(PUBLIC_CLIENT, false),
    request: async (context) => codeRequest(context, grantOf(context), {}, [await dpopHeader(context, await dpopKey(), 'POST', '/token')]),
  },
  'token-dpop-refresh': { grants: withGrant(PUBLIC_CLIENT, false), request: (context) => dpopRefresh(context, 'bound-key') },
  'token-dpop-refresh-other-key': { grants: withGrant(PUBLIC_CLIENT, false), request: (context) => dpopRefresh(context, 'other-key') },
  'token-dpop-code-bound': { request: (context) => boundCodeRequest(context, 'bound-key') },
  'token-dpop-code-other-key': { request: (context) => boundCodeRequest(context, 'other-key') },
  'token-dpop-required-by-client': { grants: withGrant(DPOP_CLIENT, false), request: (context) => codeRequest(context, grantOf(context)) },
  'token-dpop-proof-other-endpoint': { request: async (context) => serviceRequest(context, await dpopHeader(context, await dpopKey(), 'POST', '/par')) },
  'token-dpop-proof-replayed': {
    async request(context) {
      const request = serviceRequest(context, await dpopHeader(context, await dpopKey(), 'POST', '/token'));
      requireStatus(await context.send(request), 200, 'DPoP proof を添えた client_credentials');
      return request;
    },
  },
  'token-dpop-proof-expired': { request: async (context) => serviceRequest(context, await dpopHeader(context, await dpopKey(), 'POST', '/token', { age: 600 })) },

  'userinfo-dpop': { grants: withGrant(PUBLIC_CLIENT, false), request: (context) => userinfo(context, 'bound-key') },
  'userinfo-dpop-as-bearer': { grants: withGrant(PUBLIC_CLIENT, false), request: (context) => userinfo(context, 'bearer') },
  'userinfo-dpop-without-proof': { grants: withGrant(PUBLIC_CLIENT, false), request: (context) => userinfo(context, 'without-proof') },
  'userinfo-dpop-other-key': { grants: withGrant(PUBLIC_CLIENT, false), request: (context) => userinfo(context, 'other-key') },

  'par-dpop-bound': { request: async (context) => pushedRequest(context, await dpopKey()) },
  'par-dpop-jkt-mismatch': { request: async (context) => pushedRequest(context, await dpopKey(), (await dpopKey()).jkt) },

  'authorize-dpop-jkt': { request: async () => authorization((await dpopKey()).jkt) },
  // Not the base64url of a SHA-256 hash (43 characters): the value the case is about.
  'authorize-dpop-jkt-invalid': { request: () => authorization('not-a-jwk-thumbprint') },

  'register-dpop-bound-client': { request: () => register({ client_name: 'DPoP-bound client', dpop_bound_access_tokens: true }) },
  'register-dpop-invalid-metadata': { request: () => register({ dpop_bound_access_tokens: 'true' }) },
};
