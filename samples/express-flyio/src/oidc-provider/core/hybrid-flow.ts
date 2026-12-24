import { AuthorizationError, AuthorizationErrorCode } from './authorization-request.js';
import { requireNonce } from './implicit-flow.js';
import { responseTypeIncludes } from './response-type.js';

export function requireHybridNonce(
  responseType: string,
  nonce: string | undefined,
  redirectUri: string,
  state?: string,
): string | undefined {
  if (!responseTypeIncludes(responseType, 'id_token')) return nonce;
  return requireNonce(nonce, redirectUri, state);
}

export function validateHybridResponseMode(
  responseMode: string | undefined,
  supportedResponseModes: readonly string[],
  redirectUri: string,
  state?: string,
): void {
  if (responseMode === undefined) return;

  if (responseMode === 'query') {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'response_mode=query must not be used with the Hybrid Flow',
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

export interface HybridResponseParametersInput {
  code: string;
  idToken?: string;
  accessToken?: string;
  expiresIn?: number;
  scope?: string[];
  state?: string;
}

export function buildHybridResponseParameters(
  input: HybridResponseParametersInput,
): Record<string, string> {
  const parameters: Record<string, string> = { code: input.code };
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
  if (input.idToken !== undefined) {
    parameters['id_token'] = input.idToken;
  }
  if (input.state !== undefined) {
    parameters['state'] = input.state;
  }
  return parameters;
}
