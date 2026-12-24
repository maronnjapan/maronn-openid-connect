import type { ProviderDependencies } from '../../../../../dependencies.js';
import { RegistrationEndpointError } from '../response.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'check-request-headers',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'validate',
  label: 'メディアタイプと本文の大きさを確かめる',
  spec: 'RFC 7591 §3.1',
  function: 'checkRegistrationRequestHeaders',
  consumes: ['request'],
  produces: [],
  removable: false,
});

export interface RegistrationRequestHeaders {
  authorization: string | null;
  contentType: string | null;
  contentLength: string | null;
}

function isJson(contentType: string): boolean {
  const [mediaType = ''] = contentType.toLowerCase().split(';');
  return mediaType.trim() === 'application/json';
}

export function checkRegistrationRequestHeaders(
  deps: Pick<ProviderDependencies, 'dynamicClientRegistrationConfig'>,
  input: Pick<RegistrationRequestHeaders, 'contentType' | 'contentLength'>,
): void {
  if (!isJson(input.contentType ?? '')) {
    throw new RegistrationEndpointError({
      status: 400,
      body: { error: 'invalid_client_metadata', error_description: 'registration requests must use application/json' },
    });
  }
  const config = deps.dynamicClientRegistrationConfig;
  const declaredLength = Number(input.contentLength ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > config.maxRegistrationBodyBytes) {
    throw new RegistrationEndpointError({
      status: 400,
      body: { error: 'invalid_client_metadata', error_description: 'request body must not exceed the configured maximum size' },
    });
  }
}
