import type { Jwk, SigningKey } from '@maronn-openid-connect/core';
import { WAG_DRAFT_02_GRANT_TYPE, type WagDraft02Claims } from '@maronn-openid-connect/experimental/wag-draft-02';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context.js';
import { decodeJwt, signTestJwt } from '../../../../test-support/extensions.js';
import { rs256Key } from '../../../../test-support/keys.js';
import { CLIENT_ID, CLIENT_SECRET, basicAuthorization, confidentialClient } from '../../../../test-support/token.js';
import { registerClient } from '../../../db/memory/clients.js';
import { TokenEndpointError, type TokenRequestBody } from '../../../endpoints/token/response.js';
import type { Feature } from '../../feature.js';
import { wagDraft02Config, type WagDraft02RegistrationConfig } from '../config.js';
import { wagDraft02 } from '../feature.js';
import { redeemWagDraft02 } from './dispatch-wag-draft-02.js';

/**
 * The features of the provider the step reads (features/enabled.ts): those of
 * this app (id-jag among them) unless a test sets its own list.
 */
const enabled = vi.hoisted(() => ({ features: undefined as readonly Feature[] | undefined }));
vi.mock('../../enabled.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../enabled.js')>();
  return {
    get features() {
      return enabled.features ?? actual.features;
    },
  };
});

/** 2026-01-01T00:00:00Z: every test runs on this clock. */
const NOW = Date.UTC(2026, 0, 1) / 1000;
/** The Workload Identity Provider of the platform, and the resource server of the example of draft-02 §5.1. */
const WIDP = 'https://acme.agents.platform.example';
const RESOURCE = 'https://tickets.saas.example';
const defaults = { ...wagDraft02Config };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  Object.assign(wagDraft02Config, defaults);
  enabled.features = undefined;
  vi.useRealTimers();
});

/** What the policy of the registration was asked with. */
const policyCalls: WagDraft02Claims[] = [];

/**
 * Register the Workload Identity Provider with its keys inline (never a
 * jwksUri: no network). Its policy maps the databases-team role to the ticket
 * tracker, as in draft-02 §6.2.1.
 */
async function registerWidp(overrides: Partial<WagDraft02RegistrationConfig> = {}): Promise<SigningKey> {
  const key = await rs256Key('widp-key');
  policyCalls.length = 0;
  wagDraft02Config.registrations = [
    {
      id: 'acme',
      issuer: WIDP,
      jwks: { keys: [key.publicJwk as Jwk] },
      permissions: (claims) => {
        policyCalls.push(claims);
        return Array.isArray(claims['roles']) && claims['roles'].includes('databases-team')
          ? { scopes: ['tickets:read', 'comments:write'], resources: [RESOURCE] }
          : { scopes: [], resources: [] };
      },
      ...overrides,
    },
  ];
  return key;
}

/** A Workload Authorization Grant the Workload Identity Provider issued for one Agent (draft-02 §5.1). */
function wag(key: SigningKey, claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}): Promise<string> {
  return signTestJwt(
    key,
    {
      iss: WIDP,
      sub: 'agent/7f3d9as3',
      nickname: 'Database Migration helper',
      roles: ['databases-team'],
      aud: TEST_ISSUER,
      exp: NOW + 300,
      iat: NOW,
      jti: '7d0f5a2b-93c8-4f0e-9c33-1b6a0e6d5f10',
      scope: 'tickets:read comments:write',
      ...claims,
    },
    { typ: 'oauth-wag+jwt', ...header },
  );
}

function wagRequest(assertion: string, fields: Record<string, string> = {}): TokenRequestBody {
  return { grant_type: WAG_DRAFT_02_GRANT_TYPE, assertion, resource: RESOURCE, ...fields } as TokenRequestBody;
}

/** What the step fails with. */
async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
}

/** The response of the TokenEndpointError the step fails with. */
async function errorResponseOf(promise: Promise<unknown>): Promise<unknown> {
  const error = await failureOf(promise);
  return error instanceof TokenEndpointError ? error.response : error;
}

