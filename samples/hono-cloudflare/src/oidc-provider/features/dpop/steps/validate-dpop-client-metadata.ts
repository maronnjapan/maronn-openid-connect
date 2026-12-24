import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';

export const meta = step({
  id: 'validate-dpop-client-metadata',
  endpoint: 'register',
  feature: 'dpop',
  kind: 'validate',
  label: 'dpop_bound_access_tokens を検証して登録する',
  spec: 'RFC 9449 §5.2 / RFC 7591 §2',
  function: 'registerDpopClientMetadata',
  consumes: ['metadata', 'client'],
  produces: ['dpopClient', 'dpopRejection'],
  removable: false,
  after: ['validate-metadata'],
  before: ['store-client'],
});

export interface DpopClientRegistration<Client> {
  dpopClient?: Client;
  dpopRejection?: EndpointResponse;
}

export function registerDpopClientMetadata<Client extends { readonly metadata: Readonly<Record<string, unknown>> }>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): DpopClientRegistration<Client> {
  const value = 'dpop_bound_access_tokens' in client.metadata
    ? client.metadata['dpop_bound_access_tokens']
    : metadata['dpop_bound_access_tokens'];
  if (value !== undefined && typeof value !== 'boolean') {
    return {
      dpopRejection: {
        status: 400,
        body: { error: 'invalid_client_metadata', error_description: 'dpop_bound_access_tokens must be a boolean' },
        headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
      },
    };
  }
  return { dpopClient: { ...client, metadata: { ...client.metadata, dpop_bound_access_tokens: value ?? false } } };
}
