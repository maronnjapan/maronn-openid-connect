import { describe, expect, it } from 'vitest';
import { requestTo } from '../../test-support/context';
import { clientCors, corsPreflight, readBearerToken, respondToClient, toResponse, withCors, type CorsPolicy } from './http';

describe('readBearerToken', () => {
  // RFC 6750 §2.1
  it('should read the token of the Bearer scheme', () => {
    expect(readBearerToken('Bearer token-1')).toBe('token-1');
  });

  // RFC 7235 §2.1: the authentication scheme is case-insensitive; the token is kept verbatim.
  it('should match the scheme case-insensitively and keep the token as it is', () => {
    expect(readBearerToken('bEaReR Token-ABC')).toBe('Token-ABC');
  });

  // RFC 6750 §2.1: credentials = "Bearer" 1*SP b64token — one or more spaces follow the scheme.
  it('should read the token after several spaces following the scheme', () => {
    expect(readBearerToken('Bearer   token-1')).toBe('token-1');
  });

  it('should read no token from another scheme, a scheme without a token, or an empty header', () => {
    expect(['Basic dXNlcjpwYXNz', 'Bearer', 'Bearertoken-1', ''].map(readBearerToken)).toEqual(['', '', '', '']);
  });
});

describe('toResponse', () => {
  it('should answer a JSON body with the status and the headers of the response', async () => {
    const response = toResponse({ status: 400, body: { error: 'invalid_request' }, headers: { 'Cache-Control': 'no-store' } });

    expect(response.status).toBe(400);
    expect(response.headers.get('Content-Type')).toMatch(/^application\/json/);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'invalid_request' });
  });

  // OIDC Core 1.0 §5.3.2: a signed UserInfo response is the JWT itself.
  it('should answer a text body as it is, with the Content-Type of the response', async () => {
    const response = toResponse({ status: 200, text: 'header.payload.signature', headers: { 'Content-Type': 'application/jwt' } });

    expect(response.headers.get('Content-Type')).toBe('application/jwt');
    expect(await response.text()).toBe('header.payload.signature');
  });

  it('should answer without a body when the response has none', async () => {
    const response = toResponse({ status: 302, headers: { Location: 'https://rp.example.com/cb' } });

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://rp.example.com/cb');
    expect(await response.text()).toBe('');
  });

  // RFC 9449 §8: a step puts the DPoP-Nonce on whatever response the request gets.
  it('should put the response headers of the Route Handler over those of the response, whatever their case', () => {
    const response = toResponse(
      { status: 400, body: { error: 'use_dpop_nonce' }, headers: { 'dpop-nonce': 'from-the-response' } },
      { 'DPoP-Nonce': 'from-the-handler' },
    );

    expect(response.headers.get('DPoP-Nonce')).toBe('from-the-handler');
  });

  // withCors() copies the response the Route Handler answers with.
  it('should keep the response headers of the Route Handler when withCors() adds the CORS headers', () => {
    const request = requestTo('/token', { method: 'POST', headers: { Origin: 'https://rp.example.com' } });
    const policy: CorsPolicy = { ...clientCors, origins: ['https://rp.example.com'] };

    const response = withCors(request, policy, toResponse({ status: 200, body: { ok: true } }, { 'DPoP-Nonce': 'nonce-1' }));

    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://rp.example.com');
    expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
  });
});

describe('corsPreflight', () => {
  const policy: CorsPolicy = {
    origins: '*',
    allowMethods: ['GET', 'OPTIONS'],
    allowHeaders: ['Authorization', 'X-Example'],
    exposeHeaders: ['WWW-Authenticate', 'X-Example-Nonce'],
    maxAge: 600,
  };

  // Fetch Standard §3.2.3: the response headers a browser lets the client read.
  it('should name the headers the client may read in Access-Control-Expose-Headers', () => {
    const response = corsPreflight(new Request('https://op.example.com/userinfo', { method: 'OPTIONS' }), policy);

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe('Authorization,X-Example');
    expect(response.headers.get('Access-Control-Expose-Headers')).toBe('WWW-Authenticate,X-Example-Nonce');
  });

  // Only the CORS-safelisted response headers are readable without it, as before the member existed.
  it('should send no Access-Control-Expose-Headers for a policy that exposes no header', () => {
    const request = new Request('https://op.example.com/userinfo', { method: 'OPTIONS' });

    const leftOut = corsPreflight(request, { ...policy, exposeHeaders: undefined });
    const empty = corsPreflight(request, { ...policy, exposeHeaders: [] });

    expect(leftOut.headers.has('Access-Control-Expose-Headers')).toBe(false);
    expect(empty.headers.has('Access-Control-Expose-Headers')).toBe(false);
  });
});

