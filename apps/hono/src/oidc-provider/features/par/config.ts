import { assertParExpiresInSeconds } from './par-request.js';
import { shared } from '../../shared.js';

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
