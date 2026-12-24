import type { UserClaims } from '../../core/index.js';
import type {
  GoogleIdTokenPayload,
  GoogleLoginNonceRecord,
  GoogleLoginNonceStore,
} from '@maronn-openid-connect/google-login';
import type { FederatedIdentity, UpstreamLoginStorage } from '../../store.js';

export const GOOGLE_PROVIDER = 'google';

const GOOGLE_LOGIN_NONCE_KEY_PREFIX = 'google_login_nonce:';

export function createGoogleLoginNonceStore(upstreamLogins: UpstreamLoginStorage): GoogleLoginNonceStore {
  const nonceOf = (key: string): string =>
    key.startsWith(GOOGLE_LOGIN_NONCE_KEY_PREFIX) ? key.slice(GOOGLE_LOGIN_NONCE_KEY_PREFIX.length) : key;
  return {
    async get(key: string): Promise<GoogleLoginNonceRecord | null> {
      const login = await upstreamLogins.find(nonceOf(key));
      if (!login || login.provider !== GOOGLE_PROVIDER) return null;
      return { transactionId: login.transactionId, expiresAt: login.expiresAt };
    },
    async put(key: string, record: GoogleLoginNonceRecord): Promise<void> {
      await upstreamLogins.save(nonceOf(key), {
        provider: GOOGLE_PROVIDER,
        transactionId: record.transactionId,
        expiresAt: record.expiresAt,
      });
    },
    async delete(key: string): Promise<void> {
      await upstreamLogins.delete(nonceOf(key));
    },
  };
}

export function googleAccountToFederatedIdentity(account: GoogleIdTokenPayload): FederatedIdentity {
  const claims: Omit<UserClaims, 'sub'> = {};
  if (account.name !== undefined) claims.name = account.name;
  if (account.given_name !== undefined) claims.given_name = account.given_name;
  if (account.family_name !== undefined) claims.family_name = account.family_name;
  if (account.picture !== undefined) claims.picture = account.picture;
  if (account.locale !== undefined) claims.locale = account.locale;
  if (account.email !== undefined) claims.email = account.email;
  if (account.email_verified !== undefined) claims.email_verified = account.email_verified;
  return { provider: GOOGLE_PROVIDER, subject: account.sub, claims };
}
