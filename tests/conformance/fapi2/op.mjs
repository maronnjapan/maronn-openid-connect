// Only for the local suite. The issuer, test users and in-memory stores live in this process.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID, X509Certificate } from 'node:crypto';
import { Hono } from 'hono';
import { createProviderConfig } from './config/provider/config.js';
import { createDatabase, createProviderStores, registerClient } from './config/provider/db/index.js';
import { registerDevelopmentUsers } from './config/provider/development.js';
import { certificatePolicy } from './config/provider/features/mtls/certificate.js';
import { mtlsRequestOf } from './config/provider/features/mtls/request.js';
import { verifyCertificateBoundUserInfoAccess } from './config/provider/features/mtls/steps/verify-certificate-bound-access-token.js';
import { verifyDpopRequestProof } from './config/provider/features/dpop/proof.js';
import { verifyDpopUserInfoAccess } from './config/provider/features/dpop/steps/verify-dpop-access-token.js';
import { applyOidc } from './config/provider/hono.js';
import { MTLS_ALIAS_ENDPOINT_PATHS } from './config/provider/mtls-endpoint-aliases.js';

const { issuer, clients } = JSON.parse(readFileSync('config/op.json', 'utf8'));
const db = createDatabase();
await registerDevelopmentUsers(db);
for (const client of clients) await registerClient(db, client);
const stores = createProviderStores(db);
const keys = [];
for (const [alg, params] of [
  ['ES256', { name: 'ECDSA', namedCurve: 'P-256' }],
  ['RS256', { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }],
]) {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(params, false, ['sign', 'verify']);
  const publicJwk = { ...await crypto.subtle.exportKey('jwk', publicKey), alg, use: 'sig', kid: alg };
  keys.push({ privateKey, publicJwk, keyId: alg });
}
const aliases = Object.entries(MTLS_ALIAS_ENDPOINT_PATHS)
  .filter(([, path]) => ['/par', '/token', '/userinfo', '/revoke', '/introspect'].includes(path));
const config = createProviderConfig({
  issuer, mtlsEndpointAliases: Object.fromEntries(aliases.map(([key, path]) => [key, issuer + '/mtls' + path])),
});
certificatePolicy.trustVerifiedClientCert = true;
const op = new Hono();
applyOidc(op, { config, signingKeyProvider: { getSigningKeys: () => keys } });

async function accounts(request) {
  const invalid = () => new Response(null, { status: 401, headers: { 'www-authenticate': 'Bearer error="invalid_token"' } });
  const match = /^(Bearer|DPoP) ([^ ,]+)$/i.exec(request.headers.get('authorization') ?? '');
  if (!match) return invalid();
  const [, scheme, token] = match;
  const info = await stores.accessTokenStore.get(token);
  if (!info?.cnf || info.issuer !== issuer || info.expiresAt <= Date.now() / 1000 || !info.scope.includes('accounts')) return invalid();
  try {
    const jkt = scheme.toLowerCase() === 'dpop'
      ? await verifyDpopRequestProof({ config, clientAssertionJtiStore: stores.clientAssertionJtiStore },
        request.headers.get('dpop') ?? '', { method: 'GET', path: '/accounts', accessToken: token })
      : undefined;
    verifyDpopUserInfoAccess(info, jkt);
    await verifyCertificateBoundUserInfoAccess(info, mtlsRequestOf(request));
  } catch {
    return invalid();
  }
  return Response.json({ accounts: [] }, {
    headers: { 'x-fapi-interaction-id': request.headers.get('x-fapi-interaction-id') || randomUUID(), 'cache-control': 'no-store' },
  });
}

async function handle(incoming) {
  const headers = new Headers();
  for (let i = 0; i < incoming.rawHeaders.length; i += 2) headers.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
  // Only nginx can reach the backend. Replace any caller-supplied Client-Cert.
  headers.delete('client-cert');
  if (headers.get('x-verified-status') === 'SUCCESS') {
    const leaf = new X509Certificate(decodeURIComponent(headers.get('x-verified-leaf')));
    headers.set('client-cert', ':' + leaf.raw.toString('base64') + ':');
  }
  headers.delete('x-verified-status');
  headers.delete('x-verified-leaf');
  const data = [];
  for await (const chunk of incoming) data.push(chunk);
  const method = incoming.method;
  const body = method === 'POST' ? Buffer.concat(data) : undefined;
  const url = new URL(issuer + incoming.url);
  if (aliases.some(([, path]) => url.pathname === '/mtls' + path)) url.pathname = url.pathname.slice(5);
  const request = new Request(url, { method, headers, body });
  if (url.pathname === '/accounts' && method === 'GET') return accounts(request);
  return op.fetch(request);
}

createServer(async (incoming, outgoing) => {
  try {
    const response = await handle(incoming);
    const headers = Object.fromEntries(response.headers);
    if (response.headers.has('set-cookie')) headers['set-cookie'] = response.headers.getSetCookie();
    outgoing.writeHead(response.status, headers);
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500).end();
  }
}).listen(3010);
