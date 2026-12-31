import { bindPushedDpopKey } from '../../../dpop/steps/bind-pushed-dpop-key';
import { dpopProofOf } from '../../../dpop/request';
import { requirePushedDpopNonce } from '../../../dpop/steps/require-pushed-dpop-nonce';
import { mtlsRequestOf } from '../../../mtls/request';
import { authenticateMtlsPushingClient } from '../../../mtls/steps/authenticate-mtls-pushing-client';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
  type ResponseHeaders,
} from '../../../../endpoints/handler';
import { pushedAuthorizationRequestOf } from '../../request';
import { authenticatePushingClient } from './steps/authenticate-client';
import { parsePushedAuthorizationRequest } from './steps/parse-request';
import { respondParError } from './steps/respond-error';
import { respondPar } from './steps/respond';
import { storePushedRequest } from './steps/store-request';
import { validatePushedRequest } from './steps/validate-request';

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
