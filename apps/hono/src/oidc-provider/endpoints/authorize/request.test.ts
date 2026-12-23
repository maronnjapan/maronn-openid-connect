import { describe, expect, it } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import type { ProviderEdge } from '../../edge.js';
import type { ProviderRequest } from '../../http.js';
import { rawAuthorizationRequestOf, sessionRequestInputOf } from './request.js';

/** The edge of an app that added nothing to SessionRequestInput. */
const EDGE: ProviderEdge = { customSessionRequestInputOf: () => ({}) };

// The mappers only take values out of the request: the steps check them.
describe('rawAuthorizationRequestOf', () => {
  it('should return the method and the query string of a GET as sent, without reading a body', async () => {
    const request = providerRequestTo('/authorize?client_id=client-1&scope=openid&scope=profile');

    expect(await rawAuthorizationRequestOf(request)).toEqual({
      method: 'GET',
      contentType: null,
      query: '?client_id=client-1&scope=openid&scope=profile',
      body: null,
    });
  });

  // OIDC Core 1.0 §3.1.2.1: the step finds repeated parameters, so the body stays text.
  it('should return the Content-Type and the body of a POST as text, repeated parameters included', async () => {
    const request = providerRequestTo('/authorize?x=1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
      body: 'client_id=client-1&response_type=code&response_type=token',
    });

    expect(await rawAuthorizationRequestOf(request)).toEqual({
      method: 'POST',
      contentType: 'application/x-www-form-urlencoded; charset=utf-8',
      query: '?x=1',
      body: 'client_id=client-1&response_type=code&response_type=token',
    });
  });

  it('should return the body of a POST of another media type unchanged', async () => {
    const request = providerRequestTo('/authorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"client_id":"client-1"}',
    });

    expect(await rawAuthorizationRequestOf(request)).toMatchObject({
      contentType: 'application/json',
      body: '{"client_id":"client-1"}',
    });
  });

  it('should return an empty query string and an empty body for a POST without either', async () => {
    const request = providerRequestTo('/authorize', { method: 'POST' });

    expect(await rawAuthorizationRequestOf(request)).toEqual({ method: 'POST', contentType: null, query: '', body: '' });
  });

  it('should return null for a body that was already read', async () => {
    const request = providerFormPost('/authorize', { client_id: 'client-1' });
    await request.readBody();

    expect((await rawAuthorizationRequestOf(request)).body).toBeNull();
  });
});

describe('sessionRequestInputOf', () => {
  it('should return the Cookie header of the request', () => {
    const request = providerRequestTo('/authorize', { headers: { Cookie: 'session_id=sid-1; other=1' } });

    expect(sessionRequestInputOf(request, EDGE)).toEqual({ cookie: 'session_id=sid-1; other=1' });
  });

  it('should return null for a request without a Cookie header', () => {
    expect(sessionRequestInputOf(providerRequestTo('/authorize'), EDGE)).toEqual({ cookie: null });
  });

  // An app that added a member to SessionRequestInput takes it out of the request with customSessionRequestInputOf.
  it('should add the values the edge takes out of the request', () => {
    const request = providerRequestTo('/authorize', { headers: { Cookie: 'session_id=sid-1', 'X-Device-Id': 'device-1' } });
    const edge = {
      customSessionRequestInputOf: (received: ProviderRequest) => ({ deviceId: received.headers['x-device-id'] }),
    } as ProviderEdge;

    expect(sessionRequestInputOf(request, edge)).toEqual({ cookie: 'session_id=sid-1', deviceId: 'device-1' });
  });

  it('should keep the Cookie header of the request over a cookie the edge returns', () => {
    const request = providerRequestTo('/authorize', { headers: { Cookie: 'session_id=sid-1' } });
    const edge = { customSessionRequestInputOf: () => ({ cookie: 'session_id=forged' }) } as ProviderEdge;

    expect(sessionRequestInputOf(request, edge)).toEqual({ cookie: 'session_id=sid-1' });
  });
});
