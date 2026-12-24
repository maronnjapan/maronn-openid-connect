import {
  isHybridResponseType,
  requireHybridNonce,
  validateHybridResponseMode,
  type AuthorizationRequestParams,
  type ValidatedAuthorizationRequest,
} from '../../../core/index.js';
import type { AuthorizationResponseMode } from '../../../endpoints/authorize/response-mode.js';
import { step } from '../../../endpoints/step.js';

export const meta = step({
  id: 'validate-hybrid-request',
  endpoint: 'authorize',
  feature: 'hybrid-flow',
  kind: 'validate',
  label: 'ハイブリッドフローのリクエストを検証する',
  spec: 'OIDC Core 1.0 §3.3.2.1 / §3.3.2.11 / OAuth 2.0 Multiple Response Type Encoding Practices §5',
  function: 'validateHybridRequest',
  consumes: ['validatedRequest', 'params', 'effectiveParams', 'responseMode'],
  optional: ['effectiveParams', 'responseMode'],
  produces: [],
  removable: false,
});

export function validateHybridRequest(
  validatedRequest: ValidatedAuthorizationRequest,
  params: AuthorizationRequestParams,
  responseMode: AuthorizationResponseMode | undefined,
): void {
  if (!isHybridResponseType(validatedRequest.responseType)) return;
  const { redirectUri, state } = validatedRequest;

  const requested = (params as { response_mode?: unknown }).response_mode;
  validateHybridResponseMode(
    typeof requested === 'string' ? requested : undefined,
    responseMode === undefined ? [] : [responseMode.name],
    redirectUri,
    state,
  );
  requireHybridNonce(validatedRequest.responseType, validatedRequest.nonce, redirectUri, state);
}
