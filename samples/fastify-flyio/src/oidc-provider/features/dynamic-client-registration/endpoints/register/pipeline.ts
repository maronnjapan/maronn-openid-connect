import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler.js';
import { registrationRequestBodyOf, registrationRequestHeadersOf } from '../../request.js';
import { checkRegistrationRequestHeaders } from './steps/check-request-headers.js';
import { parseRegistrationRequest } from './steps/parse-request.js';
import { respondRegistrationError } from './steps/respond-error.js';
import { respondRegistration } from './steps/respond.js';
import { storeRegisteredClient } from './steps/store-client.js';
import { validateRegistrationMetadata } from './steps/validate-metadata.js';
import { verifyRegistrationAccess } from './steps/verify-initial-access-token.js';
import { resolveRegistrationMetadata } from './steps/verify-software-statement.js';

export const registerRoute = {
  path: '/register',
  handlers: { POST: handleRegistrationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleRegistrationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await register(deps, request));
}

async function register(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    // [verify-initial-access-token] 登録してよいリクエストか確かめる — OIDC Dynamic Client Registration 1.0 §3 / RFC 6750 §3.1
    await verifyRegistrationAccess(deps, registrationRequestHeadersOf(request));

    // [check-request-headers] メディアタイプと本文の大きさを確かめる — RFC 7591 §3.1
    checkRegistrationRequestHeaders(deps, registrationRequestHeadersOf(request));

    // [parse-request] JSON のメタデータを読み取る — RFC 7591 §3.1
    const registration = parseRegistrationRequest(deps, await registrationRequestBodyOf(request));

    // [verify-software-statement] ソフトウェアステートメントを検証して適用する — RFC 7591 §2.3 / §3.1.1
    const metadata = await resolveRegistrationMetadata(deps, registration);

    // [validate-metadata] メタデータを検証してクライアントを組み立てる — RFC 7591 §2 / §2.1
    const client = validateRegistrationMetadata(deps, metadata);

    const dpopClient = undefined;

    const mtlsClient = undefined;

    const postLogoutClient = undefined;

    const backchannelLogoutClient = undefined;

    const frontchannelLogoutClient = undefined;

    // [store-client] 登録数の上限を確かめてクライアントを保存する — RFC 7591 §5
    await storeRegisteredClient(deps, frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);

    // [respond] 201 と登録レスポンスで応答する — RFC 7591 §3.2.1
    return respondRegistration(frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
  } catch (error) {
    return respondRegistrationError(error);
  }
}
