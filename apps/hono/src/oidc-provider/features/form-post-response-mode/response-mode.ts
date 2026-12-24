import type {
  AuthorizationResponseMode,
  AuthorizationResponseModeHandler,
} from '../../endpoints/authorize/response-mode.js';
import { contribute } from '../../endpoints/step.js';

export const contribution = contribute({
  endpoint: 'consent',
  step: 'build-authorization-response',
  feature: 'form-post-response-mode',
  spec: 'OAuth 2.0 Form Post Response Mode §2',
});

export const FORM_POST_RESPONSE_MODE_NAME = 'form_post';

export function createFormPostResponseMode(input: { issuer: string }): AuthorizationResponseMode {
  return {
    name: FORM_POST_RESPONSE_MODE_NAME,
    async respond(redirectUri, parameters) {
      const fields: Record<string, string> = {};
      for (const [name, value] of Object.entries(parameters)) {
        if (value) fields[name] = value;
      }
      fields['iss'] = input.issuer;
      return { method: 'form_post', action: redirectUri, fields };
    },
  };
}

export const formPostResponseModeHandler: AuthorizationResponseModeHandler = {
  names: [FORM_POST_RESPONSE_MODE_NAME],
  restore(_c, { issuer }) {
    return createFormPostResponseMode({ issuer });
  },
};
