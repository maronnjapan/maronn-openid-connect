import { defaultResponseModeOf, type AuthorizationRequestParams } from '../../../core/index.js';
import type { AuthorizationResponseMode } from '../../../endpoints/authorize/response-mode.js';
import { step } from '../../../endpoints/step.js';
import { createFragmentResponseMode, FRAGMENT_RESPONSE_MODE_NAME } from '../response-mode.js';

export const meta = step({
  id: 'resolve-fragment-response-mode',
  endpoint: 'authorize',
  feature: 'implicit-flow',
  kind: 'resolve',
  label: 'インプリシットフローをフラグメントで返す',
  spec: 'OAuth 2.0 Multiple Response Type Encoding Practices §2.1 / §3 / §5',
  function: 'resolveFragmentResponseContext',
  consumes: ['params', 'effectiveParams', 'issuer'],
  optional: ['effectiveParams'],
  produces: ['responseMode'],
  removable: false,
});

export function resolveFragmentResponseContext(
  params: AuthorizationRequestParams,
  issuer: string,
): AuthorizationResponseMode | undefined {
  const requested = (params as { response_mode?: unknown }).response_mode;
  if (requested === FRAGMENT_RESPONSE_MODE_NAME) return createFragmentResponseMode({ issuer });
  if (params.response_type !== undefined && defaultResponseModeOf(params.response_type) === 'fragment') {
    return createFragmentResponseMode({ issuer });
  }
  return undefined;
}
