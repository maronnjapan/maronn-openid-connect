import { TokenEndpointError } from '../../endpoints/token/response';
import { UserInfoEndpointError } from '../../endpoints/userinfo/response';
import { isMtlsError } from './errors';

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
