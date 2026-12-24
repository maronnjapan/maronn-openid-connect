import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';
import { TLS_CLIENT_AUTH_METHOD } from '../client-auth.js';
import { CERTIFICATE_SUBJECT_METADATA, parseIpAddress } from '../subject.js';

export const meta = step({
  id: 'validate-mtls-client-metadata',
  endpoint: 'register',
  feature: 'mtls',
  kind: 'validate',
  label: 'mTLS のクライアントメタデータを検証して登録する',
  spec: 'RFC 8705 §2.1.2 / §3.4 / RFC 7591 §2',
  function: 'registerMtlsClientMetadata',
  consumes: ['metadata', 'client', 'dpopClient'],
  optional: ['dpopClient'],
  produces: ['mtlsClient', 'mtlsRejection'],
  removable: false,
  after: ['validate-metadata', 'validate-dpop-client-metadata'],
  before: ['store-client'],
});

export interface MtlsClientRegistration<Client> {
  mtlsClient?: Client;
  mtlsRejection?: EndpointResponse;
}

const SUBJECT_DN_METADATA = 'tls_client_auth_subject_dn';

export function registerMtlsClientMetadata<Client extends { readonly metadata: Readonly<Record<string, unknown>> }>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): MtlsClientRegistration<Client> {
  const value = 'tls_client_certificate_bound_access_tokens' in client.metadata
    ? client.metadata['tls_client_certificate_bound_access_tokens']
    : metadata['tls_client_certificate_bound_access_tokens'];
  if (value !== undefined && typeof value !== 'boolean') {
    return { mtlsRejection: invalidClientMetadata('tls_client_certificate_bound_access_tokens must be a boolean') };
  }
  const dpopBound = client.metadata['dpop_bound_access_tokens'] === true || metadata['dpop_bound_access_tokens'] === true;
  if (value === true && dpopBound) {
    return {
      mtlsRejection: invalidClientMetadata(
        'tls_client_certificate_bound_access_tokens and dpop_bound_access_tokens must not both be true',
      ),
    };
  }
  const subject = registeredSubjectMetadataOf(metadata, client.metadata);
  if ('rejection' in subject) return { mtlsRejection: invalidClientMetadata(subject.rejection) };
  return {
    mtlsClient: {
      ...client,
      metadata: { ...client.metadata, tls_client_certificate_bound_access_tokens: value ?? false, ...subject.metadata },
    },
  };
}

export function registeredSubjectMetadataOf(
  requested: Readonly<Record<string, unknown>>,
  registered: Readonly<Record<string, unknown>>,
): { metadata: Record<string, string> } | { rejection: string } {
  if (registered['token_endpoint_auth_method'] !== TLS_CLIENT_AUTH_METHOD) return { metadata: {} };
  const valueOf = (name: string): unknown => (name in registered ? registered[name] : requested[name]);
  const names = CERTIFICATE_SUBJECT_METADATA.map((subject) => subject.metadata);
  if (valueOf(SUBJECT_DN_METADATA) !== undefined) {
    return { rejection: `${SUBJECT_DN_METADATA} is not supported: register one of ${names.join(', ')}` };
  }
  const subjects: Record<string, string> = {};
  for (const { kind, metadata: name } of CERTIFICATE_SUBJECT_METADATA) {
    const value = valueOf(name);
    if (value === undefined) continue;
    if (typeof value !== 'string' || value === '') return { rejection: `${name} must be a non-empty string` };
    if (kind === 'ip' && parseIpAddress(value) === undefined) return { rejection: `${name} must be an IPv4 or IPv6 address` };
    subjects[name] = value;
  }
  if (Object.keys(subjects).length !== 1) {
    return { rejection: `A client of ${TLS_CLIENT_AUTH_METHOD} must register exactly one of ${names.join(', ')}` };
  }
  return { metadata: subjects };
}

function invalidClientMetadata(description: string): EndpointResponse {
  return {
    status: 400,
    body: { error: 'invalid_client_metadata', error_description: description },
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
  };
}
