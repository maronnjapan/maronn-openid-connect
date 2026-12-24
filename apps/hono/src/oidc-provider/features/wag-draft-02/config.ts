import type { JwkSet } from '../../core/index.js';
import type {
  WagDraft02Claims,
  WagDraft02Permissions,
  WagDraft02Registration,
} from '@maronn-openid-connect/experimental/wag-draft-02';
import { shared } from '../../shared.js';

export interface WagDraft02RegistrationConfig extends WagDraft02Registration {
  jwks?: JwkSet;
  jwksUri?: string;
  permissions: (claims: WagDraft02Claims) => WagDraft02Permissions | Promise<WagDraft02Permissions>;
}

export const wagDraft02Config = shared('wagDraft02Config', () => ({
  registrations: [] as WagDraft02RegistrationConfig[],
  allowInsecureIssuers: false,
  errorUris: {} as { administrator?: string; platform?: string },
}));

const wagDraft02JwksCache = new Map<string, { jwks: JwkSet; expiresAt: number }>();
const WAG_DRAFT_02_JWKS_CACHE_TTL_MS = 300_000;

export async function resolveWagDraft02IssuerKeys(registration: WagDraft02RegistrationConfig): Promise<JwkSet> {
  if (registration.jwks !== undefined) return registration.jwks;
  const jwksUri = registration.jwksUri;
  if (jwksUri === undefined) {
    throw new Error(`WAG registration "${registration.id}" has neither jwks nor jwksUri`);
  }
  const protocol = new URL(jwksUri).protocol;
  if (protocol !== 'https:' && !(wagDraft02Config.allowInsecureIssuers && protocol === 'http:')) {
    throw new Error(`WAG registration "${registration.id}": jwksUri must be an https URL`);
  }

  const cached = wagDraft02JwksCache.get(jwksUri);
  if (cached !== undefined && cached.expiresAt > Date.now()) return cached.jwks;

  const response = await fetch(jwksUri, { headers: { accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`Fetching the JWK Set of WAG registration "${registration.id}" failed with status ${response.status}`);
  }
  const jwks = (await response.json()) as JwkSet;
  if (!Array.isArray(jwks?.keys)) {
    throw new Error(`The JWK Set of WAG registration "${registration.id}" has no keys`);
  }
  wagDraft02JwksCache.set(jwksUri, { jwks, expiresAt: Date.now() + WAG_DRAFT_02_JWKS_CACHE_TTL_MS });
  return jwks;
}
