// Local suite only. A fixed test identity with interactive consent. No production login.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import {
  createFapi2MemoryStore, createFapi2Provider, verifiedCertificateFromPem,
} from '@maronn-openid-connect/experimental/fapi2';

const { issuer, clients } = JSON.parse(readFileSync('config/op.json', 'utf8'));
const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'],
);
const store = createFapi2MemoryStore();
const op = await createFapi2Provider({
  issuer, clients, store, supportedClaims: ['name', 'email'], mtlsBaseUrl: issuer + '/mtls',
  signingKey: { privateKey, publicJwk: await crypto.subtle.exportKey('jwk', publicKey), keyId: 'op' },
  async authorize(request, authorization) {
    const choice = request.headers.get('local-decision');
    if (choice === 'deny') return { error: 'access_denied' };
    if (choice === 'approve') {
      return { user: { sub: 'suite-user', name: 'Test User', email: 'user@example.org' }, authTime: Math.floor(Date.now() / 1000) };
    }
    if (authorization.prompt?.includes('none')) return { error: 'consent_required' };
    const csrf = randomUUID();
    await store.add('consent:' + csrf, request.url, Math.floor(Date.now() / 1000) + 90);
    // client IDs and scopes come exclusively from config.mjs.
    return new Response(`<!doctype html><title>Consent</title>
      <p>Test User / ${authorization.clientId} / ${authorization.scope.join(' ')}</p>
      <form method="post" action="/decision"><input type="hidden" name="csrf" value="${csrf}">
      <button name="action" value="approve">Approve</button>
      <button name="action" value="deny">Deny</button></form>`, {
      headers: {
        'content-type': 'text/html; charset=UTF-8', 'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'; frame-ancestors 'none'; form-action 'self'",
        'set-cookie': '__Host-consent=' + csrf + '; Path=/; Secure; HttpOnly; SameSite=Strict',
      },
    });
  },
});

async function handle(incoming) {
  const headers = new Headers();
  for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
    headers.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
  }
  headers.delete('local-decision');
  // The backend is reachable only from the dedicated nginx network.
  const certificate = headers.get('x-verified-status') === 'SUCCESS'
    ? verifiedCertificateFromPem(decodeURIComponent(headers.get('x-verified-leaf')), headers.get('x-verified-dn'))
    : undefined;
  const method = incoming.method;
  const data = [];
  for await (const chunk of incoming) data.push(chunk);
  const body = method === 'POST' ? Buffer.concat(data) : undefined;
  const request = new Request(issuer + incoming.url, { method, headers, body });
  const { pathname } = new URL(request.url);
  if (pathname === '/decision' && method === 'POST') {
    const form = new URLSearchParams(await request.text());
    const csrf = form.get('csrf');
    if (!csrf || !headers.get('cookie')?.split(/; */).includes('__Host-consent=' + csrf)) return new Response(null, { status: 403 });
    const uri = await store.take('consent:' + csrf);
    if (!uri) return new Response(null, { status: 400 });
    return op.handleRequest(new Request(uri, { headers: { 'local-decision': form.get('action') === 'approve' ? 'approve' : 'deny' } }));
  }
  if (pathname === '/accounts' && method === 'GET') {
    const access = await op.verifyAccessToken(request, issuer + '/accounts', ['accounts'], certificate);
    if (access instanceof Response) return access;
    return Response.json({ accounts: [] }, {
      headers: { 'x-fapi-interaction-id': headers.get('x-fapi-interaction-id') || randomUUID(), 'cache-control': 'no-store' },
    });
  }
  return op.handleRequest(request, certificate);
}

createServer(async (incoming, outgoing) => {
  try {
    const response = await handle(incoming);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500).end();
  }
}).listen(3010);