describe('redeemWagDraft02', () => {
  describe('Routing', () => {
    it('should leave a request of another grant to the next step', async () => {
      const { deps } = await providerDependencies();

      const response = await redeemWagDraft02(deps, { grant_type: 'authorization_code' } as TokenRequestBody, '');

      expect(response).toBeUndefined();
    });

    // The ID-JAG (typ oauth-id-jag+jwt) uses the same grant type: id-jag answers it.
    it('should leave a jwt-bearer assertion of another typ to the feature that answers jwt-bearer', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), {}, { typ: 'oauth-id-jag+jwt' });

      const response = await redeemWagDraft02(deps, wagRequest(assertion), '');

      expect(response).toBeUndefined();
    });

    it('should leave a jwt-bearer request without an assertion to the feature that answers jwt-bearer', async () => {
      const { deps } = await providerDependencies();

      const response = await redeemWagDraft02(deps, { grant_type: WAG_DRAFT_02_GRANT_TYPE } as TokenRequestBody, '');

      expect(response).toBeUndefined();
    });

    // WAG draft-02 §6.1: MUST reject an assertion whose typ header is not oauth-wag+jwt.
    it('should reject a jwt-bearer assertion of another typ when no other feature answers jwt-bearer', async () => {
      const { deps } = await providerDependencies();
      enabled.features = [wagDraft02];
      const assertion = await wag(await registerWidp(), {}, { typ: 'oauth-id-jag+jwt' });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toEqual({
        status: 400,
        body: { error: 'invalid_grant', error_description: 'The platform must act: the assertion typ must be oauth-wag+jwt' },
      });
    });

    it('should reject a jwt-bearer request without an assertion when no other feature answers jwt-bearer', async () => {
      const { deps } = await providerDependencies();
      enabled.features = [wagDraft02];

      const response = await errorResponseOf(
        redeemWagDraft02(deps, { grant_type: WAG_DRAFT_02_GRANT_TYPE } as TokenRequestBody, ''),
      );

      expect(response).toEqual({
        status: 400,
        body: { error: 'invalid_request', error_description: 'The platform must act: assertion is required' },
      });
    });

    // RFC 7515 §4.1.9: typ is compared without regard to case, with or without the application/ prefix.
    it('should answer an assertion whose typ is application/OAUTH-WAG+JWT', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), {}, { typ: 'application/OAUTH-WAG+JWT' });

      const response = await redeemWagDraft02(deps, wagRequest(assertion), '');

      expect(response!.status).toBe(200);
    });
  });

  describe('Access token', () => {
    // WAG draft-02 §5 / §4: a previously unseen Agent gets an access token; no client is registered for it.
    it('should issue a bearer access token for an Agent seen for the first time and store its record', async () => {
      const { deps, stores } = await providerDependencies();
      const assertion = await wag(await registerWidp());

      const response = await redeemWagDraft02(deps, wagRequest(assertion), '');

      const { access_token: accessToken, ...body } = response!.body as Record<string, unknown>;
      const record = await stores.accessTokenStore.get(accessToken as string);
      expect(response!.status).toBe(200);
      expect(response!.headers).toMatchObject({ 'Cache-Control': 'no-store' });
      expect(body).toEqual({ token_type: 'Bearer', expires_in: 360, scope: 'tickets:read comments:write' });
      expect(record).toEqual({
        sub: 'acme:agent/7f3d9as3',
        clientId: 'acme:agent/7f3d9as3',
        scope: ['tickets:read', 'comments:write'],
        expiresAt: NOW + 360,
        iat: NOW,
        nbf: NOW,
        audience: [RESOURCE],
        issuer: TEST_ISSUER,
        jti: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      });
      expect(decodeJwt(accessToken as string).payload).toEqual({
        iss: TEST_ISSUER,
        sub: 'acme:agent/7f3d9as3',
        client_id: 'acme:agent/7f3d9as3',
        aud: [RESOURCE],
        scope: 'tickets:read comments:write',
        iat: NOW,
        nbf: NOW,
        exp: NOW + 360,
        jti: record!.jti,
      });
    });

    // WAG draft-02 §4: records are associated with the Workload Identity Provider and sub, never sub alone.
    it('should name the same sub of two registrations as two Agents', async () => {
      const { deps } = await providerDependencies();
      const key = await registerWidp();
      const otherKey = await rs256Key('other-widp-key');
      wagDraft02Config.registrations.push({
        id: 'globex',
        issuer: 'https://globex.platform.example',
        jwks: { keys: [otherKey.publicJwk as Jwk] },
        permissions: () => ({ scopes: [], resources: [RESOURCE] }),
      });

      const first = await redeemWagDraft02(deps, wagRequest(await wag(key, { scope: undefined })), '');
      const second = await redeemWagDraft02(
        deps,
        wagRequest(await wag(otherKey, { iss: 'https://globex.platform.example', scope: undefined })),
        '',
      );

      const subjects = [first, second].map(
        (response) => decodeJwt((response!.body as { access_token: string }).access_token).payload['sub'],
      );
      expect(subjects).toEqual(['acme:agent/7f3d9as3', 'globex:agent/7f3d9as3']);
    });

    // WAG draft-02 §5: SHOULD NOT issue access tokens that outlive the assertion by a significant period.
    it('should use the configured lifetime when the assertion stays acceptable for longer', async () => {
      const { deps } = await providerDependencies({ options: { config: { issuer: TEST_ISSUER, accessTokenExpiresIn: 120 } } });
      const assertion = await wag(await registerWidp());

      const response = await redeemWagDraft02(deps, wagRequest(assertion), '');

      expect((response!.body as { expires_in: number }).expires_in).toBe(120);
    });

    // WAG draft-02 §5: MUST NOT issue refresh tokens for this grant.
    it('should issue neither a refresh token nor an ID Token, even for offline_access and openid', async () => {
      const { deps, db } = await providerDependencies();
      const key = await registerWidp({
        permissions: () => ({ scopes: ['openid', 'offline_access'], resources: [RESOURCE] }),
      });
      const assertion = await wag(key, { scope: 'openid offline_access' });

      const response = await redeemWagDraft02(deps, wagRequest(assertion), '');

      expect(Object.keys(response!.body as object).sort()).toEqual(['access_token', 'expires_in', 'scope', 'token_type']);
      expect(db.refreshTokens.size).toBe(0);
    });

    it('should issue an access token without a scope when neither the assertion nor the request names one', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { scope: undefined });

      const response = await redeemWagDraft02(deps, wagRequest(assertion), '');

      const { access_token: accessToken, ...body } = response!.body as Record<string, unknown>;
      expect(body).toEqual({ token_type: 'Bearer', expires_in: 360 });
      expect(decodeJwt(accessToken as string).payload).not.toHaveProperty('scope');
    });

    it('should issue an opaque access token when the provider is configured for it', async () => {
      const { deps, stores } = await providerDependencies({
        options: { config: { issuer: TEST_ISSUER, accessTokenFormat: 'opaque' } },
      });
      const assertion = await wag(await registerWidp());

      const response = await redeemWagDraft02(deps, wagRequest(assertion), '');

      const accessToken = (response!.body as { access_token: string }).access_token;
      expect(accessToken.split('.')).toHaveLength(1);
      expect((await stores.accessTokenStore.get(accessToken))!.sub).toBe('acme:agent/7f3d9as3');
    });

    // WAG draft-02 §9: rejecting a jti already accepted stays optional; this OP does not track it.
    it('should accept the same assertion again while it is valid', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp());

      const first = await redeemWagDraft02(deps, wagRequest(assertion), '');
      const second = await redeemWagDraft02(deps, wagRequest(assertion), '');

      expect([first!.status, second!.status]).toEqual([200, 200]);
    });
  });

  describe('Client authentication', () => {
    // WAG draft-02 §5: no meaning is attached to client_id, and no client registration per Agent is required.
    it('should ignore a client_id that is not registered', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp());

      const response = await redeemWagDraft02(deps, wagRequest(assertion, { client_id: 'not-registered' }), '');

      const accessToken = (response!.body as { access_token: string }).access_token;
      expect(decodeJwt(accessToken).payload['client_id']).toBe('acme:agent/7f3d9as3');
    });

    // RFC 7523 §3.1: client credentials that are present MUST be validated.
    it('should reject wrong client credentials with invalid_client', async () => {
      const { deps, db } = await providerDependencies();
      await registerClient(db, confidentialClient());
      const assertion = await wag(await registerWidp());

      const error = await failureOf(
        redeemWagDraft02(deps, wagRequest(assertion), basicAuthorization(CLIENT_ID, 'wrong-secret')),
      );

      expect(error).toMatchObject({ name: 'TokenError', error: 'invalid_client', statusCode: 401 });
    });

    it('should reject a client_secret of a client that is not registered with invalid_client', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp());

      const error = await failureOf(
        redeemWagDraft02(deps, wagRequest(assertion, { client_id: 'not-registered', client_secret: 'secret' }), ''),
      );

      expect(error).toMatchObject({ name: 'TokenError', error: 'invalid_client' });
    });

    it('should accept valid client credentials and still name the Agent in the token', async () => {
      const { deps, db } = await providerDependencies();
      await registerClient(db, confidentialClient());
      const assertion = await wag(await registerWidp());

      const response = await redeemWagDraft02(deps, wagRequest(assertion), basicAuthorization(CLIENT_ID, CLIENT_SECRET));

      const accessToken = (response!.body as { access_token: string }).access_token;
      expect(decodeJwt(accessToken).payload).toMatchObject({ sub: 'acme:agent/7f3d9as3', client_id: 'acme:agent/7f3d9as3' });
    });
  });

  describe('Registration', () => {
    // WAG draft-02 §6.1: MUST reject an assertion that matches no registration. §7: an administrator must act.
    it('should reject every assertion with invalid_grant while no Workload Identity Provider is registered', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await rs256Key('widp-key'));

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toEqual({
        status: 400,
        body: {
          error: 'invalid_grant',
          error_description:
            'An administrator of the authorization server must act: no Workload Identity Provider registration matches the assertion',
        },
      });
    });

    // WAG draft-02 §6.3: an assertion that lacks the named claim, or carries another value, does not match.
    it('should match the registration by the tenant claim when registrations share an issuer', async () => {
      const { deps } = await providerDependencies();
      const key = await registerWidp({ tenant: { claim: 'tenant', value: 'acme' } });
      wagDraft02Config.registrations.push({
        id: 'globex',
        issuer: WIDP,
        jwks: { keys: [key.publicJwk as Jwk] },
        tenant: { claim: 'tenant', value: 'globex' },
        permissions: () => ({ scopes: ['tickets:read', 'comments:write'], resources: [RESOURCE] }),
      });

      const matched = await redeemWagDraft02(deps, wagRequest(await wag(key, { tenant: 'globex' })), '');
      const unmatched = await errorResponseOf(redeemWagDraft02(deps, wagRequest(await wag(key)), ''));

      expect(decodeJwt((matched!.body as { access_token: string }).access_token).payload['sub']).toBe(
        'globex:agent/7f3d9as3',
      );
      expect(unmatched).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    // WAG draft-02 §6.1: an assertion can match at most one registration; a list that allows two is a configuration error.
    it('should fail as a server error when two registrations of one issuer could match the same assertion', async () => {
      const { deps } = await providerDependencies();
      const key = await registerWidp();
      wagDraft02Config.registrations.push({ ...wagDraft02Config.registrations[0]!, id: 'acme-again' });

      const error = await failureOf(redeemWagDraft02(deps, wagRequest(await wag(key)), ''));

      expect([error instanceof Error, error instanceof TokenEndpointError]).toEqual([true, false]);
    });
  });

  describe('Assertion', () => {
    // WAG draft-02 §6.1: the signature is verified only under a key of the matched registration.
    it('should reject an assertion signed with a key that is not registered for its issuer', async () => {
      const { deps } = await providerDependencies();
      await registerWidp();
      const assertion = await wag(await rs256Key('attacker-key'), {}, { kid: 'widp-key' });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toEqual({
        status: 400,
        body: {
          error: 'invalid_grant',
          error_description:
            'The platform must act: the assertion signature cannot be verified with the keys registered for its issuer',
        },
      });
    });

    // WAG draft-02 §6.1 / RFC 8725 §3.10: never key material or key locations carried in the assertion.
    it('should reject an assertion that carries its own key', async () => {
      const { deps } = await providerDependencies();
      await registerWidp();
      const attacker = await rs256Key('attacker-key');
      const assertion = await wag(attacker, {}, { jwk: attacker.publicJwk });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    // WAG draft-02 §5.1: an Authorization Server MUST accept its issuer identifier as the audience; it MAY accept its token endpoint URL.
    it('should accept the token endpoint URL as the audience', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { aud: `${TEST_ISSUER}/token` });

      const response = await redeemWagDraft02(deps, wagRequest(assertion), '');

      expect(response!.status).toBe(200);
    });

    it('should reject an assertion for another authorization server', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { aud: 'https://other-as.example' });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    it('should reject an assertion with more than one audience', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { aud: [TEST_ISSUER, RESOURCE] });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    it('should reject an expired assertion', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { iat: NOW - 400, exp: NOW - 100 });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toEqual({
        status: 400,
        body: { error: 'invalid_grant', error_description: 'The platform must act: the assertion has expired' },
      });
    });

    // WAG draft-02 §5.1: exp, iat, jti REQUIRED.
    it('should reject an assertion without jti', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { jti: undefined });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });
  });

  describe('Permissions', () => {
    // WAG draft-02 §5.1 / §10: nickname is for display only and never an input to authorization.
    it('should hand the policy the claims of the assertion without the nickname', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp());

      await redeemWagDraft02(deps, wagRequest(assertion), '');

      expect(policyCalls).toEqual([
        {
          iss: WIDP,
          sub: 'agent/7f3d9as3',
          roles: ['databases-team'],
          aud: TEST_ISSUER,
          exp: NOW + 300,
          iat: NOW,
          jti: '7d0f5a2b-93c8-4f0e-9c33-1b6a0e6d5f10',
          scope: 'tickets:read comments:write',
        },
      ]);
    });

    it('should issue the same token whatever the nickname is', async () => {
      const { deps } = await providerDependencies();
      const key = await registerWidp();

      const withNickname = await redeemWagDraft02(deps, wagRequest(await wag(key, { nickname: 'admin' })), '');
      const withoutNickname = await redeemWagDraft02(deps, wagRequest(await wag(key, { nickname: undefined })), '');

      const payloads = [withNickname, withoutNickname].map((response) => {
        const { jti: _jti, ...payload } = decodeJwt((response!.body as { access_token: string }).access_token).payload;
        return payload;
      });
      expect(payloads[0]).toEqual(payloads[1]);
      expect(payloads[0]).not.toHaveProperty('nickname');
    });

    // WAG draft-02 §5: MAY refuse a request that lacks resource with invalid_target.
    it('should reject a request without a resource with invalid_target', async () => {
      const { deps } = await providerDependencies();
      const { resource: _resource, ...request } = wagRequest(await wag(await registerWidp()));

      const response = await errorResponseOf(redeemWagDraft02(deps, request as TokenRequestBody, ''));

      expect(response).toEqual({
        status: 400,
        body: { error: 'invalid_target', error_description: 'The platform must act: the resource parameter is required' },
      });
    });

    // WAG draft-02 §7: a missing permission yields invalid_target where a specific resource is refused.
    it('should reject a resource the policy does not permit with invalid_target', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp());

      const response = await errorResponseOf(
        redeemWagDraft02(deps, wagRequest(assertion, { resource: 'https://logs.saas.example' }), ''),
      );

      expect(response).toEqual({
        status: 400,
        body: {
          error: 'invalid_target',
          error_description:
            'An administrator of the authorization server must act: the agent holds no permission for the requested resource',
        },
      });
    });

    // WAG draft-02 §7: a missing permission yields invalid_scope where a specific scope is refused.
    it('should reject a scope the policy does not permit with invalid_scope', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { scope: 'tickets:read tickets:delete' });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toEqual({
        status: 400,
        body: {
          error: 'invalid_scope',
          error_description:
            'An administrator of the authorization server must act: the agent holds no permission for the requested scope: tickets:delete',
        },
      });
    });

    it('should reject an Agent whose claims map to no permission', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { roles: ['interns'] });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_target' } });
    });

    it('should narrow the asserted scopes to the scope parameter', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp());

      const response = await redeemWagDraft02(deps, wagRequest(assertion, { scope: 'tickets:read' }), '');

      expect((response!.body as { scope: string }).scope).toBe('tickets:read');
    });

    it('should reject a scope parameter the assertion does not assert with invalid_scope', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await registerWidp(), { scope: 'tickets:read' });

      const response = await errorResponseOf(
        redeemWagDraft02(deps, wagRequest(assertion, { scope: 'comments:write' }), ''),
      );

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_scope' } });
    });
  });

  describe('Error responses', () => {
    // WAG draft-02 §7: SHOULD include a link in error_uri when an action can be taken.
    it('should put the link for the administrator in error_uri when it is configured', async () => {
      const { deps } = await providerDependencies();
      wagDraft02Config.errorUris = { administrator: 'https://op.example.com/docs/wag-registrations' };
      const assertion = await wag(await rs256Key('widp-key'));

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toMatchObject({
        status: 400,
        body: { error: 'invalid_grant', error_uri: 'https://op.example.com/docs/wag-registrations' },
      });
    });

    it('should put the link for the platform in error_uri when the assertion is invalid', async () => {
      const { deps } = await providerDependencies();
      wagDraft02Config.errorUris = {
        administrator: 'https://op.example.com/docs/wag-registrations',
        platform: 'https://op.example.com/docs/wag-assertions',
      };
      const assertion = await wag(await registerWidp(), { aud: 'https://other-as.example' });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''));

      expect(response).toMatchObject({ body: { error_uri: 'https://op.example.com/docs/wag-assertions' } });
    });

    it('should leave error_uri out by default', async () => {
      const { deps } = await providerDependencies();
      const assertion = await wag(await rs256Key('widp-key'));

      const response = (await errorResponseOf(redeemWagDraft02(deps, wagRequest(assertion), ''))) as {
        body: Record<string, unknown>;
      };

      expect(response.body).not.toHaveProperty('error_uri');
    });
  });
});
