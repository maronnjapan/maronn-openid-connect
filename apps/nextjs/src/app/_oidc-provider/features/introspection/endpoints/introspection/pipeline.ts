import { introspectionAcceptOf } from '../../../jwt-introspection-response/request';
import { signIntrospectionResponse } from '../../../jwt-introspection-response/steps/sign-response';
import { mtlsRequestOf } from '../../../mtls/request';
import { authenticateMtlsIntrospectionClient } from '../../../mtls/steps/authenticate-mtls-introspection-client';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler';
import { introspectionRequestOf } from '../../request';
import { authenticateIntrospectionClient } from './steps/authenticate-client';
import { describeIntrospectedToken } from './steps/build-response';
import { parseIntrospectionRequest } from './steps/parse-request';
import { resolveIntrospectedToken } from './steps/resolve-token';
import { respondIntrospectionError } from './steps/respond-error';
import { respondIntrospection } from './steps/respond';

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
