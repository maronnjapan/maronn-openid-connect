import { validateRegisteredRedirectUris } from '../../../core/index.js';
import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';

export const meta = step({
  id: 'validate-post-logout-redirect-uris',
  endpoint: 'register',
  feature: 'rp-initiated-logout',
  kind: 'validate',
  label: 'post_logout_redirect_uris を検証して登録する',
  spec: 'RP-Initiated Logout 1.0 §3.1 / RFC 7591 §2',
  function: 'registerPostLogoutRedirectUris',
  consumes: ['metadata', 'client', 'dpopClient', 'mtlsClient'],
  optional: ['dpopClient', 'mtlsClient'],
  produces: ['postLogoutClient', 'postLogoutRejection'],
  removable: false,
  after: ['validate-metadata', 'validate-dpop-client-metadata', 'validate-mtls-client-metadata'],
  before: ['store-client'],
});

export interface PostLogoutRedirectUrisRegistration<Client> {
  postLogoutClient?: Client;
  postLogoutRejection?: EndpointResponse;
}

export function registerPostLogoutRedirectUris<Client extends { readonly metadata: Readonly<Record<string, unknown>> }>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): PostLogoutRedirectUrisRegistration<Client> {
  const value = 'post_logout_redirect_uris' in client.metadata
    ? client.metadata['post_logout_redirect_uris']
    : metadata['post_logout_redirect_uris'];
  if (value === undefined) return {};
  if (!isRegistrablePostLogoutRedirectUris(value)) {
    return {
      postLogoutRejection: {
        status: 400,
        body: {
          error: 'invalid_client_metadata',
          error_description:
            'post_logout_redirect_uris must be an array of absolute URIs without a fragment that use neither a dangerous scheme nor non-loopback http',
        },
        headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
      },
    };
  }
  return { postLogoutClient: { ...client, metadata: { ...client.metadata, post_logout_redirect_uris: [...value] } } };
}

function isRegistrablePostLogoutRedirectUris(value: unknown): value is string[] {
  if (!Array.isArray(value) || !value.every((uri) => typeof uri === 'string' && isAbsoluteUri(uri))) {
    return false;
  }
  try {
    validateRegisteredRedirectUris(value);
    return true;
  } catch {
    return false;
  }
}

function isAbsoluteUri(uri: string): boolean {
  try {
    new URL(uri);
    return true;
  } catch {
    return false;
  }
}
