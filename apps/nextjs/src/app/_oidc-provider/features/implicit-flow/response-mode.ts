import { buildFragmentResponseUrl } from '../../core';
import type {
  AuthorizationResponseMode,
  AuthorizationResponseModeHandler,
} from '../../endpoints/authorize/response-mode';
import { contribute } from '../../endpoints/step';

export const contribution = contribute({
  endpoint: 'consent',
  step: 'build-authorization-response',
  feature: 'implicit-flow',
  calls: ['buildFragmentResponseUrl'],
  spec: 'OAuth 2.0 Multiple Response Type Encoding Practices §2.1',
});

export const FRAGMENT_RESPONSE_MODE_NAME = 'fragment';

export function createFragmentResponseMode(input: { issuer: string }): AuthorizationResponseMode {
  return {
    name: FRAGMENT_RESPONSE_MODE_NAME,
    async respond(redirectUri, parameters) {
      const location = buildFragmentResponseUrl(redirectUri, { ...parameters, iss: input.issuer });
      return { method: 'redirect', location };
    },
  };
}

export function implicitResponseModeOf(
  responseMode: AuthorizationResponseMode | undefined,
  issuer: string,
): AuthorizationResponseMode {
  return responseMode ?? createFragmentResponseMode({ issuer });
}

export const fragmentResponseModeHandler: AuthorizationResponseModeHandler = {
  names: [FRAGMENT_RESPONSE_MODE_NAME],
  restore(_c, { issuer }) {
    return createFragmentResponseMode({ issuer });
  },
};
