import { TokenError, TokenErrorCode } from './token-error.js';
import { clientAllowsGrantType } from './client-grant-types.js';

export interface TokenRequestParams {
  grant_type: string;
  code?: string;
  redirect_uri?: string;
  code_verifier?: string;
  client_id?: string;
  client_secret?: string;
  refresh_token?: string;
  scope?: string;
  audience?: string;
}

export interface TokenClientInfo {
  clientId: string;
  clientSecret?: string;
  clientSecretHash?: string;
  grantTypes?: string[];
  scope?: string[];
  tokenEndpointAuthMethods?: readonly ClientAuthMethod[];
  tokenEndpointAuthSigningAlg?: string;
}

export type ClientAuthMethod =
  | 'client_secret_basic'
  | 'client_secret_post'
  | 'private_key_jwt'
  | MutualTlsClientAuthMethod
  | 'none';

export type MutualTlsClientAuthMethod = 'tls_client_auth' | 'self_signed_tls_client_auth';

export interface TokenClientResolver {
  findClient(clientId: string): Promise<TokenClientInfo | null>;
}

export interface AuthorizationCodeInfo {
  code: string;
  grantId: string;
  clientId: string;
  redirectUri: string;
  redirectUriExplicit: boolean;
  scope: string[];
  codeChallenge?: string;
  codeChallengeMethod?: 'S256';
  expiresAt: number;
  used: boolean;
  nonce?: string;
  audience?: string[];
  acrValues?: string;
  claims?: import('./userinfo.js').ClaimsParameter;
  loginAmr?: string[];
  sessionId?: string;
}

export interface AuthorizationCodeResolver {
  findAuthorizationCode(code: string): Promise<AuthorizationCodeInfo | null>;
  revokeAuthorizationCode(code: string): Promise<void>;
  revokeTokensByGrantId?(grantId: string): Promise<void>;
}

export interface RefreshTokenInfo {
  subject: string;
  clientId: string;
  scope: string[];
  expiresAt: number;
  used: boolean;
  grantId: string;
  iat?: number;
  originalIssuedAt: number;
  issuer?: string;
  lastUsedAt?: number;
  audience?: string[];
  authTime: number;
  nonce?: string;
  acr?: string;
  amr?: string[];
  azp?: string;
  sessionId?: string;
}

export interface RefreshTokenResolver {
  resolve(token: string): Promise<RefreshTokenInfo | null>;
  revokeRefreshToken(token: string): Promise<void>;
  revokeTokensByGrantId?(grantId: string): Promise<void>;
}

const DEFAULT_SUPPORTED_GRANT_TYPES = ['authorization_code', 'refresh_token'] as const;

export interface ValidatedAuthorizationCodeRequest {
  grantType: 'authorization_code';
  clientId: string;
  code: string;
  grantId: string;
  redirectUri: string;
  scope: string[];
  nonce?: string;
  audience?: string[];
  acrValues?: string;
  claims?: import('./userinfo.js').ClaimsParameter;
  loginAmr?: string[];
  sessionId?: string;
  codeVerified: boolean;
}

export interface ValidatedRefreshTokenRequest {
  grantType: 'refresh_token';
  clientId: string;
  subject: string;
  scope: string[];
  grantId: string;
  audience?: string[];
  authTime: number;
  nonce?: string;
  acr?: string;
  amr?: string[];
  azp?: string;
  originalIssuedAt: number;
  hadOfflineAccess: boolean;
  sessionId?: string;
}

export type ValidatedTokenRequest = ValidatedAuthorizationCodeRequest | ValidatedRefreshTokenRequest;

export function validateGrantTypeSupported(
  grantType: string | undefined,
  supportedGrantTypes: string[] = [...DEFAULT_SUPPORTED_GRANT_TYPES],
): 'authorization_code' | 'refresh_token' {
  if (!grantType) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'Missing required parameter: grant_type'
    );
  }

  if (
    (grantType !== 'authorization_code' && grantType !== 'refresh_token') ||
    !supportedGrantTypes.includes(grantType)
  ) {
    throw new TokenError(
      TokenErrorCode.UnsupportedGrantType,
      `Unsupported grant_type: ${grantType}`
    );
  }

  return grantType;
}

export async function resolveAuthenticatedTokenClient(
  authenticatedClientId: string,
  clientResolver: TokenClientResolver,
): Promise<TokenClientInfo> {
  if (!authenticatedClientId) {
    throw new TokenError(
      TokenErrorCode.InvalidClient,
      'Client authentication required'
    );
  }

  const client = await clientResolver.findClient(authenticatedClientId);
  if (!client) {
    throw new TokenError(
      TokenErrorCode.InvalidClient,
      'Client authentication failed'
    );
  }

  return client;
}

export function validateClientGrantType(
  client: Pick<TokenClientInfo, 'grantTypes'>,
  grantType: string,
): void {
  if (!clientAllowsGrantType(client, grantType)) {
    throw new TokenError(
      TokenErrorCode.UnauthorizedClient,
      `Client is not authorized to use grant_type: ${grantType}`
    );
  }
}
