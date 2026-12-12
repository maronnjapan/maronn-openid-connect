import type { Jwk } from '@maronn-openid-connect/core';
import { WAG_DRAFT_02_GRANT_TYPE } from '@maronn-openid-connect/experimental/wag-draft-02';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies, TEST_ISSUER } from '../../../test-support/context.js';
import { decodeJwt } from '../../../test-support/extensions.js';
import { rs256Key } from '../../../test-support/keys.js';
import {
  WAG_NOW,
  WAG_RESOURCE,
  WAG_WIDP,
  errorResponseOf,
  failureOf,
  registerWagWidp,
  signWag,
  wagPolicyCalls,
  wagTokenRequest,
} from '../../../test-support/wag-draft-02.js';
import { TokenEndpointError, type TokenRequestBody } from '../../endpoints/token/response.js';
import type { Feature } from '../feature.js';
import { wagDraft02Config } from './config.js';
import { wagDraft02 } from './feature.js';
import { redeemPresentedWagDraft02 } from './redemption.js';

/**
 * The features of the provider the function reads (features/enabled.ts): those
 * of this app (id-jag among them) unless a test sets its own list.
 */
const enabled = vi.hoisted(() => ({ features: undefined as readonly Feature[] | undefined }));
vi.mock('../enabled.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../enabled.js')>();
  return {
    get features() {
      return enabled.features ?? actual.features;
    },
  };
});

const defaults = { ...wagDraft02Config };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(WAG_NOW * 1000);
});

afterEach(() => {
  Object.assign(wagDraft02Config, defaults);
  enabled.features = undefined;
  vi.useRealTimers();
});

