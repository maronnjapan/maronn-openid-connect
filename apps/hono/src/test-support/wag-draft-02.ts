/**
 * What the tests of the wag-draft-02 feature share: a registered Workload
 * Identity Provider, the Workload Authorization Grant it issues and the token
 * request that presents it (draft-carleton-workload-authz-grant-02).
 */
import type { Jwk, SigningKey } from '../oidc-provider/core/index.js';
import { WAG_DRAFT_02_GRANT_TYPE, type WagDraft02Claims } from '@maronn-openid-connect/experimental/wag-draft-02';
import { TokenEndpointError, type TokenRequestBody } from '../oidc-provider/endpoints/token/response.js';
import { wagDraft02Config, type WagDraft02RegistrationConfig } from '../oidc-provider/features/wag-draft-02/config.js';
import { TEST_ISSUER } from './context.js';
import { signTestJwt } from './extensions.js';
import { rs256Key } from './keys.js';

/** 2026-01-01T00:00:00Z: the tests of the feature run on this clock. */
export const WAG_NOW = Date.UTC(2026, 0, 1) / 1000;
/** The Workload Identity Provider of the platform, and the resource server of the example of draft-02 §5.1. */
export const WAG_WIDP = 'https://acme.agents.platform.example';
export const WAG_RESOURCE = 'https://tickets.saas.example';

/** What the policy of the registration was asked with. */
export const wagPolicyCalls: WagDraft02Claims[] = [];

/**
 * Register the Workload Identity Provider with its keys inline (never a
 * jwksUri: no network). Its policy maps the databases-team role to the ticket
 * tracker, as in draft-02 §6.2.1.
 */
export async function registerWagWidp(overrides: Partial<WagDraft02RegistrationConfig> = {}): Promise<SigningKey> {
  const key = await rs256Key('widp-key');
  wagPolicyCalls.length = 0;
  wagDraft02Config.registrations = [
    {
      id: 'acme',
      issuer: WAG_WIDP,
      jwks: { keys: [key.publicJwk as Jwk] },
      permissions: (claims) => {
        wagPolicyCalls.push(claims);
        return Array.isArray(claims['roles']) && claims['roles'].includes('databases-team')
          ? { scopes: ['tickets:read', 'comments:write'], resources: [WAG_RESOURCE] }
          : { scopes: [], resources: [] };
      },
      ...overrides,
    },
  ];
  return key;
}

/** A Workload Authorization Grant the Workload Identity Provider issued for one Agent (draft-02 §5.1). */
export function signWag(
  key: SigningKey,
  claims: Record<string, unknown> = {},
  header: Record<string, unknown> = {},
): Promise<string> {
  return signTestJwt(
    key,
    {
      iss: WAG_WIDP,
      sub: 'agent/7f3d9as3',
      nickname: 'Database Migration helper',
      roles: ['databases-team'],
      aud: TEST_ISSUER,
      exp: WAG_NOW + 300,
      iat: WAG_NOW,
      jti: '7d0f5a2b-93c8-4f0e-9c33-1b6a0e6d5f10',
      scope: 'tickets:read comments:write',
      ...claims,
    },
    { typ: 'oauth-wag+jwt', ...header },
  );
}

/** The token request that presents the assertion for the resource (draft-02 §5). */
export function wagTokenRequest(assertion: string, fields: Record<string, string> = {}): TokenRequestBody {
  return { grant_type: WAG_DRAFT_02_GRANT_TYPE, assertion, resource: WAG_RESOURCE, ...fields } as TokenRequestBody;
}

/** What a step fails with. */
export async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
}

/** The response of the TokenEndpointError a step fails with. */
export async function errorResponseOf(promise: Promise<unknown>): Promise<unknown> {
  const error = await failureOf(promise);
  return error instanceof TokenEndpointError ? error.response : error;
}