describe('withCors', () => {
  it('should put the Access-Control-Expose-Headers of the policy on the answer', async () => {
    const policy: CorsPolicy = { origins: '*', allowMethods: ['GET'], allowHeaders: ['Authorization'], exposeHeaders: ['WWW-Authenticate'], maxAge: 600 };
    const answer = new Response('{}', { status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="UserInfo"' } });

    const response = withCors(new Request('https://op.example.com/userinfo'), policy, answer);

    expect(response.status).toBe(401);
    expect(response.headers.get('WWW-Authenticate')).toBe('Bearer realm="UserInfo"');
    expect(response.headers.get('Access-Control-Expose-Headers')).toBe('WWW-Authenticate');
    expect(await response.text()).toBe('{}');
  });

  it('should keep the headers of the answer and add only the CORS headers', () => {
    const policy: CorsPolicy = { origins: '*', allowMethods: ['POST'], allowHeaders: ['Content-Type'], maxAge: 600 };
    const answer = new Response('{}', { status: 200, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' } });

    const response = withCors(new Request('https://op.example.com/token', { method: 'POST' }), policy, answer);

    expect([...response.headers.keys()].filter((name) => !name.startsWith('access-control-') && name !== 'vary')).toEqual(['cache-control', 'content-type']);
  });
});

describe('clientCors', () => {
  // The dpop extension lets a browser send its DPoP proof (RFC 9449 §4.1), read the
  // challenges of a failure (RFC 9449 §7.1) and the nonce the server provides
  // (RFC 9449 §8), through the cors hook of features/feature.ts.
  it('should add the headers of the enabled features to the endpoints clients call directly', () => {
    const response = withCors(new Request('https://op.example.com/token', { method: 'POST' }), clientCors, new Response(null, { status: 401 }));

    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST,GET,OPTIONS');
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe('Authorization,Content-Type,DPoP');
    expect(response.headers.get('Access-Control-Expose-Headers')).toBe('WWW-Authenticate,DPoP-Nonce');
  });
});

describe('respondToClient', () => {
  const CLEARED_TRANSACTION_COOKIE = '__Host-oidc_txn=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';

  it('should redirect the browser to the location with the cookies attached', () => {
    const response = respondToClient(
      { method: 'redirect', location: 'https://rp.example.com/callback?code=code-1' },
      [CLEARED_TRANSACTION_COOKIE],
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://rp.example.com/callback?code=code-1');
    expect(response.headers.getSetCookie()).toEqual([CLEARED_TRANSACTION_COOKIE]);
  });

  // OAuth 2.0 Form Post Response Mode §2 / Appendix A: a POST form to the
  // redirect URI with one hidden field per parameter, which the User Agent
  // must not store.
  it('should answer a form_post response with the form page the browser posts', async () => {
    const response = respondToClient(
      {
        method: 'form_post',
        action: 'https://rp.example.com/callback?tenant=a',
        fields: { code: 'code-1', state: 'state-1', iss: 'https://op.example.com' },
      },
      [CLEARED_TRANSACTION_COOKIE],
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=UTF-8');
    expect(response.headers.get('Cache-Control')).toBe('no-cache, no-store');
    expect(response.headers.get('Pragma')).toBe('no-cache');
    expect(response.headers.getSetCookie()).toEqual([CLEARED_TRANSACTION_COOKIE]);
    expect(await response.text()).toBe(`<!DOCTYPE html>
<html>
<head><title>Submit This Form</title></head>
<body>
  <form method="post" action="https://rp.example.com/callback?tenant=a">
    <input type="hidden" name="code" value="code-1"/>
    <input type="hidden" name="state" value="state-1"/>
    <input type="hidden" name="iss" value="https://op.example.com"/>
    <noscript><button type="submit">Continue</button></noscript>
  </form>
  <script>document.forms[0].submit();</script>
</body>
</html>`);
  });

  // state is chosen by the client and error_description may echo request input.
  it('should escape the action and the field values of the form', async () => {
    const response = respondToClient({
      method: 'form_post',
      action: 'https://rp.example.com/callback?a="b"',
      fields: { state: '"><script>alert(1)</script>' },
    });

    const html = await response.text();
    expect(html).toContain('action="https://rp.example.com/callback?a=&quot;b&quot;"');
    expect(html).toContain('<input type="hidden" name="state" value="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"/>');
    expect(html.split('<script>')).toHaveLength(2);
  });
});
