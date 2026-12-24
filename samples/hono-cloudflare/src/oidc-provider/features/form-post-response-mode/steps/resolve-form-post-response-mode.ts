import type { AuthorizationRequestParams } from '../../../core/index.js';
import type { AuthorizationResponseMode } from '../../../endpoints/authorize/response-mode.js';
import { step } from '../../../endpoints/step.js';
import { createFormPostResponseMode, FORM_POST_RESPONSE_MODE_NAME } from '../response-mode.js';

export const meta = step({
  id: 'resolve-form-post-response-mode',
  endpoint: 'authorize',
  feature: 'form-post-response-mode',
  kind: 'resolve',
  label: 'response_mode=form_post を解釈する',
  spec: 'OAuth 2.0 Form Post Response Mode §2',
  function: 'resolveFormPostResponseContext',
  consumes: ['params', 'effectiveParams', 'issuer'],
  optional: ['effectiveParams'],
  produces: ['responseMode'],
  removable: false,
});

export function resolveFormPostResponseContext(
  params: AuthorizationRequestParams,
  issuer: string,
): AuthorizationResponseMode | undefined {
  const requested = (params as { response_mode?: unknown }).response_mode;
  if (requested !== FORM_POST_RESPONSE_MODE_NAME) return undefined;
  return createFormPostResponseMode({ issuer });
}
