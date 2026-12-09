import { describe, expect, it } from 'vitest';
import {
  clientCors,
  corsPreflight,
  errorPagePath,
  redirectToErrorPage,
  signingKeysUnavailable,
  toResponse,
  withCors,
  type CorsPolicy,
} from './http';

describe('toResponse', () => {
  it('should answer a body as JSON with the status and the headers of the description', async () => {
    const response = toResponse({ status: 400, body: { error: 'invalid_request' }, headers: { 'Cache-Control': 'no-store' } });

    expect(response.status).toBe(400);
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'invalid_request' });
  });

  // A signed UserInfo response or a JWT introspection response: the text as it is, with its own Content-Type.
  it('should answer a text as it is, without making it JSON', async () => {
    const response = toResponse({ status: 200, text: 'header.payload.signature', headers: { 'Content-Type': 'application/jwt' } });

    expect(response.headers.get('Content-Type')).toBe('application/jwt');
    expect(await response.text()).toBe('header.payload.signature');
  });

  // RFC 7009 §2.2: a revocation answers 200 with an empty body.
  it('should answer no body for a description without body and text', async () => {
    const response = toResponse({ status: 200 });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });

  // A step sets a header for whatever answer the request gets (DPoP-Nonce, RFC 9449 §8).
  it('should put the headers the steps wrote on the answer, the header of the description winning for the same name', () => {
    const response = toResponse(
      { status: 401, body: { error: 'invalid_token' }, headers: { 'X-Example': 'of-the-description' } },
      { 'DPoP-Nonce': 'nonce-1', 'X-Example': 'of-a-step' },
    );

    expect(response.headers.get('DPoP-Nonce')).toBe('nonce-1');
    expect(response.headers.get('X-Example')).toBe('of-the-description');
  });
});

describe('signingKeysUnavailable', () => {
  it('should answer 503 with server_error', async () => {
    const response = signingKeysUnavailable();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
  });
});

describe('errorPagePath', () => {
  it('should build the path of the error page with the error, and the description when there is one', () => {
    expect([errorPagePath('invalid_request'), errorPagePath('invalid_request', 'Unknown client')]).toEqual([
      '/oidc-error?error=invalid_request',
      '/oidc-error?error=invalid_request&error_description=Unknown+client',
    ]);
  });
});

describe('redirectToErrorPage', () => {
  // OIDC Discovery 1.0 §3: the URL is built on the issuer, never on the URL of the request.
  it('should redirect with 303 to the error page on the issuer, with the cookies it is given', () => {
    const response = redirectToErrorPage('https://op.example.com', 'access_denied', 'No session', ['a=1; Path=/', 'b=2; Path=/']);

    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('https://op.example.com/oidc-error?error=access_denied&error_description=No+session');
    expect(response.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/']);
  });

  it('should set no cookie when it is given none', () => {
    const response = redirectToErrorPage('https://op.example.com', 'invalid_request');

    expect(response.headers.getSetCookie()).toEqual([]);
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

  it('should add only the CORS headers to the answer', () => {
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
