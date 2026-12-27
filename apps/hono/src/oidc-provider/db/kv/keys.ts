import type { ClaimsParameter } from '../../core/index.js';
import type { CompletedLoginMethod } from '../../session.js';

export const KEY_PREFIX = 'oidc:';

function key(...parts: string[]): string {
  return KEY_PREFIX + parts.map((part) => encodeURIComponent(part)).join(':');
}

export const keys = {
  client: (clientId: string) => key('client', clientId),
  clientJwks: (clientId: string, purpose: string) => key('client_jwks', clientId, purpose),
  user: (userId: string) => key('user', userId),
  federatedIdentity: (provider: string, providerSub: string) =>
    key('federated_identity', provider, providerSub),
  transaction: (transactionId: string) => key('transaction', transactionId),
  transactionResult: (transactionId: string) => key('transaction_result', transactionId),
  authUser: (transactionId: string) => key('auth_user', transactionId),
  upstreamAuthRequest: (transactionId: string) => key('upstream_auth_request', transactionId),
  upstreamNonce: (nonce: string) => key('upstream_nonce', nonce),
  code: (codeHash: string) => key('code', codeHash),
  codeUsed: (codeHash: string) => key('code_used', codeHash),
  accessToken: (tokenHash: string) => key('access_token', tokenHash),
  refreshToken: (tokenHash: string) => key('refresh_token', tokenHash),
  refreshTokenUsed: (tokenHash: string) => key('refresh_token_used', tokenHash),
  grant: (grantId: string) => key('grant', grantId),
  grantAccessTokensRevoked: (grantId: string) => key('grant_access_tokens_revoked', grantId),
  grantRefreshTokensRevoked: (grantId: string) => key('grant_refresh_tokens_revoked', grantId),
  browserSession: (sessionId: string) => key('browser_session', sessionId),
  browserSessionClients: (sessionId: string) => key('browser_session_clients', sessionId),
  consent: (subject: string, clientId: string) => key('consent', subject, clientId),
  clientAssertionJti: (keyHash: string) => key('client_assertion_jti', keyHash),
};

export interface ClientRecord {
  name: string | null;
  client_type: 'public' | 'confidential';
  is_deleted: boolean;
  client_auths: ClientAuthRecord[];
  redirect_uris: string[];
  grant_types: string[];
  scopes: string[];
  response_types: string[];
  jwks_uri: string | null;
  request_object_signing_alg: string | null;
  token_endpoint_auth_signing_alg: string | null;
  request_uris: string[];
  logo_uri: string | null;
  policy_uri: string | null;
  tos_uri: string | null;
  client_uri: string | null;
  payload?: Record<string, unknown>;
}

export type ClientAuthRecord =
  | { client_auth_type: 'client_secret_basic' | 'client_secret_post'; secret: string }
  | { client_auth_type: 'private_key_jwt' | 'tls_client_auth' | 'self_signed_tls_client_auth' };

export interface ClientJwksRecord {
  keys: Array<Record<string, unknown>>;
}

export interface UserRecord {
  email: string | null;
  is_verified: boolean;
  password_hash: string | null;
  created_at: number;
  updated_at: number;
  claims: Record<string, unknown>;
  federated_identities?: Array<{ provider: string; provider_sub: string }>;
}

export interface FederatedIdentityRecord {
  user_id: string;
  created_at: number;
  updated_at: number;
}

export interface TransactionRecord {
  status: 'requested' | 'upstream_pending' | 'authenticated';
  created_at: number;
  expired_at: number;
  authentication_request: {
    client_id: string;
    redirect_uri: string;
    state: string | null;
    nonce: string | null;
    code_challenge: string | null;
    code_challenge_method: string | null;
    response_type: string;
    scope: string | null;
    response_mode: string | null;
    prompt: string | null;
    max_age: number | null;
    ui_locales: string | null;
    claims_locales: string | null;
    id_token_hint: string | null;
    login_hint: string | null;
    acr_values: string | null;
    claims: ClaimsParameter | null;
    payload: Record<string, unknown>;
  };
  payload: Record<string, unknown>;
}

export interface TransactionResultRecord {
  status: 'failed' | 'code_issued' | 'token_issued';
}

export interface AuthUserRecord {
  user_id: string;
  auth_type: string;
  auth_time: number;
  session_id: string | null;
}

export interface UpstreamAuthRequestRecord {
  provider: string;
  state: string | null;
  nonce: string;
  code_verifier: string | null;
  expired_at: number;
}

export interface UpstreamNonceRecord {
  transaction_id: string;
}

export interface CodeRecord {
  transaction_id: string | null;
  expired_at: number;
  grant_id: string;
  payload: Record<string, unknown>;
}

export interface AccessTokenRecord {
  id: string;
  sub: string;
  exp: number;
  iat: number | null;
  iss: string | null;
  client_id: string;
  scope: string | null;
  acr: string | null;
  transaction_id: string | null;
  grant_id: string | null;
  payload: Record<string, unknown>;
}

export interface RefreshTokenRecord {
  access_token_id: string | null;
  exp: number;
  iat: number | null;
  grant_id: string;
  payload: Record<string, unknown>;
}

export interface GrantRecord {
  transaction_id: string | null;
  latest_access_token: { id: string; iat: number | null } | null;
  expired_at: number;
}

export interface BrowserSessionRecord {
  subject: string;
  auth_time: number;
  login_methods?: readonly CompletedLoginMethod[];
}

export type BrowserSessionClientsRecord = string[];

export interface ConsentRecord {
  scopes: string[];
  grant_ids: string[];
}