describe('redeemPresentedWagDraft02', () => {
  describe('Routing', () => {
    // The ID-JAG (typ oauth-id-jag+jwt) uses the same grant type: id-jag answers it.
    it('should leave a jwt-bearer assertion of another typ to the feature that answers jwt-bearer', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), {}, { typ: 'oauth-id-jag+jwt' });

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect(response).toBeUndefined();
    });

    it('should leave a jwt-bearer request without an assertion to the feature that answers jwt-bearer', async () => {
      const { deps } = await providerDependencies();

      const response = await redeemPresentedWagDraft02(deps, { grant_type: WAG_DRAFT_02_GRANT_TYPE } as TokenRequestBody);

      expect(response).toBeUndefined();
    });

    // WAG draft-02 §6.1: MUST reject an assertion whose typ header is not oauth-wag+jwt.
    it('should reject a jwt-bearer assertion of another typ when no other feature answers jwt-bearer', async () => {
      const { deps } = await providerDependencies();
      enabled.features = [wagDraft02];
      const assertion = await signWag(await registerWagWidp(), {}, { typ: 'oauth-id-jag+jwt' });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toEqual({
        status: 400,
        body: { error: 'invalid_grant', error_description: 'The platform must act: the assertion typ must be oauth-wag+jwt' },
      });
    });

    it('should reject a jwt-bearer request without an assertion when no other feature answers jwt-bearer', async () => {
      const { deps } = await providerDependencies();
      enabled.features = [wagDraft02];

      const response = await errorResponseOf(
        redeemPresentedWagDraft02(deps, { grant_type: WAG_DRAFT_02_GRANT_TYPE } as TokenRequestBody),
      );

      expect(response).toEqual({
        status: 400,
        body: { error: 'invalid_request', error_description: 'The platform must act: assertion is required' },
      });
    });

    // RFC 7515 §4.1.9: typ is compared without regard to case, with or without the application/ prefix.
    it('should answer an assertion whose typ is application/OAUTH-WAG+JWT', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), {}, { typ: 'application/OAUTH-WAG+JWT' });

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect(response!.status).toBe(200);
    });
  });

  describe('Access token', () => {
    // WAG draft-02 §5 / §4: a previously unseen Agent gets an access token; no client is registered for it.
    it('should issue a bearer access token for an Agent seen for the first time and store its record', async () => {
      const { deps, stores } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      const { access_token: accessToken, ...body } = response!.body as Record<string, unknown>;
      const record = await stores.accessTokenStore.get(accessToken as string);
      expect(response!.status).toBe(200);
      expect(response!.headers).toMatchObject({ 'Cache-Control': 'no-store' });
      expect(body).toEqual({ token_type: 'Bearer', expires_in: 360, scope: 'tickets:read comments:write' });
      expect(record).toEqual({
        sub: 'acme:agent/7f3d9as3',
        clientId: 'acme:agent/7f3d9as3',
        scope: ['tickets:read', 'comments:write'],
        expiresAt: WAG_NOW + 360,
        iat: WAG_NOW,
        nbf: WAG_NOW,
        audience: [WAG_RESOURCE],
        issuer: TEST_ISSUER,
        jti: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      });
      expect(decodeJwt(accessToken as string).payload).toEqual({
        iss: TEST_ISSUER,
        sub: 'acme:agent/7f3d9as3',
        client_id: 'acme:agent/7f3d9as3',
        aud: [WAG_RESOURCE],
        scope: 'tickets:read comments:write',
        iat: WAG_NOW,
        nbf: WAG_NOW,
        exp: WAG_NOW + 360,
        jti: record!.jti,
      });
    });

    // WAG draft-02 §4: records are associated with the Workload Identity Provider and sub, never sub alone.
    it('should name the same sub of two registrations as two Agents', async () => {
      const { deps } = await providerDependencies();
      const key = await registerWagWidp();
      const otherKey = await rs256Key('other-widp-key');
      wagDraft02Config.registrations.push({
        id: 'globex',
        issuer: 'https://globex.platform.example',
        jwks: { keys: [otherKey.publicJwk as Jwk] },
        permissions: () => ({ scopes: [], resources: [WAG_RESOURCE] }),
      });

      const first = await redeemPresentedWagDraft02(deps, wagTokenRequest(await signWag(key, { scope: undefined })));
      const second = await redeemPresentedWagDraft02(
        deps,
        wagTokenRequest(await signWag(otherKey, { iss: 'https://globex.platform.example', scope: undefined })),
      );

      const subjects = [first, second].map(
        (response) => decodeJwt((response!.body as { access_token: string }).access_token).payload['sub'],
      );
      expect(subjects).toEqual(['acme:agent/7f3d9as3', 'globex:agent/7f3d9as3']);
    });

    // WAG draft-02 §5: SHOULD NOT issue access tokens that outlive the assertion by a significant period.
    it('should use the configured lifetime when the assertion stays acceptable for longer', async () => {
      const { deps } = await providerDependencies({ options: { config: { issuer: TEST_ISSUER, accessTokenExpiresIn: 120 } } });
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect((response!.body as { expires_in: number }).expires_in).toBe(120);
    });

    // WAG draft-02 §5: MUST NOT issue refresh tokens for this grant.
    it('should issue neither a refresh token nor an ID Token, even for offline_access and openid', async () => {
      const { deps, db } = await providerDependencies();
      const key = await registerWagWidp({
        permissions: () => ({ scopes: ['openid', 'offline_access'], resources: [WAG_RESOURCE] }),
      });
      const assertion = await signWag(key, { scope: 'openid offline_access' });

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect(Object.keys(response!.body as object).sort()).toEqual(['access_token', 'expires_in', 'scope', 'token_type']);
      expect(db.refreshTokens.size).toBe(0);
    });

    it('should issue an access token without a scope when neither the assertion nor the request names one', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), { scope: undefined });

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      const { access_token: accessToken, ...body } = response!.body as Record<string, unknown>;
      expect(body).toEqual({ token_type: 'Bearer', expires_in: 360 });
      expect(decodeJwt(accessToken as string).payload).not.toHaveProperty('scope');
    });

    it('should issue an opaque access token when the provider is configured for it', async () => {
      const { deps, stores } = await providerDependencies({
        options: { config: { issuer: TEST_ISSUER, accessTokenFormat: 'opaque' } },
      });
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      const accessToken = (response!.body as { access_token: string }).access_token;
      expect(accessToken.split('.')).toHaveLength(1);
      expect((await stores.accessTokenStore.get(accessToken))!.sub).toBe('acme:agent/7f3d9as3');
    });

    // WAG draft-02 §9: rejecting a jti already accepted stays optional; this OP does not track it.
    it('should accept the same assertion again while it is valid', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const first = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));
      const second = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect([first!.status, second!.status]).toEqual([200, 200]);
    });
  });

  // requireConfidentialClients rejects a registered public client where clients are authenticated
  // (client-auth.ts). The grant names no registered client, so the redemption does not read the setting.
  describe('when only confidential clients are supported', () => {
    it('should still redeem a Workload Authorization Grant', async () => {
      const { deps } = await providerDependencies({ options: { config: { requireConfidentialClients: true } } });
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect(response!.status).toBe(200);
      expect(response!.body).toMatchObject({ token_type: 'Bearer' });
    });
  });

  // FAPI 2.0 Security Profile §5.3.2.1: "shall only issue sender-constrained access tokens".
  // The access token of a Workload Authorization Grant is always a Bearer token.
  describe('when only sender-constrained access tokens are issued', () => {
    const REQUIRED = { options: { config: { requireSenderConstrainedAccessTokens: true } } };
    const REFUSED = {
      status: 400,
      body: {
        error: 'invalid_request',
        error_description:
          'An administrator of the authorization server must act: this authorization server issues only sender-constrained access tokens, and the access token of a Workload Authorization Grant is a Bearer token',
      },
    };

    it('should reject a valid Workload Authorization Grant with invalid_request and call no policy', async () => {
      const { deps } = await providerDependencies(REQUIRED);
      const assertion = await signWag(await registerWagWidp());

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject(REFUSED);
      expect(wagPolicyCalls).toEqual([]);
    });

    // The grant is refused before the assertion is verified: one of an issuer that is not registered gets the same answer.
    it('should give the same answer to an assertion that no registration matches', async () => {
      const { deps } = await providerDependencies(REQUIRED);
      const assertion = await signWag(await rs256Key('widp-key'));

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject(REFUSED);
    });

    // WAG draft-02 §7: SHOULD include a link in error_uri when an action can be taken.
    it('should put the link for the administrator in error_uri when it is configured', async () => {
      const { deps } = await providerDependencies(REQUIRED);
      wagDraft02Config.errorUris = { administrator: 'https://op.example.com/docs/wag-registrations' };
      const assertion = await signWag(await registerWagWidp());

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject({ body: { error_uri: 'https://op.example.com/docs/wag-registrations' } });
    });

    // An ID-JAG goes on to the blocks after client authentication, which decide and require its binding.
    it('should still leave a jwt-bearer assertion of another typ to the feature that answers jwt-bearer', async () => {
      const { deps } = await providerDependencies(REQUIRED);
      const assertion = await signWag(await registerWagWidp(), {}, { typ: 'oauth-id-jag+jwt' });

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect(response).toBeUndefined();
    });
  });

  describe('Registration', () => {
    // WAG draft-02 §6.1: MUST reject an assertion that matches no registration. §7: an administrator must act.
    it('should reject every assertion with invalid_grant while no Workload Identity Provider is registered', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await rs256Key('widp-key'));

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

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
      const key = await registerWagWidp({ tenant: { claim: 'tenant', value: 'acme' } });
      wagDraft02Config.registrations.push({
        id: 'globex',
        issuer: WAG_WIDP,
        jwks: { keys: [key.publicJwk as Jwk] },
        tenant: { claim: 'tenant', value: 'globex' },
        permissions: () => ({ scopes: ['tickets:read', 'comments:write'], resources: [WAG_RESOURCE] }),
      });

      const matched = await redeemPresentedWagDraft02(deps, wagTokenRequest(await signWag(key, { tenant: 'globex' })));
      const unmatched = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(await signWag(key))));

      expect(decodeJwt((matched!.body as { access_token: string }).access_token).payload['sub']).toBe(
        'globex:agent/7f3d9as3',
      );
      expect(unmatched).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    // WAG draft-02 §6.1: an assertion can match at most one registration; a list that allows two is a configuration error.
    it('should fail as a server error when two registrations of one issuer could match the same assertion', async () => {
      const { deps } = await providerDependencies();
      const key = await registerWagWidp();
      wagDraft02Config.registrations.push({ ...wagDraft02Config.registrations[0]!, id: 'acme-again' });

      const error = await failureOf(redeemPresentedWagDraft02(deps, wagTokenRequest(await signWag(key))));

      expect([error instanceof Error, error instanceof TokenEndpointError]).toEqual([true, false]);
    });
  });

  describe('Assertion', () => {
    // WAG draft-02 §6.1: the signature is verified only under a key of the matched registration.
    it('should reject an assertion signed with a key that is not registered for its issuer', async () => {
      const { deps } = await providerDependencies();
      await registerWagWidp();
      const assertion = await signWag(await rs256Key('attacker-key'), {}, { kid: 'widp-key' });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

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
      await registerWagWidp();
      const attacker = await rs256Key('attacker-key');
      const assertion = await signWag(attacker, {}, { jwk: attacker.publicJwk });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    // WAG draft-02 §5.1: an Authorization Server MUST accept its issuer identifier as the audience; it MAY accept its token endpoint URL.
    it('should accept the token endpoint URL as the audience', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), { aud: `${TEST_ISSUER}/token` });

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect(response!.status).toBe(200);
    });

    it('should reject an assertion for another authorization server', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), { aud: 'https://other-as.example' });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    it('should reject an assertion with more than one audience', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), { aud: [TEST_ISSUER, WAG_RESOURCE] });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    it('should reject an expired assertion', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), { iat: WAG_NOW - 400, exp: WAG_NOW - 100 });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toEqual({
        status: 400,
        body: { error: 'invalid_grant', error_description: 'The platform must act: the assertion has expired' },
      });
    });

    // WAG draft-02 §5.1: exp, iat, jti REQUIRED.
    it('should reject an assertion without jti', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), { jti: undefined });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });
  });

  describe('Permissions', () => {
    // WAG draft-02 §5.1 / §10: nickname is for display only and never an input to authorization.
    it('should hand the policy the claims of the assertion without the nickname', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion));

      expect(wagPolicyCalls).toEqual([
        {
          iss: WAG_WIDP,
          sub: 'agent/7f3d9as3',
          roles: ['databases-team'],
          aud: TEST_ISSUER,
          exp: WAG_NOW + 300,
          iat: WAG_NOW,
          jti: '7d0f5a2b-93c8-4f0e-9c33-1b6a0e6d5f10',
          scope: 'tickets:read comments:write',
        },
      ]);
    });

    it('should issue the same token whatever the nickname is', async () => {
      const { deps } = await providerDependencies();
      const key = await registerWagWidp();

      const withNickname = await redeemPresentedWagDraft02(deps, wagTokenRequest(await signWag(key, { nickname: 'admin' })));
      const withoutNickname = await redeemPresentedWagDraft02(deps, wagTokenRequest(await signWag(key, { nickname: undefined })));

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
      const { resource: _resource, ...request } = wagTokenRequest(await signWag(await registerWagWidp()));

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, request as TokenRequestBody));

      expect(response).toEqual({
        status: 400,
        body: { error: 'invalid_target', error_description: 'The platform must act: the resource parameter is required' },
      });
    });

    // WAG draft-02 §7: a missing permission yields invalid_target where a specific resource is refused.
    it('should reject a resource the policy does not permit with invalid_target', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const response = await errorResponseOf(
        redeemPresentedWagDraft02(deps, wagTokenRequest(assertion, { resource: 'https://logs.saas.example' })),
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
      const assertion = await signWag(await registerWagWidp(), { scope: 'tickets:read tickets:delete' });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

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
      const assertion = await signWag(await registerWagWidp(), { roles: ['interns'] });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_target' } });
    });

    it('should narrow the asserted scopes to the scope parameter', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemPresentedWagDraft02(deps, wagTokenRequest(assertion, { scope: 'tickets:read' }));

      expect((response!.body as { scope: string }).scope).toBe('tickets:read');
    });

    it('should reject a scope parameter the assertion does not assert with invalid_scope', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), { scope: 'tickets:read' });

      const response = await errorResponseOf(
        redeemPresentedWagDraft02(deps, wagTokenRequest(assertion, { scope: 'comments:write' })),
      );

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_scope' } });
    });
  });

  describe('Error responses', () => {
    // WAG draft-02 §7: SHOULD include a link in error_uri when an action can be taken.
    it('should put the link for the administrator in error_uri when it is configured', async () => {
      const { deps } = await providerDependencies();
      wagDraft02Config.errorUris = { administrator: 'https://op.example.com/docs/wag-registrations' };
      const assertion = await signWag(await rs256Key('widp-key'));

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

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
      const assertion = await signWag(await registerWagWidp(), { aud: 'https://other-as.example' });

      const response = await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)));

      expect(response).toMatchObject({ body: { error_uri: 'https://op.example.com/docs/wag-assertions' } });
    });

    it('should leave error_uri out by default', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await rs256Key('widp-key'));

      const response = (await errorResponseOf(redeemPresentedWagDraft02(deps, wagTokenRequest(assertion)))) as {
        body: Record<string, unknown>;
      };

      expect(response.body).not.toHaveProperty('error_uri');
    });
  });
});
