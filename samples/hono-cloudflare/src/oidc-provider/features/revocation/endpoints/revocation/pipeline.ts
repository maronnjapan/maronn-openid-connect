import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler.js';
import { revocationRequestOf } from '../../request.js';
import { authenticateRevocationClient } from './steps/authenticate-client.js';
import { parseRevocationRequest } from './steps/parse-request.js';
import { resolveRevocationTokenTarget } from './steps/resolve-token.js';
import { respondRevocationError } from './steps/respond-error.js';
import { respondRevocation } from './steps/respond.js';
import { revokeToken } from './steps/revoke-token.js';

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

    const mutualTls = undefined;

    const authenticatedClientId = await authenticateRevocationClient(deps, params, authorization, mutualTls);

    const { token, resolved } = await resolveRevocationTokenTarget(deps, params, authenticatedClientId);

    await revokeToken(deps, token, resolved, authenticatedClientId);

    return respondRevocation();
  } catch (error) {
    return respondRevocationError(error);
  }
}
