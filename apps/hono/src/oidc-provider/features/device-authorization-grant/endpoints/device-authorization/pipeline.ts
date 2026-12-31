import { mtlsRequestOf } from '../../../mtls/request.js';
import { authenticateMtlsDeviceClient } from '../../../mtls/steps/authenticate-mtls-device-client.js';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler.js';
import { deviceAuthorizationRequestOf } from '../../request.js';
import { authenticateDeviceClient } from './steps/authenticate-client.js';
import { issueDeviceCodes } from './steps/issue-device-code.js';
import { parseDeviceAuthorizationRequest } from './steps/parse-request.js';
import { respondDeviceAuthorizationError } from './steps/respond-error.js';
import { respondDeviceAuthorization } from './steps/respond.js';
import { validateDeviceAuthorizationRequest } from './steps/validate-request.js';

export const deviceAuthorizationRoute = {
  path: '/device_authorization',
  handlers: { POST: handleDeviceAuthorizationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleDeviceAuthorizationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await authorizeDevice(deps, request));
}

async function authorizeDevice(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    const { params, authorization } = parseDeviceAuthorizationRequest(await deviceAuthorizationRequestOf(request));

    const mutualTls = await authenticateMtlsDeviceClient(deps, mtlsRequestOf(request), params);

    const client = await authenticateDeviceClient(deps, params, authorization, mutualTls);

    const scope = validateDeviceAuthorizationRequest(deps, params, client);

    const record = await issueDeviceCodes(deps, client, scope);

    return respondDeviceAuthorization(deps, record);
  } catch (error) {
    return respondDeviceAuthorizationError(error);
  }
}
