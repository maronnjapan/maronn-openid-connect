import { introspectionAcceptOf } from '../../../jwt-introspection-response/request.js';
import { signIntrospectionResponse } from '../../../jwt-introspection-response/steps/sign-response.js';
import { mtlsRequestOf } from '../../../mtls/request.js';
import { authenticateMtlsIntrospectionClient } from '../../../mtls/steps/authenticate-mtls-introspection-client.js';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler.js';
import { introspectionRequestOf } from '../../request.js';
import { authenticateIntrospectionClient } from './steps/authenticate-client.js';
import { describeIntrospectedToken } from './steps/build-response.js';
import { parseIntrospectionRequest } from './steps/parse-request.js';
import { resolveIntrospectedToken } from './steps/resolve-token.js';
import { respondIntrospectionError } from './steps/respond-error.js';
import { respondIntrospection } from './steps/respond.js';

export const introspectionRoute = {
  path: '/introspect',
  handlers: { POST: handleIntrospectionRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleIntrospectionRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await introspect(deps, request));
}

async function introspect(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    const { params, authorization } = parseIntrospectionRequest(await introspectionRequestOf(request));

    const mutualTls = await authenticateMtlsIntrospectionClient(deps, mtlsRequestOf(request), params);

    const authenticatedClientId = await authenticateIntrospectionClient(deps, params, authorization, mutualTls);

    const resolved = await resolveIntrospectedToken(deps, params, authenticatedClientId);

    const introspection = describeIntrospectedToken(resolved);

    const signed = await signIntrospectionResponse(deps, introspectionAcceptOf(request), introspection, authenticatedClientId);
    if (signed) return signed;

    return respondIntrospection({ status: 200, body: introspection });
  } catch (error) {
    return respondIntrospectionError(error);
  }
}
