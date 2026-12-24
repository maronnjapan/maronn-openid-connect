export interface AccessTokenInfo {
  sub: string;
  scope: string[];
  clientId: string;
  expiresAt: number;
  grantId?: string;
  iat?: number;
  nbf?: number;
  audience?: string[];
  issuer?: string;
  jti?: string;
  acr?: string;
  claims?: ClaimsParameter;
  transactionId?: string;
}

export interface AccessTokenResolver {
  findAccessToken(token: string): Promise<AccessTokenInfo | null>;
}

export interface ClaimRequestEntry {
  essential?: boolean;
  value?: unknown;
  values?: unknown[];
  [key: string]: unknown;
}

export type ClaimRequestValue = ClaimRequestEntry | null;

export interface ClaimsParameter {
  userinfo?: Record<string, ClaimRequestValue>;
  id_token?: Record<string, ClaimRequestValue>;
}
