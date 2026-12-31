import { mtlsRequestOf } from '../../../mtls/request';
import { authenticateMtlsDeviceClient } from '../../../mtls/steps/authenticate-mtls-device-client';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler';
import { deviceAuthorizationRequestOf } from '../../request';
import { authenticateDeviceClient } from './steps/authenticate-client';
import { issueDeviceCodes } from './steps/issue-device-code';
import { parseDeviceAuthorizationRequest } from './steps/parse-request';
import { respondDeviceAuthorizationError } from './steps/respond-error';
import { respondDeviceAuthorization } from './steps/respond';
import { validateDeviceAuthorizationRequest } from './steps/validate-request';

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
