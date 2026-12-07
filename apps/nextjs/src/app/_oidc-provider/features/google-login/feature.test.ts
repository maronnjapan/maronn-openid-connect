import { getDefaultGoogleIdTokenVerifier } from '@maronn-openid-connect/google-login';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMapKvDatabase } from '../../../../test-support/databases';
import { featureContextInput } from '../../../../test-support/dependencies';
import { createProviderStores } from '../../db/kv/stores';
import { googleLogin, readGoogleLoginConfig } from './feature';
import { googleLoginMethod } from './login-method';

/** The context hook of the feature over the stores of a database of the test. */
async function contextOver(db: ReturnType<typeof createMapKvDatabase>) {
  const stores = createProviderStores(db);
  return googleLogin.context(await featureContextInput({ stores, userStore: stores.userStore }));
}

describe('googleLogin', () => {
  it('should offer the Google login method on the login page', () => {
    expect(googleLogin.loginMethods).toEqual([googleLoginMethod]);
  });

  describe('context', () => {
    // The login page issues the nonces, and the callback uses them up, through the same records.
    it('should keep the Google login nonces among the upstream logins of the stores', async () => {
      const db = createMapKvDatabase();
      const { googleLoginNonceStore } = await contextOver(db);
      // The kv records keep whole seconds.
      const expiresAt = (Math.floor(Date.now() / 1000) + 600) * 1000;

      await googleLoginNonceStore.put('google_login_nonce:nonce-1', { transactionId: 'txn-1', expiresAt }, 600);

      expect(await createProviderStores(db).upstreamLoginStore.find('nonce-1')).toEqual({
        provider: 'google',
        transactionId: 'txn-1',
        expiresAt,
      });
    });

    it('should verify the ID tokens with the process-wide google-auth-library verifier', async () => {
      const { googleIdTokenVerifier } = await contextOver(createMapKvDatabase());

      expect(googleIdTokenVerifier).toBe(getDefaultGoogleIdTokenVerifier());
    });

    // Users are keyed by the Google sub, never by email (just-in-time provisioning).
    it('should resolve a Google account to the user the user store links to its sub', async () => {
      const db = createMapKvDatabase();
      const { googleAccountResolver } = await contextOver(db);
      const account = {
        iss: 'https://accounts.google.com',
        aud: 'google-client-id',
        sub: 'google-sub-1',
        iat: 1_767_225_600,
        exp: 1_767_229_200,
        email: 'alice@gmail.com',
      };

      const subject = await googleAccountResolver.resolveSubject(account);
      const again = await googleAccountResolver.resolveSubject({ ...account, email: 'alice@example.com' });

      expect(again).toBe(subject);
      expect(await createProviderStores(db).userStore.getClaims(subject ?? '')).toMatchObject({ sub: subject });
    });
  });
});

describe('readGoogleLoginConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should return undefined without GOOGLE_CLIENT_ID', () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', undefined);
    vi.stubEnv('GOOGLE_HOSTED_DOMAIN', 'example.com');

    expect(readGoogleLoginConfig()).toBeUndefined();
  });

  it('should return undefined for an empty GOOGLE_CLIENT_ID', () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '');

    expect(readGoogleLoginConfig()).toBeUndefined();
  });

  it('should read the client ID of GOOGLE_CLIENT_ID', () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'google-client-id');
    vi.stubEnv('GOOGLE_HOSTED_DOMAIN', undefined);

    expect(readGoogleLoginConfig()).toEqual({ clientId: 'google-client-id' });
  });

  it('should read the hosted domain of GOOGLE_HOSTED_DOMAIN with the client ID', () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'google-client-id');
    vi.stubEnv('GOOGLE_HOSTED_DOMAIN', 'example.com');

    expect(readGoogleLoginConfig()).toEqual({ clientId: 'google-client-id', hostedDomain: 'example.com' });
  });

  it('should leave out an empty GOOGLE_HOSTED_DOMAIN', () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'google-client-id');
    vi.stubEnv('GOOGLE_HOSTED_DOMAIN', '');

    expect(readGoogleLoginConfig()).toEqual({ clientId: 'google-client-id' });
  });
});
