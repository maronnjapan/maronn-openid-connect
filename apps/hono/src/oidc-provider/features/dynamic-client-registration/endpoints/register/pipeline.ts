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
    await verifyRegistrationAccess(deps, registrationRequestHeadersOf(request));

    checkRegistrationRequestHeaders(deps, registrationRequestHeadersOf(request));

    const registration = parseRegistrationRequest(deps, await registrationRequestBodyOf(request));

    const metadata = await resolveRegistrationMetadata(deps, registration);

    const client = validateRegistrationMetadata(deps, metadata);

    const { dpopClient, dpopRejection } = registerDpopClientMetadata(metadata, client);
    if (dpopRejection) return dpopRejection;

    const { mtlsClient, mtlsRejection } = registerMtlsClientMetadata(metadata, dpopClient ?? client);
    if (mtlsRejection) return mtlsRejection;

    const { postLogoutClient, postLogoutRejection } = registerPostLogoutRedirectUris(metadata, mtlsClient ?? dpopClient ?? client);
    if (postLogoutRejection) return postLogoutRejection;

    const { backchannelLogoutClient, backchannelLogoutRejection } = registerBackchannelLogoutMetadata(metadata, postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
    if (backchannelLogoutRejection) return backchannelLogoutRejection;

    const { frontchannelLogoutClient, frontchannelLogoutRejection } = registerFrontchannelLogoutMetadata(metadata, backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
    if (frontchannelLogoutRejection) return frontchannelLogoutRejection;

    await storeRegisteredClient(deps, frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);

    return respondRegistration(frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
  } catch (error) {
    return respondRegistrationError(error);
  }
}
