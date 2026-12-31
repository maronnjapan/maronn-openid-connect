import { mtlsRequestOf } from '../../../mtls/request.js';
import { authenticateMtlsCibaClient } from '../../../mtls/steps/authenticate-mtls-ciba-client.js';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler.js';
import { backchannelAuthenticationRequestOf } from '../../request.js';
import { authenticateCibaClient } from './steps/authenticate-client.js';
import { createBackchannelAuthenticationRequest } from './steps/create-request.js';
import { parseBackchannelAuthenticationRequest } from './steps/parse-request.js';
import { respondBackchannelAuthenticationError } from './steps/respond-error.js';
import { respondBackchannelAuthentication } from './steps/respond.js';
import { validateCibaClientScope } from './steps/validate-client-scope.js';

export const backchannelAuthenticationRoute = {
  path: '/backchannel_authentication',
  handlers: { POST: handleBackchannelAuthenticationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleBackchannelAuthenticationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await requestBackchannelAuthentication(deps, request));
}

async function requestBackchannelAuthentication(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    const { params, authorization } = parseBackchannelAuthenticationRequest(await backchannelAuthenticationRequestOf(request));

    const mutualTls = await authenticateMtlsCibaClient(deps, mtlsRequestOf(request), params);

    const client = await authenticateCibaClient(deps, params, authorization, mutualTls);

    validateCibaClientScope(params, client);

    const cibaResponse = await createBackchannelAuthenticationRequest(deps, params, client);

    return respondBackchannelAuthentication(cibaResponse);
  } catch (error) {
    return respondBackchannelAuthenticationError(error);
  }
}
