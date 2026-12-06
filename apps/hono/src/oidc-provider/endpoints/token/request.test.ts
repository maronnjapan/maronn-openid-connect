import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import { tokenRequestOf } from './request.js';

describe('tokenRequestOf', () => {
  it('should return the Content-Type and Authorization headers and the body as they were sent', async () => {
    const request = formPost('/token', { grant_type: 'authorization_code', code: 'code-1' }, { Authorization: 'Basic Y2xpZW50OnNlY3JldA==' });

    await expect(tokenRequestOf(request)).resolves.toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic Y2xpZW50OnNlY3JldA==',
      body: 'grant_type=authorization_code&code=code-1',
    });
  });

  it('should return null for a header the request does not have', async () => {
    const request = requestTo('/token', { method: 'POST', body: 'grant_type=authorization_code' });
    request.headers.delete('Content-Type');

    const input = await tokenRequestOf(request);

    expect(input.contentType).toBeNull();
    expect(input.authorization).toBeNull();
  });

  it('should return a null body, without throwing, for a body that was already read', async () => {
    const request = formPost('/token', { grant_type: 'authorization_code' });
    await request.text();

    await expect(tokenRequestOf(request)).resolves.toMatchObject({ body: null });
  });
});
