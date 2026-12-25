import { describe, expect, it } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import { rawAuthorizationRequestOf } from './request.js';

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
