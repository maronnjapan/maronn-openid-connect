import {
  fetchRequestObjectByReference,
  isRequestUriError,
  resolveRequestUriParams,
} from '../../../core/index.js';
import type { ProviderConfig, RegisteredClient } from '../../../config.js';
import type { AuthorizationRequestInput } from '../../../endpoints/authorize/outcome.js';
import { step } from '../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'fetch-request-uri',
  endpoint: 'authorize',
  feature: 'request-object',
  kind: 'resolve',
  label: 'request_uri からリクエストオブジェクトを取得する',
  spec: 'OIDC Core 1.0 §6.2',
  function: 'fetchRequestUri',
  consumes: ['params', 'client'],
  produces: ['params'],
  removable: false,
});

export async function fetchRequestUri(
  deps: Pick<ProviderDependencies, 'config' | 'outboundFetch'>,
  params: AuthorizationRequestInput,
  client: RegisteredClient,
): Promise<AuthorizationRequestInput> {
  const config: ProviderConfig = deps.config;
  if (params.request_uri === undefined || !config.requestUriParameterSupported) {
    return params;
  }
  const outboundFetch: typeof fetch | undefined = deps.outboundFetch;
  const resolved = await resolveRequestUriParams(params, {
    ...(config.requireRequestUriRegistration ? { registeredRequestUris: client.requestUris ?? [] } : {}),
    async load(uri) {
      try {
        return await fetchRequestObjectByReference(uri, {
          ...(outboundFetch === undefined ? {} : { fetch: outboundFetch }),
          timeoutMs: config.requestUriTimeoutMs,
          maxBytes: config.requestUriMaxBytes,
          policy: { allowInsecure: config.allowInsecureRequestUri, maxLength: config.requestUriMaxLength },
        });
      } catch (error) {
        if (isRequestUriError(error)) {
          console.warn(`[oidc-provider] could not fetch the request_uri at ${hostOf(uri)}: ${error.message}`);
        }
        throw error;
      }
    },
  });
  return resolved as AuthorizationRequestInput;
}

function hostOf(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return '(an invalid URL)';
  }
}
