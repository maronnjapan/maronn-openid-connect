import type {
  AccessTokenInfo,
  AccessTokenResolver,
  AuthenticationSessionInfo,
  AuthenticationSessionResolver,
  AuthorizationCodeInfo,
  AuthorizationCodeResolver,
  ConsentResolver,
  RefreshTokenInfo,
  RefreshTokenResolver,
  UserClaims,
  UserClaimsResolver,
} from './core/index.js';
import { parseSessionId } from './cookies.js';
import type { ProviderSession, ProviderSessionResolver, SessionRequestInput } from './session.js';
import type { ProviderStores } from './store.js';

export type GrantAwareConsentResolver = ConsentResolver & {
  recordGrant(subject: string, clientId: string, grantId: string): Promise<void>;
};

export type StoreResolvers = ReturnType<typeof createStoreResolvers>;

export function createStoreResolvers(stores: ProviderStores) {
  const {
    authCodeStore,
    accessTokenStore,
    refreshTokenStore,
    userStore,
    browserSessionStore,
    consentStore,
  } = stores;

  const authorizationCodeResolver: AuthorizationCodeResolver = {
    async findAuthorizationCode(code: string): Promise<AuthorizationCodeInfo | null> {
      return (await authCodeStore.get(code)) ?? null;
    },
    async revokeAuthorizationCode(code: string): Promise<void> {
      await authCodeStore.consume(code);
    },
    async revokeTokensByGrantId(grantId: string): Promise<void> {
      await accessTokenStore.revokeByGrantId(grantId);
      await refreshTokenStore.revokeByGrantId(grantId);
    },
  };

  const accessTokenResolver: AccessTokenResolver = {
    async findAccessToken(token: string): Promise<AccessTokenInfo | null> {
      return (await accessTokenStore.get(token)) ?? null;
    },
  };

  const refreshTokenResolver: RefreshTokenResolver = {
    async resolve(token: string): Promise<RefreshTokenInfo | null> {
      return (await refreshTokenStore.get(token)) ?? null;
    },
    async revokeRefreshToken(token: string): Promise<void> {
      await refreshTokenStore.consume(token);
    },
    async revokeTokensByGrantId(grantId: string): Promise<void> {
      await accessTokenStore.revokeByGrantId(grantId);
      await refreshTokenStore.revokeByGrantId(grantId);
    },
  };

  const userClaimsResolver: UserClaimsResolver = {
    async findUserClaims(sub: string): Promise<UserClaims | null> {
      return (await userStore.getClaims(sub)) ?? null;
    },
  };

  const sessionResolver: ProviderSessionResolver = {
    async resolve(input: SessionRequestInput): Promise<ProviderSession | null> {
      const sessionId = parseSessionId(input.cookie);
      if (!sessionId) return null;
      const session = await browserSessionStore.get(sessionId);
      if (!session) return null;
      const { subject, authTime, loginMethods } = session;
      return { subject, authTime, sessionId, ...(loginMethods === undefined ? {} : { loginMethods }) };
    },
  };

  // [^resolvers.1]
  const authenticationSessionResolver: AuthenticationSessionResolver = {
    async findSession(sessionId: string): Promise<AuthenticationSessionInfo | null> {
      const session = await browserSessionStore.get(sessionId);
      if (!session) return null;
      return { subject: session.subject, authTime: session.authTime };
    },
  };

  const consentResolver: GrantAwareConsentResolver = {
    async hasConsent(subject: string, clientId: string, scopes: string[]): Promise<boolean> {
      return consentStore.hasConsent(subject, clientId, scopes);
    },
    async recordConsent(subject: string, clientId: string, scopes: string[]): Promise<void> {
      await consentStore.grant(subject, clientId, scopes);
    },
    async recordGrant(subject: string, clientId: string, grantId: string): Promise<void> {
      await consentStore.recordGrant(subject, clientId, grantId);
    },
    async revokeConsent(subject: string, clientId: string): Promise<void> {
      await revokeConsentAndTokens(stores, subject, clientId);
    },
  };

  return {
    authorizationCodeResolver,
    accessTokenResolver,
    refreshTokenResolver,
    authenticationSessionResolver,
    userClaimsResolver,
    sessionResolver,
    consentResolver,
    revokeConsentAndTokens: (subject: string, clientId: string) => revokeConsentAndTokens(stores, subject, clientId),
  };
}

export async function revokeConsentAndTokens(stores: ProviderStores, subject: string, clientId: string): Promise<void> {
  const grantIds = await stores.consentStore.revoke(subject, clientId);
  for (const grantId of grantIds) {
    await stores.accessTokenStore.revokeByGrantId(grantId);
    await stores.refreshTokenStore.revokeByGrantId(grantId);
  }
}
