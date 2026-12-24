import type { EndpointResponse } from '../../endpoints/response.js';
import { TokenEndpointError } from '../../endpoints/token/response.js';
import { UserInfoEndpointError } from '../../endpoints/userinfo/response.js';
import { isDpopError } from './errors.js';

export function tokenEndpointErrorOf(error: unknown): unknown {
  if (!isDpopError(error) || error.error === 'invalid_token') return error;
  return new TokenEndpointError({
    status: 400,
    body: { error: error.error, error_description: error.errorDescription },
  });
}

const PAR_DPOP_ERROR_CODES: readonly string[] = ['invalid_dpop_proof', 'invalid_request', 'use_dpop_nonce'];

export function parEndpointRejectionOf(error: unknown): EndpointResponse | undefined {
  if (!isDpopError(error) || !PAR_DPOP_ERROR_CODES.includes(error.error)) return undefined;
  return {
    status: 400,
    body: { error: error.error, error_description: error.errorDescription },
    headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
  };
}

export function userInfoEndpointErrorOf(error: unknown): unknown {
  if (!isDpopError(error) || error.error === 'invalid_grant') return error;
  return new UserInfoEndpointError(
    {
      status: error.error === 'invalid_request' ? 400 : 401,
      body: { error: error.error, error_description: error.errorDescription },
    },
    { error: error.error, errorDescription: error.errorDescription },
  );
}

const MULTIPLE_METHODS_DESCRIPTION = 'Multiple access token methods are not allowed';

export function ambiguousUserInfoRequestError(): UserInfoEndpointError {
  return new UserInfoEndpointError(
    { status: 400, body: { error: 'invalid_request', error_description: MULTIPLE_METHODS_DESCRIPTION } },
    { error: 'invalid_request', errorDescription: MULTIPLE_METHODS_DESCRIPTION, everyScheme: true },
  );
}
