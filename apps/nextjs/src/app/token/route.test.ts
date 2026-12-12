import { signJwt, type Jwk } from '@maronn-openid-connect/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TEST_ISSUER, formPost } from '../../test-support/context';
import { decodeJwt } from '../../test-support/jwt';
import { rs256Key } from '../../test-support/keys';
import { createDatabase, registerClient } from '../_oidc-provider/db';
import { wagDraft02Config } from '../_oidc-provider/features/wag-draft-02/config';
import { stores } from '../_oidc-provider/provider';
import { POST } from './route';

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file. The tests below cover the
// (feature: wag-draft-02) blocks of the route, which answer before client
// authentication and right after it; the steps of the other grants are tested
// in apps/hono, whose step files are the same.

const JWT_BEARER = 'urn:ietf:params:oauth:grant-type:jwt-bearer';
const WIDP = 'https://acme.agents.platform.example';
const RESOURCE = 'https://tickets.saas.example';
const CLIENT_ID = 'token-route-client';
const CLIENT_SECRET = 'token-route-secret';
const wagDefaults = { ...wagDraft02Config };

beforeAll(async () => {
  await registerClient(createDatabase(), {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUris: [],
    tokenEndpointAuthMethods: ['client_secret_basic'],
  });
});

afterEach(() => {
  Object.assign(wagDraft02Config, wagDefaults);
});

/** Register the Workload Identity Provider and return an assertion it signed for one Agent (WAG draft-02 §5.1). */
async function wagOf(claims: Record<string, unknown> = {}, typ = 'oauth-wag+jwt'): Promise<string> {
  const key = await rs256Key('widp-key');
  wagDraft02Config.registrations = [
    {
      id: 'acme',
      issuer: WIDP,
      jwks: { keys: [{ ...(key.publicJwk as Jwk), kid: key.keyId }] },
      permissions: () => ({ scopes: ['tickets:read'], resources: [RESOURCE] }),
    },
  ];
  const now = Math.floor(Date.now() / 1000);
  return signJwt(
    { alg: 'RS256', kid: key.keyId, typ },
    {
      iss: WIDP,
      sub: 'agent/7f3d9as3',
      nickname: 'Database Migration helper',
      aud: TEST_ISSUER,
      exp: now + 300,
      iat: now,
      jti: crypto.randomUUID(),
      scope: 'tickets:read',
      ...claims,
    },
    key.privateKey,
  );
}

describe('POST /token', () => {
  // WAG draft-02 §5: the wag-draft-02 feature answers the jwt-bearer grant of a Workload
  // Authorization Grant before client authentication, and right after it for a request that
  // presents client credentials.
  describe('jwt-bearer grant of a Workload Authorization Grant (wag-draft-02)', () => {
    // WAG draft-02 §5: the Agent MAY make the token request without client authentication.
    it('should answer an access token for the Agent to a request without client authentication', async () => {
      const assertion = await wagOf();

      const response = await POST(formPost('/token', { grant_type: JWT_BEARER, assertion, resource: RESOURCE }));
      const { access_token: accessToken, expires_in: expiresIn, ...body } = (await response.json()) as {
        access_token: string;
        expires_in: number;
      };

      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      // WAG draft-02 §5: no refresh token, and a token that does not outlive the assertion.
      expect(body).toEqual({ token_type: 'Bearer', scope: 'tickets:read' });
      expect(expiresIn).toBeLessThanOrEqual(360);
      expect(decodeJwt(accessToken).payload).toMatchObject({
        iss: TEST_ISSUER,
        sub: 'acme:agent/7f3d9as3',
        client_id: 'acme:agent/7f3d9as3',
        aud: [RESOURCE],
        scope: 'tickets:read',
      });
      expect(decodeJwt(accessToken).payload).not.toHaveProperty('nickname');
      expect(await stores.accessTokenStore.get(accessToken)).toMatchObject({
        sub: 'acme:agent/7f3d9as3',
        clientId: 'acme:agent/7f3d9as3',
        audience: [RESOURCE],
      });
    });

    // WAG draft-02 §6.1 / §7: an assertion that matches no registration is rejected; an administrator must act.
    it('should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered', async () => {
      const assertion = await wagOf({ iss: 'https://unknown.platform.example' });

      const response = await POST(formPost('/token', { grant_type: JWT_BEARER, assertion, resource: RESOURCE }));

      expect(response.status).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({
        error: 'invalid_grant',
        error_description:
          'An administrator of the authorization server must act: no Workload Identity Provider registration matches the assertion',
      });
    });

    // WAG draft-02 §5 / §7: a request that lacks resource is refused with invalid_target.
    it('should answer invalid_target to a request without a resource', async () => {
      const assertion = await wagOf();

      const response = await POST(formPost('/token', { grant_type: JWT_BEARER, assertion }));

      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_target');
    });

    // RFC 7523 §3.1: client credentials that are present MUST be validated.
    it('should answer 401 invalid_client to a Workload Authorization Grant sent with credentials of an unknown client', async () => {
      const assertion = await wagOf();

      const response = await POST(
        formPost(
          '/token',
          { grant_type: JWT_BEARER, assertion, resource: RESOURCE },
          { Authorization: `Basic ${btoa('token-route-unknown-client:secret')}` },
        ),
      );

      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    });

    // WAG draft-02 §4 / §5: the token names the Agent, not the client that authenticated. The grant types the
    // client registered are not consulted: no client is registered per Agent.
    it('should answer an access token for the Agent to a Workload Authorization Grant sent with valid client credentials', async () => {
      const assertion = await wagOf();

      const response = await POST(
        formPost(
          '/token',
          { grant_type: JWT_BEARER, assertion, resource: RESOURCE },
          { Authorization: `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}` },
        ),
      );
      const { access_token: accessToken, token_type: tokenType } = (await response.json()) as {
        access_token: string;
        token_type: string;
      };

      expect(response.status).toBe(200);
      expect(tokenType).toBe('Bearer');
      expect(decodeJwt(accessToken).payload).toMatchObject({ sub: 'acme:agent/7f3d9as3', client_id: 'acme:agent/7f3d9as3' });
    });

    it('should answer 401 invalid_client to a Workload Authorization Grant sent with a wrong client secret', async () => {
      const assertion = await wagOf();

      const response = await POST(
        formPost(
          '/token',
          { grant_type: JWT_BEARER, assertion, resource: RESOURCE },
          { Authorization: `Basic ${btoa(`${CLIENT_ID}:wrong-secret`)}` },
        ),
      );

      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    });

    // The ID-JAG uses the same grant type: its assertion goes on to client authentication and the id-jag feature.
    it('should leave a jwt-bearer assertion of another typ to client authentication and the id-jag feature', async () => {
      const assertion = await wagOf({}, 'oauth-id-jag+jwt');

      const response = await POST(formPost('/token', { grant_type: JWT_BEARER, assertion, resource: RESOURCE }));

      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    });
  });
});
