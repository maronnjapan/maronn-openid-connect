import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../test-support/context.js';
import { pushedAuthorizationRequestOf } from './request.js';

describe('pushedAuthorizationRequestOf', () => {
  it('should return the Content-Type and Authorization headers and the body as they were sent', async () => {
    const request = formPost('/par', { client_id: 'client-1', scope: 'openid' }, { Authorization: 'Basic abc' });

    await expect(pushedAuthorizationRequestOf(request)).resolves.toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic abc',
      body: 'client_id=client-1&scope=openid',
    });
  });

  it('should return null for a header the request does not have', async () => {
    const request = requestTo('/par', { method: 'POST', body: 'client_id=client-1' });
    request.headers.delete('Content-Type');

    const input = await pushedAuthorizationRequestOf(request);

    expect(input.contentType).toBeNull();
    expect(input.authorization).toBeNull();
  });

  it('should keep a repeated parameter in the body for the step to reject', async () => {
    const request = requestTo('/par', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'scope=openid&scope=profile',
    });

    await expect(pushedAuthorizationRequestOf(request)).resolves.toMatchObject({ body: 'scope=openid&scope=profile' });
  });

  it('should return a null body, without throwing, for a body that was already read', async () => {
    const request = formPost('/par', { client_id: 'client-1' });
    await request.text();

    await expect(pushedAuthorizationRequestOf(request)).resolves.toMatchObject({ body: null });
  });
});
