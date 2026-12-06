import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../test-support/context.js';
import { revocationRequestOf } from './request.js';

describe('revocationRequestOf', () => {
  it('should return the Content-Type and Authorization headers and the body as they were sent', async () => {
    const request = formPost('/revoke', { token: 'token-1' }, { Authorization: 'Basic Y2xpZW50OnNlY3JldA==' });

    await expect(revocationRequestOf(request)).resolves.toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic Y2xpZW50OnNlY3JldA==',
      body: 'token=token-1',
    });
  });

  it('should return null for a header the request does not have', async () => {
    const request = requestTo('/revoke', { method: 'POST', body: 'token=token-1' });
    request.headers.delete('Content-Type');

    const input = await revocationRequestOf(request);

    expect(input.contentType).toBeNull();
    expect(input.authorization).toBeNull();
  });

  it('should return a null body, without throwing, for a body that was already read', async () => {
    const request = formPost('/revoke', { token: 'token-1' });
    await request.text();

    await expect(revocationRequestOf(request)).resolves.toMatchObject({ body: null });
  });
});
