import { registerBackchannelLogoutMetadata } from '../../../backchannel-logout/steps/validate-backchannel-logout-metadata.js';
import { registerDpopClientMetadata } from '../../../dpop/steps/validate-dpop-client-metadata.js';
import { registerFrontchannelLogoutMetadata } from '../../../frontchannel-logout/steps/validate-frontchannel-logout-metadata.js';
import { registerMtlsClientMetadata } from '../../../mtls/steps/validate-mtls-client-metadata.js';
import { registerPostLogoutRedirectUris } from '../../../rp-initiated-logout/steps/validate-post-logout-redirect-uris.js';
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

    // [validate-dpop-client-metadata] (feature: dpop) dpop_bound_access_tokens を検証して登録する — RFC 9449 §5.2 / RFC 7591 §2
    const { dpopClient, dpopRejection } = registerDpopClientMetadata(metadata, client);
    if (dpopRejection) return dpopRejection;

    // [validate-mtls-client-metadata] (feature: mtls) mTLS のクライアントメタデータを検証して登録する — RFC 8705 §2.1.2 / §3.4 / RFC 7591 §2
    const { mtlsClient, mtlsRejection } = registerMtlsClientMetadata(metadata, dpopClient ?? client);
    if (mtlsRejection) return mtlsRejection;

    // [validate-post-logout-redirect-uris] (feature: rp-initiated-logout) post_logout_redirect_uris を検証して登録する — RP-Initiated Logout 1.0 §3.1 / RFC 7591 §2
    const { postLogoutClient, postLogoutRejection } = registerPostLogoutRedirectUris(metadata, mtlsClient ?? dpopClient ?? client);
    if (postLogoutRejection) return postLogoutRejection;

    // [validate-backchannel-logout-metadata] (feature: backchannel-logout) バックチャネルのログアウトのメタデータを検証して登録する — OIDC Back-Channel Logout 1.0 §2.2 / RFC 7591 §2
    const { backchannelLogoutClient, backchannelLogoutRejection } = registerBackchannelLogoutMetadata(metadata, postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
    if (backchannelLogoutRejection) return backchannelLogoutRejection;

    // [validate-frontchannel-logout-metadata] (feature: frontchannel-logout) フロントチャネルのログアウトのメタデータを検証して登録する — OIDC Front-Channel Logout 1.0 §2 / RFC 7591 §2
    const { frontchannelLogoutClient, frontchannelLogoutRejection } = registerFrontchannelLogoutMetadata(metadata, backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
    if (frontchannelLogoutRejection) return frontchannelLogoutRejection;

    // [store-client] 登録数の上限を確かめてクライアントを保存する — RFC 7591 §5
    await storeRegisteredClient(deps, frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);

    // [respond] 201 と登録レスポンスで応答する — RFC 7591 §3.2.1
    return respondRegistration(frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
  } catch (error) {
    return respondRegistrationError(error);
  }
}
