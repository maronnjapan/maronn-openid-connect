import {
  isImplicitResponseType,
  requireNonce,
  validateImplicitRedirectUri,
  validateImplicitResponseMode,
  type AuthorizationRequestParams,
  type ClientInfo,
  type ValidatedAuthorizationRequest,
} from '../../../core/index.js';
import type { AuthorizationResponseMode } from '../../../endpoints/authorize/response-mode.js';
import { step } from '../../../endpoints/step.js';

export const meta = step({
  id: 'validate-implicit-request',
  endpoint: 'authorize',
  feature: 'implicit-flow',
  kind: 'validate',
  label: 'インプリシットフローのリクエストを検証する',
  spec: 'OIDC Core 1.0 §3.2.2.1 / OAuth 2.0 Multiple Response Type Encoding Practices §3 / §5',
  function: 'validateImplicitRequest',
  consumes: ['validatedRequest', 'params', 'effectiveParams', 'client', 'responseMode'],
  optional: ['effectiveParams', 'responseMode'],
  produces: [],
  removable: false,
});

export function validateImplicitRequest(
  validatedRequest: ValidatedAuthorizationRequest,
  params: AuthorizationRequestParams,
  client: ClientInfo,
  responseMode: AuthorizationResponseMode | undefined,
): void {
  if (!isImplicitResponseType(validatedRequest.responseType)) return;
  const { redirectUri, state } = validatedRequest;

  const requested = (params as { response_mode?: unknown }).response_mode;
  validateImplicitResponseMode(
    typeof requested === 'string' ? requested : undefined,
    responseMode === undefined ? [] : [responseMode.name],
    redirectUri,
    state,
  );
  requireNonce(validatedRequest.nonce, redirectUri, state);
  validateImplicitRedirectUri(redirectUri, client.clientType, state);
}
