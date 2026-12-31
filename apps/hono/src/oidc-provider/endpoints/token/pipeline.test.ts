import type { Jwk } from '../../core/index.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, TEST_ISSUER } from '../../../test-support/context.js';
import { signTestJwt } from '../../../test-support/extensions.js';
import { rs256Key, staticKeyProvider } from '../../../test-support/keys.js';
import {
  AUTH_TIME,
  CLIENT_ID,
  CLIENT_SECRET,
  NOW,
  REDIRECT_URI,
  SUBJECT,
  basicAuthorization,
  confidentialClient,
  decodeJwt,
  leftHalfSha256,
  storedAuthorizationCode,
} from '../../../test-support/token.js';
import type { ClientRegistration, ProviderConfig } from '../../config.js';
import { createClientKeyResolver, createClientResolver, registerClient } from '../../db/memory/clients.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import { wagDraft02Config } from '../../features/wag-draft-02/config.js';
import { sessionIdClaimOf } from '../../session.js';

// RFC 7636 §4.1 / §4.2: a 46-character verifier and its S256 challenge.
const CODE_VERIFIER = 'verifier-0123456789-abcdefghijklmnopqrstuvwxyz';
const CODE_CHALLENGE = 'P2z9-HISyfGmQCy3zRro9mnHlNQpSqpAR_U0x5EiBdU';
const USERINFO_ENDPOINT = `${TEST_ISSUER}/userinfo`;
// The default refreshTokenAbsoluteLifetime of config.ts: 90 days.
const REFRESH_TOKEN_LIFETIME = 7776000;

interface TokenResponseBody {
  access_token: string;
  token_type: string;
  expires_in: number;
  id_token?: string;
  scope: string;
  refresh_token?: string;
}

/** The provider of createTestApp() on an in-memory database, with client-1 registered and code-1 stored. */
async function provider(
  scope: string[],
  client: Partial<ClientRegistration> = {},
  config: Partial<ProviderConfig> = {},
  options: Partial<Parameters<typeof createTestApp>[0]> = {},
) {
  const db = createEmptyDatabase();
  const stores = createProviderStores(db);
  await registerClient(db, confidentialClient(client));
  await stores.authCodeStore.set(
    'code-1',
    storedAuthorizationCode({ scope, codeChallenge: CODE_CHALLENGE, codeChallengeMethod: 'S256' }),
  );
  const app = createTestApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    storage: stores,
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    config: { issuer: TEST_ISSUER, ...config },
    ...options,
  });
  const post = (fields: Record<string, string>, secret = CLIENT_SECRET) =>
    app.request(`${TEST_ISSUER}/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: basicAuthorization(CLIENT_ID, secret),
      },
      body: new URLSearchParams(fields).toString(),
    });
  const exchangeCode = () =>
    post({ grant_type: 'authorization_code', code: 'code-1', redirect_uri: REDIRECT_URI, code_verifier: CODE_VERIFIER });
  const refresh = (refreshToken: string) => post({ grant_type: 'refresh_token', refresh_token: refreshToken });
  /** A token request without client authentication, or with the given Authorization header. */
  const postWithoutClient = (fields: Record<string, string>, authorization?: string) =>
    app.request(`${TEST_ISSUER}/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(authorization === undefined ? {} : { Authorization: authorization }),
      },
      body: new URLSearchParams(fields).toString(),
    });
  return { app, stores, post, postWithoutClient, exchangeCode, refresh };
}

