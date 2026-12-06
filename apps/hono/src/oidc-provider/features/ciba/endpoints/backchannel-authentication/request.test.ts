import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../test-support/context.js';
import { backchannelAuthenticationRequestOf } from './request.js';

describe('backchannelAuthenticationRequestOf', () => {
  it('should return the Content-Type and Authorization headers and the body as they were sent', async () => {
    const request = formPost('/backchannel_authentication', { scope: 'openid', login_hint: 'alice' }, { Authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0' });

    await expect(backchannelAuthenticationRequestOf(request)).resolves.toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0',
      body: 'scope=openid&login_hint=alice',
    });
  });

  it('should return null for a header the request does not have', async () => {
    const request = requestTo('/backchannel_authentication', { method: 'POST', body: 'scope=openid' });
    request.headers.delete('Content-Type');

    const input = await backchannelAuthenticationRequestOf(request);

    expect([input.contentType, input.authorization]).toEqual([null, null]);
  });

  it('should return a null body, without throwing, for a body that was already read', async () => {
    const request = formPost('/backchannel_authentication', { scope: 'openid' });
    await request.text();

    await expect(backchannelAuthenticationRequestOf(request)).resolves.toMatchObject({ body: null });
  });
});
