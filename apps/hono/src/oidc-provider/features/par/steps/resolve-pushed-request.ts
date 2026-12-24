import { isHttpsCallback } from '../redirect.js';
import { AuthorizationError, type AuthorizationErrorCode } from '../../../core/index.js';
import {
  PushedRequestUriError,
  assertPushedRequestUsed,
  resolvePushedRequestUri,
} from '../resolve-request-uri.js';
import { restoreResponseMode } from '../../../endpoints/authorize/response-mode.js';
import { parConfig } from '../config.js';
import { type AuthorizationRequestInput, isAuthorizationRequestParams } from '../../../endpoints/authorize/outcome.js';
import { step } from '../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'resolve-pushed-request',
  endpoint: 'authorize',
  feature: 'par',
  kind: 'resolve',
  label: 'プッシュされた request_uri を展開する',
  spec: 'RFC 9126 §4 / §5',
  function: 'resolvePushedAuthorizationRequest',
  consumes: ['params'],
  produces: ['params'],
  removable: false,
});

export async function resolvePushedAuthorizationRequest(
  deps: Pick<ProviderDependencies, 'parStore'> | ProviderDependencies,
  params: AuthorizationRequestInput,
): Promise<AuthorizationRequestInput> {
  const parStore = deps.parStore;
  try {
    // [^par.resolve-pushed-request.1]
    if (parConfig.requirePushedAuthorizationRequests) {
      assertPushedRequestUsed(params);
    }
    const pushedParams = await resolvePushedRequestUri({ params, store: parStore, deferConsumption: parConfig.allowPendingRequestReuse });
    if (pushedParams === null) return params;
    if (!isAuthorizationRequestParams(pushedParams)) {
      // [^par.resolve-pushed-request.2]
      throw new PushedRequestUriError('invalid_request_uri', 'The request_uri is invalid, expired, or has already been used');
    }
    return pushedParams;
  } catch (error) {
    if (error instanceof PushedRequestUriError) {
      // [^par.resolve-pushed-request.3]
      if (parConfig.redirectErrorsToRegisteredUri && 'clientResolver' in deps) {
        const client = await deps.clientResolver.findClient(params.client_id);
        const target = params.redirect_uri ?? (client?.redirectUris.length === 1 ? client.redirectUris[0] : undefined);
        if (client?.clientId === params.client_id && target && client.redirectUris.includes(target) && isHttpsCallback(target)) {
          const mode = parConfig.responseModes?.includes('query.jwt')
            ? restoreResponseMode(deps, { clientId: client.clientId, responseMode: 'query.jwt' })
            : undefined;
          throw Object.assign(new AuthorizationError(error.code as AuthorizationErrorCode, error.errorDescription, target,
            params.request_uri ? undefined : params.state), { responseMode: mode });
        }
      }
      throw new AuthorizationError(error.code as AuthorizationErrorCode, error.errorDescription);
    }
    throw error;
  }
}
