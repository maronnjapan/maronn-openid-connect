import { describe, expect, it } from 'vitest';
import { requestTo } from '../../../../../test-support/context.js';
import { backchannelAuthenticationRequestOf } from './request.js';

describe('backchannelAuthenticationRequestOf', () => {
  it('should return the Content-Type and Authorization header values and the body as text', async () => {
    const request = requestTo('/backchannel_authentication', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0',
      },
      body: 'scope=openid&login_hint=alice',
    });

    expect(await backchannelAuthenticationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded;charset=UTF-8',
      authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0',
      body: 'scope=openid&login_hint=alice',
    });
  });

  it('should return null for a header the request does not carry and an empty body for a request without one', async () => {
    const request = requestTo('/backchannel_authentication', { method: 'POST' });

    expect(await backchannelAuthenticationRequestOf(request)).toEqual({ contentType: null, authorization: null, body: '' });
  });

  // The mapper does not check the values: a body of another media type comes back as it was sent.
  it('should return the body unparsed, whatever its media type', async () => {
    const request = requestTo('/backchannel_authentication', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"login_hint":"alice"}',
    });

    expect(await backchannelAuthenticationRequestOf(request)).toEqual({
      contentType: 'application/json',
      authorization: null,
      body: '{"login_hint":"alice"}',
    });
  });

  it('should return a null body when the body cannot be read', async () => {
    const request = requestTo('/backchannel_authentication', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'scope=openid&login_hint=alice',
    });
    // A body that was already consumed cannot be read a second time.
    await request.text();

    expect(await backchannelAuthenticationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: null,
      body: null,
    });
  });
});
