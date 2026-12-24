import { TokenEndpointError } from '../../endpoints/token/response.js';
import { UserInfoEndpointError } from '../../endpoints/userinfo/response.js';
import { isMtlsError } from './errors.js';

export function tokenEndpointErrorOf(error: unknown): unknown {
  if (!isMtlsError(error) || error.error === 'invalid_token') return error;
  return new TokenEndpointError({
    status: 400,
    body: { error: error.error, error_description: error.errorDescription },
  });
}

export function userInfoEndpointErrorOf(error: unknown): unknown {
  if (!isMtlsError(error) || error.error !== 'invalid_token') return error;
  return new UserInfoEndpointError(
    { status: 401, body: { error: error.error, error_description: error.errorDescription } },
    { error: error.error, errorDescription: error.errorDescription },
  );
}
