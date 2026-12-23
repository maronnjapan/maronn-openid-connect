import { describe, expect, it } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import { introspectionRequestOf } from './request.js';

describe('introspectionRequestOf', () => {
  it('should return the Content-Type and Authorization headers and the body as text', async () => {
    const request = providerFormPost(
      '/introspect',
      { token: 'token-1', token_type_hint: 'access_token' },
      { Authorization: 'Basic abc' },
    );

    expect(await introspectionRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic abc',
      body: 'token=token-1&token_type_hint=access_token',
    });
  });

  it('should return null for a header the request does not have', async () => {
    const request = providerRequestTo('/introspect', { method: 'POST' });

    expect(await introspectionRequestOf(request)).toEqual({
      contentType: null,
      authorization: null,
      body: '',
    });
  });

  // The mapper does not check the values: parseIntrospectionRequest() rejects a body that is not a form.
  it('should return a body that is not a form as it was sent', async () => {
    const request = providerRequestTo('/introspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"token":"token-1"}',
    });

    expect(await introspectionRequestOf(request)).toEqual({
      contentType: 'application/json',
      authorization: null,
      body: '{"token":"token-1"}',
    });
  });

  it('should return a null body when the body cannot be read', async () => {
    const request = providerFormPost('/introspect', { token: 'token-1' });
    await request.readBody();

    expect(await introspectionRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: null,
      body: null,
    });
  });
});
