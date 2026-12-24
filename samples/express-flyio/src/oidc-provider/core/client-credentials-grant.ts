import { isPublicTokenClient } from './client-auth.js';
import { clientAllowsGrantType } from './client-grant-types.js';
import { findUnregisteredClientScopes, parseScope } from './scope.js';
import { TokenError, TokenErrorCode } from './token-error.js';
import type { TokenClientInfo } from './token-request.js';

export const CLIENT_CREDENTIALS_GRANT_TYPE = 'client_credentials';

export const CLIENT_CREDENTIALS_FORBIDDEN_SCOPES: readonly string[] = ['openid', 'offline_access'];

export interface ValidatedClientCredentialsRequest {
  grantType: 'client_credentials';
  clientId: string;
  subject: string;
  scope: string[];
  audience?: string[];
}

export interface ClientCredentialsTokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  scope?: string;
}

export function validateClientCredentialsGrantAllowed(
  client: Pick<TokenClientInfo, 'grantTypes'>,
): void {
  if (!clientAllowsGrantType(client, CLIENT_CREDENTIALS_GRANT_TYPE)) {
    throw new TokenError(
      TokenErrorCode.UnauthorizedClient,
      `Client is not authorized to use grant_type: ${CLIENT_CREDENTIALS_GRANT_TYPE}`,
    );
  }
}

export function validateClientCredentialsConfidentialClient(
  client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>,
): void {
  if (isPublicTokenClient(client)) {
    throw new TokenError(
      TokenErrorCode.UnauthorizedClient,
      'The client_credentials grant is only available to confidential clients',
    );
  }
}

export function validateClientCredentialsScopeAllowed(requestedScopes: readonly string[]): void {
  const forbidden = requestedScopes.filter((scope) => CLIENT_CREDENTIALS_FORBIDDEN_SCOPES.includes(scope));
  if (forbidden.length > 0) {
    throw new TokenError(
      TokenErrorCode.InvalidScope,
      `Scope is not available for the client_credentials grant: ${forbidden.join(' ')}`,
    );
  }
}

export function validateClientCredentialsScopeRegistered(
  requestedScopes: readonly string[],
  registeredScope: readonly string[] | undefined,
): void {
  const unregistered = findUnregisteredClientScopes(requestedScopes, registeredScope ?? []);
  if (unregistered.length > 0) {
    throw new TokenError(
      TokenErrorCode.InvalidScope,
      `Client is not registered for scope: ${unregistered.join(' ')}`,
    );
  }
}

export function resolveClientCredentialsScope(
  requestedScope: string | undefined,
  client: Pick<TokenClientInfo, 'scope'>,
): string[] {
  if (requestedScope === undefined) {
    return (client.scope ?? []).filter((scope) => !CLIENT_CREDENTIALS_FORBIDDEN_SCOPES.includes(scope));
  }

  const requestedScopes = parseScope(requestedScope);
  if (requestedScopes.length === 0) {
    throw new TokenError(
      TokenErrorCode.InvalidScope,
      'Requested scope must not be empty',
    );
  }
  validateClientCredentialsScopeAllowed(requestedScopes);
  validateClientCredentialsScopeRegistered(requestedScopes, client.scope);

  return requestedScopes;
}

export function resolveClientCredentialsAudience(
  requestedAudience: string | undefined,
  allowedAudiences: readonly string[],
): string[] | undefined {
  if (requestedAudience === undefined) {
    return undefined;
  }

  const requested = [...new Set(requestedAudience.split(' ').filter((value) => value.length > 0))];
  if (requested.length === 0) {
    throw new TokenError(
      TokenErrorCode.InvalidTarget,
      'Requested audience must not be empty',
    );
  }
  const notAllowed = requested.filter((value) => !allowedAudiences.includes(value));
  if (notAllowed.length > 0) {
    throw new TokenError(
      TokenErrorCode.InvalidTarget,
      `Requested audience is not allowed: ${notAllowed.join(' ')}`,
    );
  }

  return requested;
}

export function buildValidatedClientCredentialsRequest(
  authenticatedClientId: string,
  scope: string[],
  audience: string[] | undefined,
): ValidatedClientCredentialsRequest {
  return {
    grantType: 'client_credentials',
    clientId: authenticatedClientId,
    subject: authenticatedClientId,
    scope,
    audience,
  };
}

export function buildClientCredentialsTokenResponse(input: {
  accessToken: string;
  expiresIn: number;
  scope: readonly string[];
}): ClientCredentialsTokenResponse {
  return {
    access_token: input.accessToken,
    token_type: 'Bearer',
    expires_in: input.expiresIn,
    ...(input.scope.length > 0 ? { scope: input.scope.join(' ') } : {}),
  };
}
