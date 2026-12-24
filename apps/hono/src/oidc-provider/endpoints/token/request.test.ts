import { describe, expect, it } from 'vitest';
import { providerRequestTo } from '../../../test-support/context.js';
import { tokenRequestOf } from './request.js';

const TOKEN_ENDPOINT = 'https://op.example.com/token';

describe('tokenRequestOf', () => {
  it('should return the Content-Type and Authorization header values and the body as text', async () => {
    const request = providerRequestTo(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Authorization: 'Basic Y2xpZW50LTE6c2VjcmV0',
      },
      body: 'grant_type=authorization_code&code=code-1',
    });

    expect(await tokenRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded; charset=UTF-8',
      authorization: 'Basic Y2xpZW50LTE6c2VjcmV0',
      body: 'grant_type=authorization_code&code=code-1',
    });
  });

  it('should return null for a header the request does not carry, and an empty body for a request without one', async () => {
    const request = providerRequestTo(TOKEN_ENDPOINT, { method: 'POST' });

    expect(await tokenRequestOf(request)).toEqual({ contentType: null, authorization: null, body: '' });
  });

  // The mapper does not check the values: the step rejects a body that is not a form, or repeats a parameter.
  it('should return the body unparsed, whatever its media type', async () => {
    const request = providerRequestTo(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"grant_type":"authorization_code"}',
    });

    expect(await tokenRequestOf(request)).toEqual({
      contentType: 'application/json',
      authorization: null,
      body: '{"grant_type":"authorization_code"}',
    });
  });

  it('should return a null body, and still the header values, when the body cannot be read', async () => {
    const brokenBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error('the connection was reset'));
      },
    });
    const request = providerRequestTo(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic Y2xpZW50LTE6c2VjcmV0' },
      body: brokenBody,
      duplex: 'half',
    } as RequestInit);

    expect(await tokenRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic Y2xpZW50LTE6c2VjcmV0',
      body: null,
    });
  });
});
