import { bindPushedDpopKey } from '../../../dpop/steps/bind-pushed-dpop-key.js';
import { dpopProofOf } from '../../../dpop/request.js';
import { requirePushedDpopNonce } from '../../../dpop/steps/require-pushed-dpop-nonce.js';
import { mtlsRequestOf } from '../../../mtls/request.js';
import { authenticateMtlsPushingClient } from '../../../mtls/steps/authenticate-mtls-pushing-client.js';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
  type ResponseHeaders,
} from '../../../../endpoints/handler.js';
import { pushedAuthorizationRequestOf } from '../../request.js';
import { authenticatePushingClient } from './steps/authenticate-client.js';
import { parsePushedAuthorizationRequest } from './steps/parse-request.js';
import { respondParError } from './steps/respond-error.js';
import { respondPar } from './steps/respond.js';
import { storePushedRequest } from './steps/store-request.js';
import { validatePushedRequest } from './steps/validate-request.js';

export const parRoute = {
  path: '/par',
  handlers: { POST: handlePushedAuthorizationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handlePushedAuthorizationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  const responseHeaders: ResponseHeaders = {};
  return toResponse(await pushAuthorizationRequest(deps, request, responseHeaders), responseHeaders);
}

async function pushAuthorizationRequest(deps: ProviderDependencies, request: ProviderRequest, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  try {
    const { params, authorization } = parsePushedAuthorizationRequest(await pushedAuthorizationRequestOf(request));

    const { dpopNonceRejection, dpopNonceCheckedAt } = await requirePushedDpopNonce(deps, dpopProofOf(request), responseHeaders);
    if (dpopNonceRejection) return dpopNonceRejection;

    const mutualTls = await authenticateMtlsPushingClient(deps, mtlsRequestOf(request), params);

    const { clientId, pushedParams } = await authenticatePushingClient(deps, params, authorization, mutualTls);

    const { dpopBoundParams, dpopRejection } = await bindPushedDpopKey(deps, dpopProofOf(request), pushedParams, dpopNonceCheckedAt);
    if (dpopRejection) return dpopRejection;

    await validatePushedRequest(deps, dpopBoundParams ?? pushedParams);

    const parResponse = await storePushedRequest(deps, clientId, dpopBoundParams ?? pushedParams);

    return respondPar(parResponse);
  } catch (error) {
    return respondParError(error);
  }
}
