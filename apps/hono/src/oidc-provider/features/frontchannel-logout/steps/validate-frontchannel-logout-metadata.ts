import { isRegistrableFrontChannelLogoutUri } from '../logout-uri.js';
import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';

export const meta = step({
  id: 'validate-frontchannel-logout-metadata',
  endpoint: 'register',
  feature: 'frontchannel-logout',
  kind: 'validate',
  label: 'フロントチャネルのログアウトのメタデータを検証して登録する',
  spec: 'OIDC Front-Channel Logout 1.0 §2 / RFC 7591 §2',
  function: 'registerFrontchannelLogoutMetadata',
  consumes: ['metadata', 'client', 'dpopClient', 'mtlsClient', 'postLogoutClient', 'backchannelLogoutClient'],
  optional: ['dpopClient', 'mtlsClient', 'postLogoutClient', 'backchannelLogoutClient'],
  produces: ['frontchannelLogoutClient', 'frontchannelLogoutRejection'],
  removable: false,
  after: [
    'validate-metadata',
    'validate-dpop-client-metadata',
    'validate-mtls-client-metadata',
    'validate-post-logout-redirect-uris',
    'validate-backchannel-logout-metadata',
  ],
  before: ['store-client'],
});

export interface FrontchannelLogoutMetadataRegistration<Client> {
  frontchannelLogoutClient?: Client;
  frontchannelLogoutRejection?: EndpointResponse;
}

export function registerFrontchannelLogoutMetadata<
  Client extends {
    readonly clientType: 'confidential' | 'public';
    readonly redirectUris: readonly string[];
    readonly metadata: Readonly<Record<string, unknown>>;
  },
>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): FrontchannelLogoutMetadataRegistration<Client> {
  const uri = registeredValueOf(metadata, client, 'frontchannel_logout_uri');
  const sessionRequired = registeredValueOf(metadata, client, 'frontchannel_logout_session_required');
  if (
    uri !== undefined
    && (typeof uri !== 'string'
      || !isRegistrableFrontChannelLogoutUri(uri, {
        redirectUris: client.redirectUris,
        allowHttp: client.clientType === 'confidential',
      }))
  ) {
    return {
      frontchannelLogoutRejection: invalidClientMetadata(
        'frontchannel_logout_uri must be an absolute URI without a fragment on the scheme, host and port of a redirect_uri, using https, or http for a confidential client',
      ),
    };
  }
  if (sessionRequired !== undefined && typeof sessionRequired !== 'boolean') {
    return { frontchannelLogoutRejection: invalidClientMetadata('frontchannel_logout_session_required must be a boolean') };
  }
  return {
    frontchannelLogoutClient: {
      ...client,
      metadata: {
        ...client.metadata,
        ...(uri === undefined ? {} : { frontchannel_logout_uri: uri }),
        frontchannel_logout_session_required: sessionRequired ?? false,
      },
    },
  };
}

function registeredValueOf(
  metadata: Readonly<Record<string, unknown>>,
  client: { readonly metadata: Readonly<Record<string, unknown>> },
  name: string,
): unknown {
  return name in client.metadata ? client.metadata[name] : metadata[name];
}

function invalidClientMetadata(description: string): EndpointResponse {
  return {
    status: 400,
    body: { error: 'invalid_client_metadata', error_description: description },
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
  };
}
