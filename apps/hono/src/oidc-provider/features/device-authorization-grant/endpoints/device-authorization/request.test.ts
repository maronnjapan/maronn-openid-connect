import { describe, expect, it } from 'vitest';
import { requestTo } from '../../../../../test-support/context.js';
import { deviceAuthorizationRequestOf } from './request.js';

describe('deviceAuthorizationRequestOf', () => {
  it('should return the Content-Type and Authorization header values and the body as text', async () => {
    const request = requestTo('/device_authorization', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=',
      },
      body: 'client_id=device-client&scope=openid+profile',
    });

    expect(await deviceAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded; charset=UTF-8',
      authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=',
      body: 'client_id=device-client&scope=openid+profile',
    });
  });

  it('should return null for a header the request does not carry and an empty body for a request without one', async () => {
    const request = requestTo('/device_authorization', { method: 'POST' });

    expect(await deviceAuthorizationRequestOf(request)).toEqual({ contentType: null, authorization: null, body: '' });
  });

  // The mapper does not check the values: a body of another media type comes back as it was sent.
  it('should return the body unparsed, whatever its media type', async () => {
    const request = requestTo('/device_authorization', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"client_id":"device-client"}',
    });

    expect(await deviceAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/json',
      authorization: null,
      body: '{"client_id":"device-client"}',
    });
  });

  it('should return a null body when the body cannot be read', async () => {
    const request = requestTo('/device_authorization', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'client_id=device-client',
    });
    // A body that was already consumed cannot be read a second time.
    await request.text();

    expect(await deviceAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: null,
      body: null,
    });
  });
});
