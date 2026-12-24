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
    // [parse-request] デバイス認可リクエストを解析する — RFC 8628 §3.1
    const { params, authorization } = parseDeviceAuthorizationRequest(await deviceAuthorizationRequestOf(request));

    // [authenticate-mtls-device-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsDeviceClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] クライアントを認証する — RFC 8628 §3.1 / RFC 6749 §3.2.1
    const client = await authenticateDeviceClient(deps, params, authorization, mutualTls);

    // [validate-request] 登録済みのグラントとスコープを検証する — RFC 8628 §3.1 / RFC 7591 §2 / OIDC Core 1.0 §11
    const scope = validateDeviceAuthorizationRequest(deps, params, client);

    // [issue-device-code] device_code と user_code を発行する — RFC 8628 §3.2 / §5.2
    const record = await issueDeviceCodes(deps, client, scope);

    // [respond] デバイス認可レスポンスで応答する（no-store） — RFC 8628 §3.2
    return respondDeviceAuthorization(deps, record);
  } catch (error) {
    return respondDeviceAuthorizationError(error);
  }
}
