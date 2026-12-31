import { mtlsRequestOf } from '../../../mtls/request';
import { authenticateMtlsCibaClient } from '../../../mtls/steps/authenticate-mtls-ciba-client';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler';
import { backchannelAuthenticationRequestOf } from '../../request';
import { authenticateCibaClient } from './steps/authenticate-client';
import { createBackchannelAuthenticationRequest } from './steps/create-request';
import { parseBackchannelAuthenticationRequest } from './steps/parse-request';
import { respondBackchannelAuthenticationError } from './steps/respond-error';
import { respondBackchannelAuthentication } from './steps/respond';
import { validateCibaClientScope } from './steps/validate-client-scope';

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
