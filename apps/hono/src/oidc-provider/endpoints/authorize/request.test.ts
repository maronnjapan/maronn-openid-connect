import { describe, expect, it, vi } from 'vitest';
import { defaultEdge } from '../../../test-support/authorize.js';
import { formPost, requestTo } from '../../../test-support/context.js';
import type { ProviderEdge } from '../../edge.js';
import { authorizationHttpRequestOf, sessionRequestInputOf } from './request.js';

/** The values an app that added tenant to SessionRequestInput (session.ts) takes out of the request. */
interface TenantSessionRequestInput {
  tenant: string | null;
}

/** An edge whose function returns a cookie of its own, as if it tried to replace the Cookie header. */
function cookieReturningEdge(): ProviderEdge {
  const returned: { cookie: string } = { cookie: 'session_id=sid-from-the-edge' };
  return { customSessionRequestInputOf: () => returned };
}

describe('authorizationHttpRequestOf', () => {
  // OIDC Core 1.0 §3.1.2.1 / §13.1: a GET carries the parameters in the query, which the step reads from the URL.
  it('should return the method, the URL with its query and a null Content-Type and body for a GET, and leave the body unread', async () => {
    const request = requestTo('/authorize?response_type=code&client_id=rp-1&redirect_uri=https%3A%2F%2Frp.example.com%2Fcb&scope=openid+profile');

    await expect(authorizationHttpRequestOf(request)).resolves.toEqual({
      method: 'GET',
      url: 'https://op.example.com/authorize?response_type=code&client_id=rp-1&redirect_uri=https%3A%2F%2Frp.example.com%2Fcb&scope=openid+profile',
      contentType: null,
      body: null,
    });
    expect(request.bodyUsed).toBe(false);
  });

  // OIDC Core 1.0 §3.1.2.1 / §13.2: a POST carries the parameters in a form-serialized body.
  it('should return the Content-Type and the body as text for a form POST', async () => {
    const request = formPost('/authorize', { response_type: 'code', client_id: 'rp-1', scope: 'openid profile' });

    await expect(authorizationHttpRequestOf(request)).resolves.toEqual({
      method: 'POST',
      url: 'https://op.example.com/authorize',
      contentType: 'application/x-www-form-urlencoded',
      body: 'response_type=code&client_id=rp-1&scope=openid+profile',
    });
  });

  // parseAuthorizationRequest() decides what a body that could not be read means.
  it('should return a null body, without throwing, for a POST whose body was already read', async () => {
    const request = formPost('/authorize', { response_type: 'code', client_id: 'rp-1' });
    await request.text();

    await expect(authorizationHttpRequestOf(request)).resolves.toEqual({
      method: 'POST',
      url: 'https://op.example.com/authorize',
      contentType: 'application/x-www-form-urlencoded',
      body: null,
    });
  });

  // RFC 9110 §9.1: the router of app.ts lets HEAD through wherever it takes GET, /authorize included.
  it('should return a null body for a HEAD', async () => {
    const request = requestTo('/authorize?response_type=code&client_id=rp-1', { method: 'HEAD' });

    await expect(authorizationHttpRequestOf(request)).resolves.toEqual({
      method: 'HEAD',
      url: 'https://op.example.com/authorize?response_type=code&client_id=rp-1',
      contentType: null,
      body: null,
    });
  });
});

describe('sessionRequestInputOf', () => {
  it('should return the Cookie header as it was sent', () => {
    const request = requestTo('/authorize', { headers: { Cookie: 'theme=dark; session_id=sid-1' } });

    expect(sessionRequestInputOf(request, defaultEdge())).toEqual({ cookie: 'theme=dark; session_id=sid-1' });
  });

  it('should return a null cookie for a request without a Cookie header', () => {
    expect(sessionRequestInputOf(requestTo('/authorize'), defaultEdge())).toEqual({ cookie: null });
  });

  // session.ts: a field an app adds to SessionRequestInput is taken out of the request by the function of the edge.
  it('should add the values the function of the edge takes out of the request it is given', () => {
    const request = requestTo('/authorize', { headers: { Cookie: 'session_id=sid-1', 'X-Tenant': 'acme' } });
    const customSessionRequestInputOf = vi.fn(
      (received: Request): TenantSessionRequestInput => ({ tenant: received.headers.get('X-Tenant') }),
    );

    const input = sessionRequestInputOf(request, { customSessionRequestInputOf });

    expect(input).toEqual({ tenant: 'acme', cookie: 'session_id=sid-1' });
    expect(customSessionRequestInputOf).toHaveBeenCalledTimes(1);
    expect(customSessionRequestInputOf.mock.calls[0][0]).toBe(request);
  });

  // session.ts: the session resolver always gets the Cookie header, whatever the function of the edge returns.
  it('should keep the Cookie header over a cookie the function of the edge returns', () => {
    const request = requestTo('/authorize', { headers: { Cookie: 'session_id=sid-1' } });

    expect(sessionRequestInputOf(request, cookieReturningEdge())).toEqual({ cookie: 'session_id=sid-1' });
  });

  it('should keep a null cookie for a request without a Cookie header when the function of the edge returns one', () => {
    expect(sessionRequestInputOf(requestTo('/authorize'), cookieReturningEdge())).toEqual({ cookie: null });
  });

  // The pipeline calls it after authorizationHttpRequestOf() has read the body of a POST.
  it('should leave the body unread', () => {
    const request = formPost('/authorize', { response_type: 'code' }, { Cookie: 'session_id=sid-1' });

    sessionRequestInputOf(request, defaultEdge());

    expect(request.bodyUsed).toBe(false);
  });
});
