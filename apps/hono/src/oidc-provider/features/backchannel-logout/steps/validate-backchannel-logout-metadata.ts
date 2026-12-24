import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';

export const meta = step({
  id: 'validate-backchannel-logout-metadata',
  endpoint: 'register',
  feature: 'backchannel-logout',
  kind: 'validate',
  label: 'バックチャネルのログアウトのメタデータを検証して登録する',
  spec: 'OIDC Back-Channel Logout 1.0 §2.2 / RFC 7591 §2',
  function: 'registerBackchannelLogoutMetadata',
  consumes: ['metadata', 'client', 'dpopClient', 'mtlsClient', 'postLogoutClient'],
  optional: ['dpopClient', 'mtlsClient', 'postLogoutClient'],
  produces: ['backchannelLogoutClient', 'backchannelLogoutRejection'],
  removable: false,
  after: ['validate-metadata', 'validate-dpop-client-metadata', 'validate-mtls-client-metadata', 'validate-post-logout-redirect-uris'],
  before: ['store-client'],
});

export interface BackchannelLogoutMetadataRegistration<Client> {
  backchannelLogoutClient?: Client;
  backchannelLogoutRejection?: EndpointResponse;
}

export function registerBackchannelLogoutMetadata<
  Client extends { readonly clientType: 'confidential' | 'public'; readonly metadata: Readonly<Record<string, unknown>> },
>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): BackchannelLogoutMetadataRegistration<Client> {
  const uri = registeredValueOf(metadata, client, 'backchannel_logout_uri');
  const sessionRequired = registeredValueOf(metadata, client, 'backchannel_logout_session_required');
  if (uri !== undefined && (typeof uri !== 'string' || !isRegistrableBackchannelLogoutUri(uri, client.clientType === 'confidential'))) {
    return {
      backchannelLogoutRejection: invalidClientMetadata(
        'backchannel_logout_uri must be an absolute URI without a fragment that uses https, or http for a confidential client',
      ),
    };
  }
  if (sessionRequired !== undefined && typeof sessionRequired !== 'boolean') {
    return { backchannelLogoutRejection: invalidClientMetadata('backchannel_logout_session_required must be a boolean') };
  }
  return {
    backchannelLogoutClient: {
      ...client,
      metadata: {
        ...client.metadata,
        ...(uri === undefined ? {} : { backchannel_logout_uri: uri }),
        backchannel_logout_session_required: sessionRequired ?? false,
      },
    },
  };
}

function isRegistrableBackchannelLogoutUri(uri: string, allowHttp: boolean): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (uri.includes('#')) return false;
  return url.protocol === 'https:' || (allowHttp && url.protocol === 'http:');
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