describe('tokenRoute', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('authorization_code grant', () => {
    // OIDC Core 1.0 §3.1.3.3 / RFC 6749 §5.1: a successful token response, not cached.
    it('should exchange the code for an access token, an ID Token and a refresh token', async () => {
      const { stores, exchangeCode } = await provider(['openid', 'offline_access']);

      const response = await exchangeCode();
      const body = (await response.json()) as TokenResponseBody;

      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Pragma')).toBe('no-cache');
      expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'openid offline_access' });
      // RFC 9068 §2.2: the access token of the grant.
      expect(decodeJwt(body.access_token).payload).toMatchObject({
        iss: TEST_ISSUER,
        sub: SUBJECT,
        aud: [USERINFO_ENDPOINT],
        client_id: CLIENT_ID,
        scope: 'openid offline_access',
        iat: NOW,
        exp: NOW + 3600,
      });
      // OIDC Core 1.0 §3.1.3.6 / §2: bound to the access token, with the nonce and auth_time of the code.
      expect(decodeJwt(body.id_token ?? '').payload).toEqual({
        iss: TEST_ISSUER,
        sub: SUBJECT,
        aud: CLIENT_ID,
        exp: NOW + 3600,
        iat: NOW,
        at_hash: await leftHalfSha256(body.access_token),
        nonce: 'nonce-1',
        auth_time: AUTH_TIME,
        // Back-Channel Logout 1.0 §2.1: the backchannel-logout feature of this app puts the sid of the session of the code.
        sid: await sessionIdClaimOf('session-1'),
      });
      // OIDC Core 1.0 §11: offline_access makes the refresh token outlive the login session.
      expect(await stores.refreshTokenStore.get(body.refresh_token ?? '')).toEqual({
        subject: SUBJECT,
        clientId: CLIENT_ID,
        scope: ['openid', 'offline_access'],
        expiresAt: NOW + REFRESH_TOKEN_LIFETIME,
        originalIssuedAt: NOW,
        used: false,
        grantId: 'grant-1',
        iat: NOW,
        issuer: TEST_ISSUER,
        audience: [USERINFO_ENDPOINT],
        authTime: AUTH_TIME,
        nonce: 'nonce-1',
      });
      expect(await stores.accessTokenStore.get(body.access_token)).toMatchObject({
        sub: SUBJECT,
        clientId: CLIENT_ID,
        grantId: 'grant-1',
        expiresAt: NOW + 3600,
      });
    });

    // OIDC Core 1.0 §3.1.2.2 / RFC 6749 §4.1.4: a code of an OAuth 2.0 request (no openid scope)
    // is exchanged for an access token only; the UserInfo endpoint then refuses that token.
    it('should exchange a code without the openid scope for an access token without an ID Token', async () => {
      const { app, exchangeCode } = await provider(['reports.read']);

      const response = await exchangeCode();
      const body = (await response.json()) as TokenResponseBody;
      const userinfo = await app.request(`${TEST_ISSUER}/userinfo`, {
        headers: { Authorization: `Bearer ${body.access_token}` },
      });

      expect(response.status).toBe(200);
      expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'reports.read' });
      expect(body).not.toHaveProperty('id_token');
      expect(decodeJwt(body.access_token).payload).toMatchObject({
        iss: TEST_ISSUER,
        sub: SUBJECT,
        client_id: CLIENT_ID,
        scope: 'reports.read',
      });
      // OIDC Core 1.0 §5.3.1: the UserInfo endpoint is for tokens with the openid scope.
      expect(userinfo.status).toBe(403);
      expect(await userinfo.json()).toEqual({
        error: 'insufficient_scope',
        error_description: 'The openid scope is required',
      });
    });

    // OAuth 2.1 §4.1.2: a replayed code is rejected and the tokens issued from it are revoked.
    it('should reject a replayed code with invalid_grant and revoke the tokens issued from it', async () => {
      const { stores, exchangeCode } = await provider(['openid', 'offline_access']);
      const first = (await (await exchangeCode()).json()) as TokenResponseBody;

      const replay = await exchangeCode();

      expect(replay.status).toBe(400);
      expect(await replay.json()).toEqual({
        error: 'invalid_grant',
        error_description: 'Authorization code has already been used',
      });
      expect(await stores.accessTokenStore.get(first.access_token)).toBeUndefined();
      expect(await stores.refreshTokenStore.get(first.refresh_token ?? '')).toBeUndefined();
    });

    // OIDC Core 1.0 §5.5.1.1: an unmet essential acr claim request MUST be treated as a
    // failed authentication attempt; the code is not exchanged for an ID Token.
    it('should reject the token request when an essential acr claim request cannot be satisfied', async () => {
      const { stores, exchangeCode } = await provider(['openid'], {}, {}, {
        acrResolver: async () => ({ acr: 'urn:acr:pwd', amr: ['pwd'] }),
      });
      await stores.authCodeStore.set(
        'code-1',
        storedAuthorizationCode({
          scope: ['openid'],
          codeChallenge: CODE_CHALLENGE,
          codeChallengeMethod: 'S256',
          claims: { id_token: { acr: { essential: true, values: ['urn:acr:mfa'] } } },
        }),
      );

      const response = await exchangeCode();

      expect(response.status).toBe(400);
      // RFC 6749 §5.2: the error format of the token endpoint, not cached.
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({
        error: 'invalid_grant',
        error_description: 'The essential acr claim request could not be satisfied',
      });
    });

    it('should issue an ID Token whose acr matches the essential request when the resolver satisfies it', async () => {
      const { stores, exchangeCode } = await provider(['openid'], {}, {}, {
        acrResolver: async () => ({ acr: 'urn:acr:mfa', amr: ['pwd', 'otp'] }),
      });
      await stores.authCodeStore.set(
        'code-1',
        storedAuthorizationCode({
          scope: ['openid'],
          codeChallenge: CODE_CHALLENGE,
          codeChallengeMethod: 'S256',
          claims: { id_token: { acr: { essential: true, values: ['urn:acr:mfa'] } } },
        }),
      );

      const response = await exchangeCode();
      const body = (await response.json()) as TokenResponseBody;

      expect(response.status).toBe(200);
      // OIDC Core 1.0 §5.5.1.1: the returned acr matches one of the requested values.
      expect(decodeJwt(body.id_token ?? '').payload).toMatchObject({
        acr: 'urn:acr:mfa',
        amr: ['pwd', 'otp'],
      });
    });

    // RFC 6749 §5.2 / RFC 6750 §3: a failed client authentication is a 401 with WWW-Authenticate.
    it('should answer a wrong client_secret with 401 invalid_client and leave the code unused', async () => {
      const { stores, post } = await provider(['openid']);

      const response = await post(
        { grant_type: 'authorization_code', code: 'code-1', redirect_uri: REDIRECT_URI, code_verifier: CODE_VERIFIER },
        'wrong-secret',
      );

      expect(response.status).toBe(401);
      expect(response.headers.get('WWW-Authenticate')).toBe('Basic realm="Client Authentication"');
      expect(await response.json()).toEqual({ error: 'invalid_client', error_description: 'Client authentication failed' });
      expect((await stores.authCodeStore.get('code-1'))?.used).toBe(false);
    });
  });

  // RFC 6749 §4.4 / OAuth 2.1 §4.2: the client-credentials feature answers the grant
  // right after client authentication.
  describe('client_credentials grant', () => {
    const SERVICE = { grantTypes: ['client_credentials'], scope: ['reports.read', 'reports.write'] };

    // RFC 6749 §4.4.3: an access token for the client itself, without a refresh token or an ID Token.
    it('should answer an access token whose subject is the client', async () => {
      const { stores, post } = await provider(['openid'], SERVICE);

      const response = await post({ grant_type: 'client_credentials', scope: 'reports.read' });
      const { access_token: accessToken, ...body } = (await response.json()) as TokenResponseBody;

      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(body).toEqual({ token_type: 'Bearer', expires_in: 3600, scope: 'reports.read' });
      // RFC 9068 §2.2: sub names the client; the token is for the default resource, the issuer.
      expect(decodeJwt(accessToken).payload).toMatchObject({
        iss: TEST_ISSUER,
        sub: CLIENT_ID,
        aud: [TEST_ISSUER],
        client_id: CLIENT_ID,
        scope: 'reports.read',
        iat: NOW,
        exp: NOW + 3600,
      });
      expect(await stores.accessTokenStore.get(accessToken)).toMatchObject({
        sub: CLIENT_ID,
        clientId: CLIENT_ID,
        scope: ['reports.read'],
        expiresAt: NOW + 3600,
      });
    });

    // OIDC Core 1.0 §5.3.1: the token has no openid scope, so it is of no use at the UserInfo endpoint.
    it('should issue a token the UserInfo endpoint refuses with insufficient_scope', async () => {
      const { app, post } = await provider(['openid'], SERVICE);
      const { access_token: accessToken } = (await (await post({ grant_type: 'client_credentials' })).json()) as TokenResponseBody;

      const userinfo = await app.request(`${TEST_ISSUER}/userinfo`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      expect(userinfo.status).toBe(403);
      expect(await userinfo.json()).toEqual({
        error: 'insufficient_scope',
        error_description: 'The openid scope is required',
      });
    });

    // RFC 7662 §2.2: a resource server reads the token at the introspection endpoint.
    it('should issue a token the introspection endpoint reports active for the client', async () => {
      const { app, post } = await provider(['openid'], SERVICE);
      const { access_token: accessToken } = (await (await post({ grant_type: 'client_credentials' })).json()) as TokenResponseBody;

      const introspection = await app.request(`${TEST_ISSUER}/introspect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: basicAuthorization(CLIENT_ID, CLIENT_SECRET),
        },
        body: new URLSearchParams({ token: accessToken }).toString(),
      });

      expect(await introspection.json()).toMatchObject({
        active: true,
        sub: CLIENT_ID,
        client_id: CLIENT_ID,
        scope: 'reports.read reports.write',
        token_type: 'Bearer',
        aud: [TEST_ISSUER],
      });
    });

    // RFC 6749 §5.2: the client is authenticated before the grant is answered.
    it('should answer a wrong client_secret with 401 invalid_client', async () => {
      const { post } = await provider(['openid'], SERVICE);

      const response = await post({ grant_type: 'client_credentials' }, 'wrong-secret');

      expect(response.status).toBe(401);
      expect(response.headers.get('WWW-Authenticate')).toBe('Basic realm="Client Authentication"');
      expect(await response.json()).toEqual({ error: 'invalid_client', error_description: 'Client authentication failed' });
    });

    // RFC 6749 §5.2 / RFC 7591 §2: a client uses only the grants it registered.
    it('should reject a client that did not register the grant with unauthorized_client', async () => {
      const { post } = await provider(['openid']);

      const response = await post({ grant_type: 'client_credentials' });

      expect(response.status).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({
        error: 'unauthorized_client',
        error_description: 'Client is not authorized to use grant_type: client_credentials',
      });
    });

    // RFC 7591 §2: only the scopes the client registered are issued.
    it('should reject a scope the client did not register with invalid_scope', async () => {
      const { post } = await provider(['openid'], SERVICE);

      const response = await post({ grant_type: 'client_credentials', scope: 'admin' });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'invalid_scope',
        error_description: 'Client is not registered for scope: admin',
      });
    });

    // RFC 8707 §2: no audience is allowed until clientCredentialsAllowedAudiences lists it.
    it('should reject an audience that is not allowed with invalid_target', async () => {
      const { post } = await provider(['openid'], SERVICE);

      const response = await post({ grant_type: 'client_credentials', audience: 'https://api.example.com' });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'invalid_target',
        error_description: 'Requested audience is not allowed: https://api.example.com',
      });
    });
  });

  describe('refresh_token grant', () => {
    // OAuth 2.1 §4.3.1 / §6.1 / OIDC Core 1.0 §12.1: rotation, absolute lifetime and the first authentication kept.
    it('should rotate the refresh token and re-issue the tokens with the auth_time of the first authentication', async () => {
      const { stores, exchangeCode, refresh } = await provider(['openid', 'offline_access']);
      const first = (await (await exchangeCode()).json()) as TokenResponseBody;
      vi.setSystemTime((NOW + 60) * 1000);

      const response = await refresh(first.refresh_token ?? '');
      const body = (await response.json()) as TokenResponseBody;

      expect(response.status).toBe(200);
      expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'openid offline_access' });
      expect(body.refresh_token).not.toBe(first.refresh_token);
      // OIDC Core 1.0 §12.2: the re-issued ID Token keeps sub and auth_time and carries no nonce.
      expect(decodeJwt(body.id_token ?? '').payload).toEqual({
        iss: TEST_ISSUER,
        sub: SUBJECT,
        aud: CLIENT_ID,
        exp: NOW + 60 + 3600,
        iat: NOW + 60,
        at_hash: await leftHalfSha256(body.access_token),
        auth_time: AUTH_TIME,
      });
      // OAuth 2.1 §4.3.1: the presented refresh token is marked used.
      expect((await stores.refreshTokenStore.get(first.refresh_token ?? ''))?.used).toBe(true);
      // OAuth 2.1 §6.1: the successor keeps the absolute lifetime of the first issuance.
      expect(await stores.refreshTokenStore.get(body.refresh_token ?? '')).toMatchObject({
        subject: SUBJECT,
        scope: ['openid', 'offline_access'],
        grantId: 'grant-1',
        used: false,
        iat: NOW + 60,
        originalIssuedAt: NOW,
        expiresAt: NOW + REFRESH_TOKEN_LIFETIME,
        authTime: AUTH_TIME,
      });
    });

    // OAuth 2.1 §4.3.1 / RFC 9700 §4.14: reuse of a rotated refresh token revokes the token family.
    it('should reject the reuse of a rotated refresh token with invalid_grant and revoke its successors', async () => {
      const { stores, exchangeCode, refresh } = await provider(['openid', 'offline_access']);
      const first = (await (await exchangeCode()).json()) as TokenResponseBody;
      const second = (await (await refresh(first.refresh_token ?? '')).json()) as TokenResponseBody;

      const reuse = await refresh(first.refresh_token ?? '');

      expect(reuse.status).toBe(400);
      expect(await reuse.json()).toEqual({ error: 'invalid_grant', error_description: 'Refresh token has already been used' });
      expect(await stores.refreshTokenStore.get(second.refresh_token ?? '')).toBeUndefined();
      expect(await stores.accessTokenStore.get(second.access_token)).toBeUndefined();
    });

    // RFC 6749 §6: without a new refresh token in the response the client keeps the one it has.
    it('should answer without a refresh token and accept the same one again when refreshTokenRotationEnabled is false', async () => {
      const { stores, exchangeCode, refresh } = await provider(['openid', 'offline_access'], {}, {
        refreshTokenRotationEnabled: false,
      });
      const first = (await (await exchangeCode()).json()) as TokenResponseBody;
      const storedBeforeRefresh = await stores.refreshTokenStore.get(first.refresh_token ?? '');

      const firstRefresh = await refresh(first.refresh_token ?? '');
      const secondRefresh = await refresh(first.refresh_token ?? '');
      const firstBody = (await firstRefresh.json()) as TokenResponseBody;
      const secondBody = (await secondRefresh.json()) as TokenResponseBody;

      // The authorization_code grant still issues the refresh token.
      expect(first.refresh_token).toEqual(expect.any(String));
      expect([firstRefresh.status, secondRefresh.status]).toEqual([200, 200]);
      expect(firstBody).toMatchObject({ token_type: 'Bearer', scope: 'openid offline_access' });
      expect(firstBody).not.toHaveProperty('refresh_token');
      expect(secondBody).not.toHaveProperty('refresh_token');
      // The presented refresh token is neither marked used nor changed.
      expect(await stores.refreshTokenStore.get(first.refresh_token ?? '')).toEqual(storedBeforeRefresh);
    });

    // OIDC Core 1.0 §11: without offline_access the refresh token is bound to the login session.
    it('should stop accepting an online refresh token once its login session has ended', async () => {
      const { stores, exchangeCode, refresh } = await provider(['openid']);
      await stores.browserSessionStore.set('session-1', { subject: SUBJECT, authTime: AUTH_TIME });
      const first = (await (await exchangeCode()).json()) as TokenResponseBody;
      const whileLoggedIn = await refresh(first.refresh_token ?? '');
      const second = (await whileLoggedIn.json()) as TokenResponseBody;
      await stores.browserSessionStore.delete('session-1');

      const afterLogout = await refresh(second.refresh_token ?? '');

      expect(whileLoggedIn.status).toBe(200);
      expect(afterLogout.status).toBe(400);
      expect(await afterLogout.json()).toEqual({
        error: 'invalid_grant',
        error_description: 'The authentication session bound to this refresh token has ended',
      });
    });
  });

  // WAG draft-02 §5: the wag-draft-02 feature answers the jwt-bearer grant of a Workload
  // Authorization Grant before client authentication, and right after it for a request that
  // presents client credentials.
  describe('jwt-bearer grant of a Workload Authorization Grant (wag-draft-02)', () => {
    const JWT_BEARER = 'urn:ietf:params:oauth:grant-type:jwt-bearer';
    const WIDP = 'https://acme.agents.platform.example';
    const RESOURCE = 'https://tickets.saas.example';
    const wagDefaults = { ...wagDraft02Config };

    afterEach(() => {
      Object.assign(wagDraft02Config, wagDefaults);
    });

    /** Register the Workload Identity Provider and return an assertion it signed for one Agent. */
    async function wagOf(claims: Record<string, unknown> = {}, typ = 'oauth-wag+jwt'): Promise<string> {
      const key = await rs256Key('widp-key');
      wagDraft02Config.registrations = [
        {
          id: 'acme',
          issuer: WIDP,
          jwks: { keys: [key.publicJwk as Jwk] },
          permissions: () => ({ scopes: ['tickets:read'], resources: [RESOURCE] }),
        },
      ];
      return signTestJwt(
        key,
        { iss: WIDP, sub: 'agent/7f3d9as3', aud: TEST_ISSUER, exp: NOW + 300, iat: NOW, jti: 'wag-1', scope: 'tickets:read', ...claims },
        { typ },
      );
    }

    // WAG draft-02 §5: the Agent MAY make the token request without client authentication.
    it('should answer an access token for the Agent to a request without client authentication', async () => {
      const { stores, postWithoutClient } = await provider(['openid']);
      const assertion = await wagOf();

      const response = await postWithoutClient({ grant_type: JWT_BEARER, assertion, resource: RESOURCE });
      const { access_token: accessToken, ...body } = (await response.json()) as TokenResponseBody;

      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      // WAG draft-02 §5: no refresh token; the token ends when the assertion stops being acceptable.
      expect(body).toEqual({ token_type: 'Bearer', expires_in: 360, scope: 'tickets:read' });
      expect(decodeJwt(accessToken).payload).toMatchObject({
        iss: TEST_ISSUER,
        sub: 'acme:agent/7f3d9as3',
        client_id: 'acme:agent/7f3d9as3',
        aud: [RESOURCE],
        scope: 'tickets:read',
      });
      expect(await stores.accessTokenStore.get(accessToken)).toMatchObject({
        sub: 'acme:agent/7f3d9as3',
        clientId: 'acme:agent/7f3d9as3',
        audience: [RESOURCE],
      });
    });

    // WAG draft-02 §7: the error says who must act.
    it('should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered', async () => {
      const { postWithoutClient } = await provider(['openid']);
      const assertion = await wagOf({ iss: 'https://unknown.platform.example' });

      const response = await postWithoutClient({ grant_type: JWT_BEARER, assertion, resource: RESOURCE });

      expect(response.status).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({
        error: 'invalid_grant',
        error_description:
          'An administrator of the authorization server must act: no Workload Identity Provider registration matches the assertion',
      });
    });

    // RFC 7523 §3.1: client credentials that are present MUST be validated.
    it('should answer 401 invalid_client to a Workload Authorization Grant sent with wrong client credentials', async () => {
      const { post } = await provider(['openid']);
      const assertion = await wagOf();

      const response = await post({ grant_type: JWT_BEARER, assertion, resource: RESOURCE }, 'wrong-secret');

      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    });

    // WAG draft-02 §4 / §5: the token names the Agent, not the client that authenticated. The grant types the
    // client registered are not consulted: no client is registered per Agent.
    it('should answer an access token for the Agent to a Workload Authorization Grant sent with valid client credentials', async () => {
      const { post } = await provider(['openid']);
      const assertion = await wagOf();

      const response = await post({ grant_type: JWT_BEARER, assertion, resource: RESOURCE });
      const { access_token: accessToken, ...body } = (await response.json()) as TokenResponseBody;

      expect(response.status).toBe(200);
      expect(body).toEqual({ token_type: 'Bearer', expires_in: 360, scope: 'tickets:read' });
      expect(decodeJwt(accessToken).payload).toMatchObject({ sub: 'acme:agent/7f3d9as3', client_id: 'acme:agent/7f3d9as3' });
    });

    // WAG draft-02 §7: a request that passed client authentication gets the same error of the grant.
    it('should answer invalid_grant to a Workload Authorization Grant of an issuer that is not registered, sent with valid client credentials', async () => {
      const { post } = await provider(['openid']);
      const assertion = await wagOf({ iss: 'https://unknown.platform.example' });

      const response = await post({ grant_type: JWT_BEARER, assertion, resource: RESOURCE });

      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_grant');
    });

    // The ID-JAG uses the same grant type: its assertion goes on to client authentication and the id-jag feature.
    it('should leave a jwt-bearer assertion of another typ to client authentication and the id-jag feature', async () => {
      const { postWithoutClient } = await provider(['openid']);
      const assertion = await wagOf({}, 'oauth-id-jag+jwt');

      const response = await postWithoutClient({ grant_type: JWT_BEARER, assertion, resource: RESOURCE });

      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    });

    // The grants answered after client authentication are not affected by the block before it.
    it('should still require client authentication for the other grants', async () => {
      const { postWithoutClient } = await provider(['openid']);

      const response = await postWithoutClient({ grant_type: 'client_credentials' });

      expect(response.status).toBe(401);
    });
  });
});
