import { describe, expect, it } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import { pushedAuthorizationRequestOf } from './request.js';

describe('pushedAuthorizationRequestOf', () => {
  it('should return the Content-Type and Authorization headers and the body as text', async () => {
    const request = providerFormPost(
      '/par',
      { client_id: 'client-1', scope: 'openid profile' },
      { Authorization: 'Basic abc' },
    );

    expect(await pushedAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic abc',
      body: 'client_id=client-1&scope=openid+profile',
    });
  });

  it('should return null for a header the request does not have', async () => {
    const request = providerRequestTo('/par', { method: 'POST' });

    expect(await pushedAuthorizationRequestOf(request)).toEqual({
      contentType: null,
      authorization: null,
      body: '',
    });
  });

  // The mapper does not check the values: parsePushedAuthorizationRequest() rejects a body that is not a form.
  it('should return a body that is not a form as it was sent', async () => {
    const request = providerRequestTo('/par', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"client_id":"client-1"}',
    });

    expect(await pushedAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/json',
      authorization: null,
      body: '{"client_id":"client-1"}',
    });
  });

  it('should return a null body when the body cannot be read', async () => {
    const request = providerFormPost('/par', { client_id: 'client-1' });
    await request.readBody();

    expect(await pushedAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: null,
      body: null,
    });
  });
});
