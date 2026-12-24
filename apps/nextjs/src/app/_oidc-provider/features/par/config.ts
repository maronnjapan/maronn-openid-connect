import { assertParExpiresInSeconds } from './par-request';
import { shared } from '../../shared';

export const parConfig = shared('parConfig', () => ({
  expiresInSeconds: 60,
  requirePushedAuthorizationRequests: false,
  signedRequestAlgorithms: undefined as readonly string[] | undefined,
  requireHttpsRedirectUri: false,
  allowPendingRequestReuse: false,
  redirectErrorsToRegisteredUri: false,
  responseModes: undefined as readonly string[] | undefined,
}));

assertParExpiresInSeconds(parConfig.expiresInSeconds);
