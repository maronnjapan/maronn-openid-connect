import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import { userInfoRequestOf } from './request.js';

describe('userInfoRequestOf', () => {
  it('should return the method, the Authorization and Content-Type headers and the body as they were sent', async () => {
    const request = formPost('/userinfo', { access_token: 'token-1' }, { Authorization: 'Bearer token-2' });

    await expect(userInfoRequestOf(request)).resolves.toEqual({
      method: 'POST',
      authorization: 'Bearer token-2',
      contentType: 'application/x-www-form-urlencoded',
      body: 'access_token=token-1',
    });
  });

  it('should return null for a header the request does not have and an empty body for a GET', async () => {
    await expect(userInfoRequestOf(requestTo('/userinfo'))).resolves.toEqual({
      method: 'GET',
      authorization: null,
      contentType: null,
      body: '',
    });
  });

  it('should return a null body, without throwing, for a body that was already read', async () => {
    const request = formPost('/userinfo', { access_token: 'token-1' });
    await request.text();

    await expect(userInfoRequestOf(request)).resolves.toMatchObject({ body: null });
  });
});
