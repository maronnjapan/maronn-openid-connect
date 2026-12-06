import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../test-support/context.js';
import { deviceAuthorizationRequestOf } from './request.js';

describe('deviceAuthorizationRequestOf', () => {
  it('should return the Content-Type and Authorization headers and the body as they were sent', async () => {
    const request = formPost('/device_authorization', { client_id: 'device-client', scope: 'openid' }, { Authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=' });

    await expect(deviceAuthorizationRequestOf(request)).resolves.toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=',
      body: 'client_id=device-client&scope=openid',
    });
  });

  it('should return null for a header the request does not have', async () => {
    const request = requestTo('/device_authorization', { method: 'POST', body: 'client_id=device-client' });
    request.headers.delete('Content-Type');

    const input = await deviceAuthorizationRequestOf(request);

    expect([input.contentType, input.authorization]).toEqual([null, null]);
  });

  it('should return a null body, without throwing, for a body that was already read', async () => {
    const request = formPost('/device_authorization', { client_id: 'device-client' });
    await request.text();

    await expect(deviceAuthorizationRequestOf(request)).resolves.toMatchObject({ body: null });
  });
});
