import { sha256 } from './crypto-utils.js';
import { TokenError, TokenErrorCode } from './token-error.js';
import type {
  AuthorizationCodeInfo,
  AuthorizationCodeResolver,
  TokenRequestParams,
  ValidatedAuthorizationCodeRequest,
} from './token-request.js';

export interface ResolvedAuthorizationCode {
  code: string;
  authorizationCode: AuthorizationCodeInfo;
}

export async function verifyCodeChallenge(
  codeVerifier: string,
  codeChallenge: string,
  method: 'S256'
): Promise<boolean> {
  if (method === 'S256') {
    const computed = await sha256(codeVerifier);
    return computed === codeChallenge;
  }
  return false;
}

export async function resolveAuthorizationCode(
  params: Pick<TokenRequestParams, 'code'>,
  authCodeResolver: Pick<AuthorizationCodeResolver, 'findAuthorizationCode'>,
): Promise<ResolvedAuthorizationCode> {
  const code = requireAuthorizationCode(params.code);

  const authorizationCode = requireStoredAuthorizationCode(
    await authCodeResolver.findAuthorizationCode(code),
  );

  return { code, authorizationCode };
}

export async function validateAuthorizationCodeUnused(
  authorizationCode: Pick<AuthorizationCodeInfo, 'used' | 'grantId'>,
  authCodeResolver: Pick<AuthorizationCodeResolver, 'revokeTokensByGrantId'>,
): Promise<void> {
  const used = authorizationCode.used;
  if (!used) {
    return;
  }

  if (authCodeResolver.revokeTokensByGrantId) {
    await authCodeResolver.revokeTokensByGrantId(authorizationCode.grantId);
  }
  validateAuthorizationCodeNotUsed(used);
}

export function validateAuthorizationCodeClient(
  authorizationCode: Pick<AuthorizationCodeInfo, 'clientId'>,
  authenticatedClientId: string,
): void {
  if (authorizationCode.clientId !== authenticatedClientId) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Authorization code was issued to a different client'
    );
  }
}

export function validateAuthorizationCodeExpiration(
  authorizationCode: Pick<AuthorizationCodeInfo, 'expiresAt'>,
  currentTime: number = Math.floor(Date.now() / 1000),
): void {
  if (authorizationCode.expiresAt <= currentTime) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Authorization code has expired'
    );
  }
}

export function validateAuthorizationCodeRedirectUri(
  authorizationCode: Pick<AuthorizationCodeInfo, 'redirectUri' | 'redirectUriExplicit'>,
  requestRedirectUri: string | undefined,
): void {
  if (authorizationCode.redirectUriExplicit) {
    requireTokenRequestRedirectUri(requestRedirectUri);
  }
  validateAuthorizationCodeRedirectUriMatch(
    requestRedirectUri,
    authorizationCode.redirectUri,
  );
}

export async function verifyAuthorizationCodePkce(
  authorizationCode: Pick<AuthorizationCodeInfo, 'codeChallenge' | 'codeChallengeMethod'>,
  codeVerifier: string | undefined,
): Promise<boolean> {
  if (
    !hasPkceBinding(
      authorizationCode.codeChallenge,
      authorizationCode.codeChallengeMethod,
    )
  ) {
    return false;
  }

  const binding = requirePkceBinding(
    authorizationCode.codeChallenge,
    authorizationCode.codeChallengeMethod,
  );
  const verifier = requireCodeVerifier(codeVerifier);
  validateCodeVerifier(verifier);
  await verifyPkceCodeVerifier(
    verifier,
    binding.codeChallenge,
    binding.codeChallengeMethod,
  );

  return true;
}

export async function consumeAuthorizationCode(
  code: string,
  authCodeResolver: Pick<AuthorizationCodeResolver, 'revokeAuthorizationCode'>,
): Promise<void> {
  await authCodeResolver.revokeAuthorizationCode(code);
}

export function buildValidatedAuthorizationCodeRequest(
  code: string,
  authorizationCode: AuthorizationCodeInfo,
  authenticatedClientId: string,
  codeVerified: boolean,
): ValidatedAuthorizationCodeRequest {
  return {
    grantType: 'authorization_code',
    clientId: authenticatedClientId,
    code,
    grantId: authorizationCode.grantId,
    redirectUri: authorizationCode.redirectUri,
    scope: authorizationCode.scope,
    nonce: authorizationCode.nonce,
    audience: authorizationCode.audience,
    acrValues: authorizationCode.acrValues,
    claims: authorizationCode.claims,
    loginAmr: authorizationCode.loginAmr,
    sessionId: authorizationCode.sessionId,
    codeVerified,
  };
}

export function requireAuthorizationCode(code: string | undefined): string {
  if (!code) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'Missing required parameter: code'
    );
  }
  return code;
}

export function requireStoredAuthorizationCode<T>(authorizationCode: T | null | undefined): T {
  if (!authorizationCode) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Authorization code not found'
    );
  }
  return authorizationCode;
}

export function validateAuthorizationCodeNotUsed(used: boolean | undefined): void {
  if (!used) return;
  throw new TokenError(
    TokenErrorCode.InvalidGrant,
    'Authorization code has already been used'
  );
}

export function requireTokenRequestRedirectUri(redirectUri: string | undefined): string {
  if (!redirectUri) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'redirect_uri is required because it was included in the authorization request'
    );
  }
  return redirectUri;
}

export function validateAuthorizationCodeRedirectUriMatch(
  requestRedirectUri: string | undefined,
  authorizedRedirectUri: string,
): void {
  if (
    requestRedirectUri !== undefined &&
    requestRedirectUri !== authorizedRedirectUri
  ) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'redirect_uri does not match the authorization request'
    );
  }
}

export function hasPkceBinding(
  codeChallenge: string | undefined,
  codeChallengeMethod: 'S256' | undefined,
): boolean {
  return codeChallenge !== undefined || codeChallengeMethod !== undefined;
}

export function requirePkceBinding(
  codeChallenge: string | undefined,
  codeChallengeMethod: 'S256' | undefined,
): { codeChallenge: string; codeChallengeMethod: 'S256' } {
  if (codeChallenge === undefined || codeChallengeMethod === undefined) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Authorization code PKCE binding is incomplete'
    );
  }
  return { codeChallenge, codeChallengeMethod };
}

export function requireCodeVerifier(codeVerifier: string | undefined): string {
  if (!codeVerifier) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Missing required parameter: code_verifier'
    );
  }
  return codeVerifier;
}

export function validateCodeVerifier(codeVerifier: string): void {
  if (codeVerifier.length < 43 || codeVerifier.length > 128) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'code_verifier length must be between 43 and 128 characters'
    );
  }

  if (!/^[A-Za-z0-9\-._~]+$/.test(codeVerifier)) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'code_verifier contains invalid characters'
    );
  }
}

export async function verifyPkceCodeVerifier(
  codeVerifier: string,
  codeChallenge: string,
  codeChallengeMethod: 'S256',
): Promise<void> {
  const isValid = await verifyCodeChallenge(
    codeVerifier,
    codeChallenge,
    codeChallengeMethod
  );
  if (!isValid) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'code_verifier validation failed'
    );
  }
}
