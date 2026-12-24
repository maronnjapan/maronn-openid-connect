import type { UserInfoChallenge } from '../../endpoints/userinfo/response.js';
import { DpopError } from './errors.js';

export const DPOP_AUTHENTICATION_SCHEME = 'DPoP';

const TOKEN68 = /^[A-Za-z0-9\-._~+/]+=*$/;

export function readDpopAuthorization(authorizationHeader: string | null | undefined): string | undefined {
  const match = /^DPoP(?: +(.*))?$/i.exec(authorizationHeader ?? '');
  if (match === null) return undefined;
  return match[1] ?? '';
}

export function namesBearerAndDpopSchemes(authorizationHeader: string | null | undefined): boolean {
  const schemes = (authorizationHeader ?? '').split(',').map((element) => element.trim().split(/\s+/, 1)[0]?.toLowerCase());
  return schemes.includes('bearer') && schemes.includes('dpop');
}

export function validateDpopCredentials(credentials: string): string {
  if (credentials === '') {
    throw new DpopError('invalid_request', 'The DPoP authorization header has no access token');
  }
  if (!TOKEN68.test(credentials)) {
    throw new DpopError('invalid_request', 'The access token of the DPoP authorization header is not a token68 value');
  }
  return credentials;
}

export function validateDpopAccessTokenBinding(boundJkt: string | undefined, proofJkt: string | undefined): void {
  if (proofJkt === undefined) {
    if (boundJkt !== undefined) {
      throw new DpopError('invalid_token', 'A DPoP-bound access token must be presented with the DPoP scheme');
    }
    return;
  }
  if (boundJkt === undefined) {
    throw new DpopError('invalid_token', 'The access token is not bound to a DPoP key');
  }
  if (boundJkt !== proofJkt) {
    throw new DpopError('invalid_token', 'The access token is bound to a different DPoP key');
  }
}

export function dpopChallengeOf(algs: readonly string[]): UserInfoChallenge {
  return { scheme: DPOP_AUTHENTICATION_SCHEME, parameters: algs.length === 0 ? [] : [`algs="${algs.join(' ')}"`] };
}
