import { computeAtHash, type AcrResolver, type TokenClientInfo } from '../../../core/index.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeJwtPayload, pendingDeviceRecord } from '../../../../test-support/browser-flows.js';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context.js';
import { registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import type { TokenBinding } from '../../../token-binding.js';
import { InMemoryDeviceAuthorizationStore } from '../store.js';
import { redeemDeviceCode } from './dispatch-device-code.js';

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const NOW_SECONDS = NOW.getTime() / 1000;

const tokenClient: TokenClientInfo = {
  clientId: 'device-client',
  grantTypes: [DEVICE_GRANT, 'refresh_token'],
  tokenEndpointAuthMethods: ['none'],
};

/** The JWK Thumbprint (RFC 7638) of a DPoP key the tokens are bound to. */
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';

/** The binding the dpop extension hands the step for a DPoP proof of that key (RFC 9449 §5). */
const BINDING: TokenBinding = { cnf: { jkt: JKT }, tokenType: 'DPoP', refreshTokenCnf: { jkt: JKT } };

function deviceCodeRequest(deviceCode: string): TokenRequestBody {
  return { grant_type: DEVICE_GRANT, device_code: deviceCode, client_id: 'device-client' } as TokenRequestBody;
}

/** The dependencies of the token endpoint with a fresh device store, and the record saved in it. */
async function tokenDependencies(record = pendingDeviceRecord()) {
  const db = createEmptyDatabase();
  await registerClient(db, { ...tokenClient, redirectUris: [] });
  const provider = await providerDependencies({ db });
  const store = new InMemoryDeviceAuthorizationStore();
  await store.save(record);
  return { ...provider, deps: { ...provider.deps, deviceAuthorizationStore: store }, store, record };
}

/** The members of a token response a client receives: JSON leaves out the ones the step left undefined. */
function membersOf(body: Record<string, unknown>): string[] {
  return Object.keys(body)
    .filter((name) => body[name] !== undefined)
    .sort();
}

function approved(overrides: Parameters<typeof pendingDeviceRecord>[0] = {}) {
  return pendingDeviceRecord({
    status: 'approved',
    subject: 'alice',
    authTime: 1_700_000_000,
    approvedScope: ['openid', 'profile'],
    grantId: 'grant-1',
    ...overrides,
  });
}

describe('redeemDeviceCode', () => {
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
      await redeemDeviceCode(deps, { grant_type: 'authorization_code' } as TokenRequestBody, tokenClient, 'device-client'),
    ).toBeUndefined();
  });

  // RFC 8628 §3.5 state machine, every answer a 400 OAuth error.
  describe('Polling', () => {
    it('should answer authorization_pending and record the poll while the record is pending', async () => {
      const { deps, record } = await tokenDependencies();

      await expect(redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client')).rejects.toMatchObject({
        response: {
          status: 400,
          body: { error: 'authorization_pending', error_description: 'The authorization request is still pending' },
        },
      });
      expect(record.lastPolledAt).toEqual(NOW);
    });

    it('should answer slow_down and raise the interval by 5 seconds when polled within the interval', async () => {
      const { deps, record } = await tokenDependencies(pendingDeviceRecord({ lastPolledAt: new Date(NOW.getTime() - 2_000) }));

      await expect(redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client')).rejects.toMatchObject({
        response: { status: 400, body: { error: 'slow_down' } },
      });
      expect(record.interval).toBe(10);
    });

    it('should answer access_denied and delete a denied record', async () => {
      const { deps, store, record } = await tokenDependencies(pendingDeviceRecord({ status: 'denied' }));

      await expect(redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client')).rejects.toMatchObject({
        response: { status: 400, body: { error: 'access_denied' } },
      });
      expect(await store.findByDeviceCode(record.deviceCode)).toBeNull();
    });

    it('should answer expired_token for a record past its lifetime', async () => {
      const { deps, record } = await tokenDependencies(approved({ expiresAt: NOW }));

      await expect(redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client')).rejects.toMatchObject({
        response: { status: 400, body: { error: 'expired_token' } },
      });
    });

    // RFC 6749 §5.2: the client is no longer registered for the grant.
    it('should answer unauthorized_client for a client not registered for the device_code grant', async () => {
      const { deps, record } = await tokenDependencies(approved());

      await expect(
        redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), { clientId: 'device-client', grantTypes: [] }, 'device-client'),
      ).rejects.toMatchObject({ response: { status: 400, body: { error: 'unauthorized_client' } } });
    });
  });

  describe('Approved', () => {
    // RFC 8628 §3.5 / RFC 6749 §5.1: the token response, once per device_code.
    it('should issue an access token and an ID Token, store the access token and consume the record', async () => {
      const { deps, store, stores, signingKey, record } = await tokenDependencies(approved());

      const response = await redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client');
      const body = response?.body as Record<string, string>;
      const accessToken = body['access_token'] ?? '';

      expect(response?.status).toBe(200);
      expect(response?.headers).toMatchObject({ 'Cache-Control': 'no-store' });
      expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'openid profile' });
      expect(membersOf(body)).toEqual(['access_token', 'expires_in', 'id_token', 'scope', 'token_type']);
      // OIDC Core 1.0 §3.1.3.6: no nonce and no c_hash, the auth_time of the approval.
      expect(decodeJwtPayload(body['id_token'] ?? '')).toEqual({
        iss: TEST_ISSUER,
        sub: 'alice',
        aud: 'device-client',
        exp: NOW_SECONDS + 3600,
        iat: NOW_SECONDS,
        at_hash: await computeAtHash(accessToken, signingKey.privateKey),
        auth_time: 1_700_000_000,
      });
      expect(await stores.accessTokenStore.get(accessToken)).toMatchObject({
        sub: 'alice',
        clientId: 'device-client',
        scope: ['openid', 'profile'],
        grantId: 'grant-1',
        expiresAt: NOW_SECONDS + 3600,
      });
      expect(await store.findByDeviceCode(record.deviceCode)).toBeNull();
    });

    // RFC 8628 §3.5: a device authorization without the openid scope is an OAuth 2.0 grant
    // (the provider accepts it unless requireOpenIdScope is set), answered with an access token only.
    it('should issue an access token without an ID Token when the approved scope has no openid', async () => {
      const { deps, stores, record } = await tokenDependencies(approved({ approvedScope: ['reports.read'] }));

      const response = await redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client');
      const body = response?.body as Record<string, string>;

      expect(response?.status).toBe(200);
      expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'reports.read' });
      expect(membersOf(body)).toEqual(['access_token', 'expires_in', 'scope', 'token_type']);
      expect(await stores.accessTokenStore.get(body['access_token'] ?? '')).toMatchObject({
        sub: 'alice',
        clientId: 'device-client',
        scope: ['reports.read'],
        grantId: 'grant-1',
      });
    });

    // OIDC Core 1.0 §2: the acrResolver decides acr and amr from the login methods of the approval.
    it('should hand the amr of the approval to the acrResolver and put its answer into the tokens', async () => {
      const acrResolver = vi.fn<AcrResolver>(async ({ amr = [] }) => ({ acr: 'urn:example:mfa', amr }));
      const { deps, stores, record } = await tokenDependencies(
        approved({ approvedScope: ['openid', 'offline_access'], amr: ['pwd', 'otp'] }),
      );

      const response = await redeemDeviceCode({ ...deps, acrResolver }, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client');
      const body = response?.body as Record<string, string>;

      expect(acrResolver.mock.calls).toEqual([[{ userId: 'alice', clientId: 'device-client', requestedAcrValues: undefined, amr: ['pwd', 'otp'] }]]);
      expect(decodeJwtPayload(body['id_token'] ?? '')).toMatchObject({ acr: 'urn:example:mfa', amr: ['pwd', 'otp'] });
      expect(await stores.refreshTokenStore.get(body['refresh_token'] ?? '')).toMatchObject({
        acr: 'urn:example:mfa',
        amr: ['pwd', 'otp'],
      });
    });

    // OIDC Core 1.0 §11: offline_access survived the device authorization endpoint's policy.
    it('should also issue a refresh token of the same grant when the approved scope has offline_access', async () => {
      const { deps, stores, record } = await tokenDependencies(approved({ approvedScope: ['openid', 'offline_access'] }));

      const response = await redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client');
      const body = response?.body as Record<string, string>;

      expect(body['scope']).toBe('openid offline_access');
      expect(await stores.refreshTokenStore.get(body['refresh_token'] ?? '')).toMatchObject({
        subject: 'alice',
        clientId: 'device-client',
        scope: ['openid', 'offline_access'],
        grantId: 'grant-1',
        used: false,
        authTime: 1_700_000_000,
        originalIssuedAt: NOW_SECONDS,
        expiresAt: NOW_SECONDS + 7_776_000,
      });
    });

    // RFC 9449 §5 / §6.1: a binding of the dpop extension puts its cnf into the access token and its record,
    // answers its token_type, and binds the public client's refresh token to refreshTokenCnf.
    it('should bind the access token and the refresh token to the key of the binding', async () => {
      const { deps, stores, record } = await tokenDependencies(approved({ approvedScope: ['openid', 'offline_access'] }));

      const response = await redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client', BINDING);
      const body = response?.body as Record<string, string>;
      const accessToken = body['access_token'] ?? '';

      expect(response?.status).toBe(200);
      expect(body).toMatchObject({ token_type: 'DPoP', expires_in: 3600, scope: 'openid offline_access' });
      expect(decodeJwtPayload(accessToken)).toMatchObject({ sub: 'alice', client_id: 'device-client', cnf: { jkt: JKT } });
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

    // RFC 9449 §5: the step follows the binding, not the kind of client (this one is public).
    // The dpop extension leaves refreshTokenCnf out only for a confidential client,
    // whose refresh token its client authentication constrains.
    it('should leave the refresh token unbound when the binding has no refreshTokenCnf', async () => {
      const { deps, stores, record } = await tokenDependencies(approved({ approvedScope: ['openid', 'offline_access'] }));
      const { refreshTokenCnf: _refreshTokenCnf, ...accessTokenBinding } = BINDING;

      const response = await redeemDeviceCode(
        deps,
        deviceCodeRequest(record.deviceCode),
        tokenClient,
        'device-client',
        accessTokenBinding,
      );
      const body = response?.body as Record<string, string>;
      const refreshTokenRecord = await stores.refreshTokenStore.get(body['refresh_token'] ?? '');

      expect(body).toMatchObject({ token_type: 'DPoP' });
      expect(await stores.accessTokenStore.get(body['access_token'] ?? '')).toMatchObject({ cnf: { jkt: JKT } });
      expect(refreshTokenRecord).toMatchObject({ subject: 'alice', grantId: 'grant-1' });
      expect(refreshTokenRecord).not.toHaveProperty('cnf');
    });

    // RFC 8628 §3.5: a replayed device_code cannot mint a second token.
    it('should answer invalid_grant when the same device_code is redeemed again', async () => {
      const { deps, record } = await tokenDependencies(approved());
      await redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client');

      await expect(redeemDeviceCode(deps, deviceCodeRequest(record.deviceCode), tokenClient, 'device-client')).rejects.toMatchObject({
        response: { status: 400, body: { error: 'invalid_grant' } },
      });
    });
  });
});
