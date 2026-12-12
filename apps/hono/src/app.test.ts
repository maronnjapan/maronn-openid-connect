import { afterEach, describe, expect, it } from 'vitest';
import { createServerApp } from './app.js';
import { wagDraft02Config } from './oidc-provider/features/wag-draft-02/config.js';
import { rs256Key } from './test-support/keys.js';
import { signWag, WAG_RESOURCE, WAG_WIDP } from './test-support/wag-draft-02.js';

const ISSUER = 'https://op.app.example.com';

describe('createServerApp', () => {
  // createServerApp writes the registrations of WAG_DRAFT_02_REGISTRATIONS_JSON into the module of the feature.
  afterEach(() => {
    wagDraft02Config.registrations = [];
  });

  it('should answer the health check', async () => {
    const app = await createServerApp({ ISSUER });

    const response = await app.request('/health');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  // OIDC Discovery 1.0 §3: issuer is the ISSUER the app answers as.
  it('should publish the discovery document of the ISSUER', async () => {
    const app = await createServerApp({ ISSUER });

    const response = await app.request('/.well-known/openid-configuration');
    const metadata = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect({ issuer: metadata['issuer'], token_endpoint: metadata['token_endpoint'] }).toEqual({
      issuer: ISSUER,
      token_endpoint: `${ISSUER}/token`,
    });
  });

  // WAG draft-02 §5, §6: an Agent of a Workload Identity Provider of WAG_DRAFT_02_REGISTRATIONS_JSON gets what the policy grants.
  it('should redeem the Workload Authorization Grants of the providers of WAG_DRAFT_02_REGISTRATIONS_JSON', async () => {
    const key = await rs256Key('widp-key');
    const app = await createServerApp({
      ISSUER,
      WAG_DRAFT_02_REGISTRATIONS_JSON: JSON.stringify([
        {
          id: 'acme-platform',
          issuer: WAG_WIDP,
          jwks: { keys: [key.publicJwk] },
          permissions: { scopes: ['tickets:read', 'comments:write'], resources: [WAG_RESOURCE] },
        },
      ]),
    });
    const now = Math.floor(Date.now() / 1000);
    const assertion = await signWag(key, { aud: ISSUER, iat: now, exp: now + 300 });

    const response = await app.request('/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion, resource: WAG_RESOURCE }),
    });
    const body = (await response.json()) as Record<string, unknown>;
    const claims = JSON.parse(Buffer.from(String(body['access_token']).split('.')[1] ?? '', 'base64url').toString()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect({ scope: body['scope'], refresh_token: body['refresh_token'] }).toEqual({ scope: 'tickets:read comments:write', refresh_token: undefined });
    expect({ sub: claims['sub'], aud: claims['aud'] }).toEqual({ sub: 'acme-platform:agent/7f3d9as3', aud: [WAG_RESOURCE] });
  });

  it('should accept no Workload Authorization Grant without WAG_DRAFT_02_REGISTRATIONS_JSON', async () => {
    const key = await rs256Key('widp-key');
    const app = await createServerApp({ ISSUER });
    const now = Math.floor(Date.now() / 1000);
    const assertion = await signWag(key, { aud: ISSUER, iat: now, exp: now + 300 });

    const response = await app.request('/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion, resource: WAG_RESOURCE }),
    });

    expect(response.status).toBe(400);
    expect(((await response.json()) as Record<string, unknown>)['error']).toBe('invalid_grant');
  });

  it('should have no operator routes without APP_OPERATOR_TOKEN', async () => {
    const app = await createServerApp({ ISSUER });

    const response = await app.request('/operator/clients/e2e-client/keys', { method: 'DELETE' });

    expect(response.status).toBe(404);
  });

  it('should serve the operator routes behind APP_OPERATOR_TOKEN', async () => {
    const app = await createServerApp({ ISSUER, APP_OPERATOR_TOKEN: 'operator-token' });

    const withoutToken = await app.request('/operator/clients/e2e-client/keys', { method: 'DELETE' });
    const withToken = await app.request('/operator/clients/e2e-client/keys', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer operator-token' },
    });

    expect([withoutToken.status, withToken.status]).toEqual([401, 204]);
  });

  // OIDC Core 1.0 §10.1.1: the operator rotates the OP's signing key while the app runs.
  it('should rotate the signing key behind APP_OPERATOR_TOKEN', async () => {
    const app = await createServerApp({ ISSUER, APP_OPERATOR_TOKEN: 'operator-token' });

    const withoutToken = await app.request('/operator/signing-keys/rotate', { method: 'POST' });
    const withToken = await app.request('/operator/signing-keys/rotate', {
      method: 'POST',
      headers: { Authorization: 'Bearer operator-token' },
    });

    expect([withoutToken.status, withToken.status]).toEqual([401, 200]);
    expect(await withToken.json()).toEqual({
      kid: 'app-hono-rs256-key-rotated-1',
      kids: ['app-hono-rs256-key-rotated-1', 'app-hono-rs256-key'],
    });
  });
});
