import { AuthorizationError, AuthorizationErrorCode } from './authorization-request.js';
import { isLoopbackHostname } from './loopback.js';
import { responseTypeIncludes } from './response-type.js';

export function requireNonce(
  nonce: string | undefined,
  redirectUri: string,
  state?: string,
): string {
  if (!nonce) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'Missing required parameter: nonce',
      redirectUri,
      state,
    );
  }
  return nonce;
}

export function validateImplicitRedirectUri(
  redirectUri: string,
  clientType: 'confidential' | 'public' | undefined,
  state?: string,
): void {
  const colonIndex = redirectUri.indexOf(':');
  const scheme = redirectUri.slice(0, colonIndex + 1).toLowerCase();
  if (scheme !== 'http:') return;

  let hostname: string | undefined;
  try {
    hostname = new URL(redirectUri).hostname;
  } catch {
    hostname = undefined;
  }
  if (clientType === 'public' && hostname !== undefined && isLoopbackHostname(hostname)) return;

  throw new AuthorizationError(
    AuthorizationErrorCode.InvalidRequest,
    'redirect_uri of the Implicit Flow must use https, or http on a loopback host for a public client',
    redirectUri,
    state,
  );
}

export function validateImplicitResponseMode(
  responseMode: string | undefined,
  supportedResponseModes: readonly string[],
  redirectUri: string,
  state?: string,
): void {
  if (responseMode === undefined) return;

  if (responseMode === 'query') {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'response_mode=query must not be used with the Implicit Flow',
      redirectUri,
      state,
    );
  }

  if (!supportedResponseModes.includes(responseMode)) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      `Unsupported response_mode: ${responseMode}`,
      redirectUri,
      state,
    );
  }
}

export function returnsScopeClaimsInIdToken(responseType: string): boolean {
  return (
    responseTypeIncludes(responseType, 'id_token') &&
    !responseTypeIncludes(responseType, 'token') &&
    !responseTypeIncludes(responseType, 'code')
  );
}

export interface ImplicitResponseParametersInput {
  idToken: string;
  accessToken?: string;
  expiresIn?: number;
  scope?: string[];
  state?: string;
}

export function buildImplicitResponseParameters(
  input: ImplicitResponseParametersInput,
): Record<string, string> {
  const parameters: Record<string, string> = {};
  if (input.accessToken !== undefined) {
    parameters['access_token'] = input.accessToken;
    parameters['token_type'] = 'Bearer';
    if (input.expiresIn !== undefined) {
      parameters['expires_in'] = String(input.expiresIn);
    }
    if (input.scope !== undefined) {
      parameters['scope'] = input.scope.join(' ');
    }
  }
  parameters['id_token'] = input.idToken;
  if (input.state !== undefined) {
    parameters['state'] = input.state;
  }
  return parameters;
}

export function buildFragmentResponseUrl(
  redirectUri: string,
  parameters: Readonly<Record<string, string | undefined>>,
): string {
  const fragment = new URLSearchParams();
  for (const [name, value] of Object.entries(parameters)) {
    if (value) fragment.set(name, value);
  }
  const url = new URL(redirectUri);
  url.hash = fragment.toString();
  return url.toString();
}
