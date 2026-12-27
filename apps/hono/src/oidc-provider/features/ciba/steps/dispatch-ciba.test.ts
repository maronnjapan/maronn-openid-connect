import { computeAtHash, type AcrResolver, type TokenClientInfo } from '../../../core/index.js';
import { createInMemoryCibaAuthenticationRequestStore } from '../request-store.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeJwtPayload, pendingCibaRecord } from '../../../../test-support/browser-flows.js';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context.js';
import { registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import type { TokenBinding } from '../../../token-binding.js';
import { redeemCibaRequest } from './dispatch-ciba.js';

const CIBA_GRANT = 'urn:openid:params:grant-type:ciba';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const NOW_SECONDS = NOW.getTime() / 1000;

const tokenClient: TokenClientInfo = {
  clientId: 'ciba-client',
  grantTypes: [CIBA_GRANT, 'refresh_token'],
  tokenEndpointAuthMethods: ['client_secret_basic'],
};

/** The JWK Thumbprint (RFC 7638) of a DPoP key the tokens are bound to. */
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';

/** The binding the dpop extension hands the step for a DPoP proof of that key (RFC 9449 §5). */
const BINDING: TokenBinding = { cnf: { jkt: JKT }, tokenType: 'DPoP', refreshTokenCnf: { jkt: JKT } };

function cibaRequest(authReqId: string): TokenRequestBody {
  return { grant_type: CIBA_GRANT, auth_req_id: authReqId } as TokenRequestBody;
}

/** The dependencies of the token endpoint with a fresh CIBA store, and the record saved in it. */
async function tokenDependencies(record = pendingCibaRecord()) {
  const db = createEmptyDatabase();
  await registerClient(db, { ...tokenClient, clientSecret: 'ciba-secret', redirectUris: [] });
  const provider = await providerDependencies({ db });
  const store = createInMemoryCibaAuthenticationRequestStore();
  await store.save(record);
  return { ...provider, deps: { ...provider.deps, cibaAuthenticationRequestStore: store }, store, record };
}

/** The members of a token response a client receives: JSON leaves out the ones the step left undefined. */
function membersOf(body: Record<string, unknown>): string[] {
  return Object.keys(body)
    .filter((name) => body[name] !== undefined)
    .sort();
}

function approved(overrides: Parameters<typeof pendingCibaRecord>[0] = {}) {
  return pendingCibaRecord({
    status: 'approved',
    authTime: 1_700_000_000,
    approvedScope: ['openid', 'profile'],
    grantId: 'grant-1',
    ...overrides,
  });
}

describe('redeemCibaRequest', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return undefined for another grant_type so the standard grants run', async () => {
    const { deps } = await tokenDependencies();

    expect(
      await redeemCibaRequest(deps, { grant_type: 'refresh_token' } as TokenRequestBody, tokenClient, 'ciba-client'),
    ).toBeUndefined();
  });

  // CIBA Core 1.0 §11 poll-mode state machine, every answer a 400 OAuth error.
  describe('Polling', () => {
    it('should answer invalid_request without auth_req_id', async () => {
      const { deps } = await tokenDependencies();

      await expect(redeemCibaRequest(deps, cibaRequest(''), tokenClient, 'ciba-client')).rejects.toMatchObject({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Missing required parameter: auth_req_id' },
        },
      });
    });

    it('should answer authorization_pending and record the poll while the request is pending', async () => {
      const { deps, record } = await tokenDependencies();

      await expect(redeemCibaRequest(deps, cibaRequest(record.authReqId), tokenClient, 'ciba-client')).rejects.toMatchObject({
        response: {
          status: 400,
          body: { error: 'authorization_pending', error_description: 'The authentication request is still pending' },
        },
      });
      expect(record.lastPolledAt).toEqual(NOW);
    });

    it('should answer slow_down and raise the interval by 5 seconds when polled within the interval', async () => {
      const { deps, record } = await tokenDependencies(pendingCibaRecord({ lastPolledAt: new Date(NOW.getTime() - 1_000) }));

      await expect(redeemCibaRequest(deps, cibaRequest(record.authReqId), tokenClient, 'ciba-client')).rejects.toMatchObject({
        response: { status: 400, body: { error: 'slow_down' } },
      });
      expect(record.interval).toBe(10);
    });

    it('should answer access_denied and delete a denied request', async () => {
      const { deps, store, record } = await tokenDependencies(pendingCibaRecord({ status: 'denied' }));

      await expect(redeemCibaRequest(deps, cibaRequest(record.authReqId), tokenClient, 'ciba-client')).rejects.toMatchObject({
        response: { status: 400, body: { error: 'access_denied' } },
      });
      expect(await store.findByAuthReqId(record.authReqId)).toBeNull();
    });

    // CIBA Core 1.0 §11: an auth_req_id issued to another client is invalid_grant, and stays.
    it('should answer invalid_grant for an auth_req_id issued to another client', async () => {
      const { deps, store, record } = await tokenDependencies(approved({ clientId: 'other-client' }));

      await expect(redeemCibaRequest(deps, cibaRequest(record.authReqId), tokenClient, 'ciba-client')).rejects.toMatchObject({
        response: { status: 400, body: { error: 'invalid_grant' } },
      });
      expect(await store.findByAuthReqId(record.authReqId)).toBe(record);
    });
  });

  describe('Approved', () => {
    it('should issue an access token and an ID Token, store the access token and consume the request', async () => {
      const { deps, store, stores, signingKey, record } = await tokenDependencies(approved());

      const response = await redeemCibaRequest(deps, cibaRequest(record.authReqId), tokenClient, 'ciba-client');
      const body = response?.body as Record<string, string>;
      const accessToken = body['access_token'] ?? '';

      expect(response?.status).toBe(200);
      expect(response?.headers).toMatchObject({ 'Cache-Control': 'no-store' });
      expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'openid profile' });
      expect(membersOf(body)).toEqual(['access_token', 'expires_in', 'id_token', 'scope', 'token_type']);
      // OIDC Core 1.0 §3.1.3.6: no nonce, the auth_time of the approval.
      expect(decodeJwtPayload(body['id_token'] ?? '')).toEqual({
        iss: TEST_ISSUER,
        sub: 'alice',
        aud: 'ciba-client',
        exp: NOW_SECONDS + 3600,
        iat: NOW_SECONDS,
        at_hash: await computeAtHash(accessToken, signingKey.privateKey),
        auth_time: 1_700_000_000,
      });
      expect(await stores.accessTokenStore.get(accessToken)).toMatchObject({
        sub: 'alice',
        clientId: 'ciba-client',
        scope: ['openid', 'profile'],
        grantId: 'grant-1',
      });
      expect(await store.findByAuthReqId(record.authReqId)).toBeNull();
    });

    // OIDC Core 1.0 §2: the acrResolver decides acr and amr from the login methods of the approval.
    it('should hand the amr of the approval to the acrResolver and put its answer into the tokens', async () => {
      const acrResolver = vi.fn<AcrResolver>(async ({ amr = [] }) => ({ acr: 'urn:example:mfa', amr }));
      const { deps, stores, record } = await tokenDependencies(
        approved({ approvedScope: ['openid', 'offline_access'], amr: ['pwd', 'otp'] }),
      );

      const response = await redeemCibaRequest({ ...deps, acrResolver }, cibaRequest(record.authReqId), tokenClient, 'ciba-client');
      const body = response?.body as Record<string, string>;

      expect(acrResolver.mock.calls).toEqual([[{ userId: 'alice', clientId: 'ciba-client', requestedAcrValues: undefined, amr: ['pwd', 'otp'] }]]);
      expect(decodeJwtPayload(body['id_token'] ?? '')).toMatchObject({ acr: 'urn:example:mfa', amr: ['pwd', 'otp'] });
      expect(await stores.refreshTokenStore.get(body['refresh_token'] ?? '')).toMatchObject({
        acr: 'urn:example:mfa',
        amr: ['pwd', 'otp'],
      });
    });

    // OIDC Core 1.0 §11: offline_access survived the backchannel endpoint's policy.
    it('should also issue a refresh token of the same grant when the approved scope has offline_access', async () => {
      const { deps, stores, record } = await tokenDependencies(approved({ approvedScope: ['openid', 'offline_access'] }));

      const response = await redeemCibaRequest(deps, cibaRequest(record.authReqId), tokenClient, 'ciba-client');
      const body = response?.body as Record<string, string>;

      expect(await stores.refreshTokenStore.get(body['refresh_token'] ?? '')).toMatchObject({
        subject: 'alice',
        clientId: 'ciba-client',
        scope: ['openid', 'offline_access'],
        grantId: 'grant-1',
        used: false,
        expiresAt: NOW_SECONDS + 7_776_000,
      });
    });

    // RFC 9449 §5 / §6.1: a binding of the dpop extension puts its cnf into the access token and its record,
    // answers its token_type, and binds the refresh token to refreshTokenCnf.
    it('should bind the access token and the refresh token to the key of the binding', async () => {
      const { deps, stores, record } = await tokenDependencies(approved({ approvedScope: ['openid', 'offline_access'] }));

      const response = await redeemCibaRequest(deps, cibaRequest(record.authReqId), tokenClient, 'ciba-client', BINDING);
      const body = response?.body as Record<string, string>;
      const accessToken = body['access_token'] ?? '';

      expect(response?.status).toBe(200);
      expect(body).toMatchObject({ token_type: 'DPoP', expires_in: 3600, scope: 'openid offline_access' });
      expect(decodeJwtPayload(accessToken)).toMatchObject({ sub: 'alice', client_id: 'ciba-client', cnf: { jkt: JKT } });
      expect(await stores.accessTokenStore.get(accessToken)).toMatchObject({
        sub: 'alice',
        grantId: 'grant-1',
        cnf: { jkt: JKT },
        tokenType: 'DPoP',
      });
      expect(await stores.refreshTokenStore.get(body['refresh_token'] ?? '')).toMatchObject({
        subject: 'alice',
        grantId: 'grant-1',
        cnf: { jkt: JKT },
      });
    });

    // RFC 9449 §5: the refresh token of a confidential client stays unbound (its client authentication constrains it);
    // the dpop extension says so with a binding without refreshTokenCnf.
    it('should leave the refresh token unbound when the binding has no refreshTokenCnf', async () => {
      const { deps, stores, record } = await tokenDependencies(approved({ approvedScope: ['openid', 'offline_access'] }));
      const { refreshTokenCnf: _refreshTokenCnf, ...accessTokenBinding } = BINDING;

      const response = await redeemCibaRequest(
        deps,
        cibaRequest(record.authReqId),
        tokenClient,
        'ciba-client',
        accessTokenBinding,
      );
      const body = response?.body as Record<string, string>;
      const refreshTokenRecord = await stores.refreshTokenStore.get(body['refresh_token'] ?? '');

      expect(body).toMatchObject({ token_type: 'DPoP' });
      expect(await stores.accessTokenStore.get(body['access_token'] ?? '')).toMatchObject({ cnf: { jkt: JKT } });
      expect(refreshTokenRecord).toMatchObject({ subject: 'alice', grantId: 'grant-1' });
      expect(refreshTokenRecord).not.toHaveProperty('cnf');
    });
  });
});
