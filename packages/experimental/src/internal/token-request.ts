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
