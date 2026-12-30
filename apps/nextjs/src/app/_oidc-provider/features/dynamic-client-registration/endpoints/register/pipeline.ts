import { registerBackchannelLogoutMetadata } from '../../../backchannel-logout/steps/validate-backchannel-logout-metadata';
import { registerDpopClientMetadata } from '../../../dpop/steps/validate-dpop-client-metadata';
import { registerFrontchannelLogoutMetadata } from '../../../frontchannel-logout/steps/validate-frontchannel-logout-metadata';
import { registerMtlsClientMetadata } from '../../../mtls/steps/validate-mtls-client-metadata';
import { registerPostLogoutRedirectUris } from '../../../rp-initiated-logout/steps/validate-post-logout-redirect-uris';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler';
import { registrationRequestBodyOf, registrationRequestHeadersOf } from '../../request';
import { checkRegistrationRequestHeaders } from './steps/check-request-headers';
import { parseRegistrationRequest } from './steps/parse-request';
import { respondRegistrationError } from './steps/respond-error';
import { respondRegistration } from './steps/respond';
import { storeRegisteredClient } from './steps/store-client';
import { validateRegistrationMetadata } from './steps/validate-metadata';
import { verifyRegistrationAccess } from './steps/verify-initial-access-token';
import { resolveRegistrationMetadata } from './steps/verify-software-statement';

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
