import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../test-support/context.js';
import { introspectionRequestOf } from './request.js';

describe('introspectionRequestOf', () => {
  it('should return the Content-Type and Authorization headers and the body as they were sent', async () => {
    const request = formPost('/introspect', { token: 'token-1' }, { Authorization: 'Basic cnMtMTpzZWNyZXQ=' });

    await expect(introspectionRequestOf(request)).resolves.toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic cnMtMTpzZWNyZXQ=',
      body: 'token=token-1',
    });
  });

  it('should return null for a header the request does not have', async () => {
    const request = requestTo('/introspect', { method: 'POST', body: 'token=token-1' });
    request.headers.delete('Content-Type');

    const input = await introspectionRequestOf(request);

    expect(input.contentType).toBeNull();
    expect(input.authorization).toBeNull();
  });

  it('should return a null body, without throwing, for a body that was already read', async () => {
    const request = formPost('/introspect', { token: 'token-1' });
    await request.text();

    await expect(introspectionRequestOf(request)).resolves.toMatchObject({ body: null });
  });
});
