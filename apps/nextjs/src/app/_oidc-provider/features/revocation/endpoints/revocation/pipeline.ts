import { mtlsRequestOf } from '../../../mtls/request';
import { authenticateMtlsRevocationClient } from '../../../mtls/steps/authenticate-mtls-revocation-client';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler';
import { revocationRequestOf } from '../../request';
import { authenticateRevocationClient } from './steps/authenticate-client';
import { parseRevocationRequest } from './steps/parse-request';
import { resolveRevocationTokenTarget } from './steps/resolve-token';
import { respondRevocationError } from './steps/respond-error';
import { respondRevocation } from './steps/respond';
import { revokeToken } from './steps/revoke-token';

export const revocationRoute = {
  path: '/revoke',
  handlers: { POST: handleRevocationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleRevocationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await revoke(deps, request));
}

async function revoke(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    const { params, authorization } = parseRevocationRequest(await revocationRequestOf(request));

    const mutualTls = await authenticateMtlsRevocationClient(deps, mtlsRequestOf(request), params);

    const authenticatedClientId = await authenticateRevocationClient(deps, params, authorization, mutualTls);

    const { token, resolved } = await resolveRevocationTokenTarget(deps, params, authenticatedClientId);

    await revokeToken(deps, token, resolved, authenticatedClientId);

    return respondRevocation();
  } catch (error) {
    return respondRevocationError(error);
  }
}
