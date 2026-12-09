import { describe, expect, it } from 'vitest';
import { userInfoRequestOf } from './request.js';

const USERINFO_ENDPOINT = 'https://op.example.com/userinfo';

describe('userInfoRequestOf', () => {
  it('should return the method, the Authorization and Content-Type header values and the body as text', async () => {
    const request = new Request(USERINFO_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-1',
        'Content-Type': 'Application/X-WWW-Form-Urlencoded; charset=UTF-8',
      },
      body: 'access_token=token-2',
    });

    expect(await userInfoRequestOf(request)).toEqual({
      method: 'POST',
      authorization: 'Bearer token-1',
      contentType: 'Application/X-WWW-Form-Urlencoded; charset=UTF-8',
      body: 'access_token=token-2',
    });
  });

  it('should return null for a header the request does not carry, and an empty body for a GET', async () => {
    const request = new Request(USERINFO_ENDPOINT);

    expect(await userInfoRequestOf(request)).toEqual({ method: 'GET', authorization: null, contentType: null, body: '' });
  });

  // The mapper does not check the values: the steps decide which scheme and which body carry a token.
  it('should return the Authorization value of another scheme and a body of another media type as they were sent', async () => {
    const request = new Request(USERINFO_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: 'DPoP token-1', 'Content-Type': 'application/json' },
      body: '{"access_token":"token-1"}',
    });

    expect(await userInfoRequestOf(request)).toEqual({
      method: 'POST',
      authorization: 'DPoP token-1',
      contentType: 'application/json',
      body: '{"access_token":"token-1"}',
    });
  });

  it('should return a null body, and still the method and the header values, when the body cannot be read', async () => {
    const brokenBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error('the connection was reset'));
      },
    });
    const request = new Request(USERINFO_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: brokenBody,
      duplex: 'half',
    } as RequestInit);

    expect(await userInfoRequestOf(request)).toEqual({
      method: 'POST',
      authorization: null,
      contentType: 'application/x-www-form-urlencoded',
      body: null,
    });
  });
});
