import { describe, expect, it } from 'vitest';
import { acrResolver } from './provider';

describe('acrResolver', () => {
  // OIDC Core 1.0 §2: amr names the methods the End-User was authenticated with.
  it('should answer the most preferred requested acr with the amr of the login', async () => {
    const resolved = await acrResolver({
      userId: 'alice',
      clientId: 'rp-1',
      requestedAcrValues: 'urn:acr:mfa urn:acr:pwd',
      amr: ['pwd', 'otp'],
    });

    expect(resolved).toEqual({ acr: 'urn:acr:mfa', amr: ['pwd', 'otp'] });
  });

  // A sessionResolver of the developer may not say how the End-User signed in.
  it('should name no method when the methods of the login are not known', async () => {
    const resolved = await acrResolver({ userId: 'alice', clientId: 'rp-1', requestedAcrValues: 'urn:acr:pwd' });

    expect(resolved).toEqual({ acr: 'urn:acr:pwd', amr: [] });
  });

  it('should resolve no acr when the client requested none', async () => {
    expect(await acrResolver({ userId: 'alice', clientId: 'rp-1' })).toBeUndefined();
  });
});
