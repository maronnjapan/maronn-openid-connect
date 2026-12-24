import {
  resolveRequestObjectParams,
  type ResolvedRequestObjectParams,
} from '../../../core';
import { getClientKeyResolver, type GetClientKeyResolverDependencies } from '../../../client-jwks-uri';
import type { RegisteredClient } from '../../../config';
import type { AuthorizationRequestInput } from '../../../endpoints/authorize/outcome';
import { step } from '../../../endpoints/step';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'resolve-request-object',
  endpoint: 'authorize',
  feature: 'request-object',
  kind: 'resolve',
  label: 'リクエストオブジェクトを検証し、その値で上書きする',
  spec: 'OIDC Core 1.0 §6.1',
  function: 'resolveRequestObject',
  consumes: ['params', 'client'],
  produces: ['effectiveParams', 'requestObjectClaims'],
  removable: false,
});

export async function resolveRequestObject(
  deps: Pick<ProviderDependencies, 'config'> & GetClientKeyResolverDependencies,
  params: AuthorizationRequestInput,
  client: RegisteredClient,
): Promise<ResolvedRequestObjectParams> {
  const config = deps.config;
  const clientKeyResolver = getClientKeyResolver(deps);
  // [^request-object.resolve-request-object.1]
  return resolveRequestObjectParams(params, {
    loadJwks: ({ kid }) => clientKeyResolver.findClientKeys(client.clientId, 'request_object', { kid }),
    supportedSigningAlgs: [...config.requestObjectSigningAlgValuesSupported],
    allowUnsigned: config.allowUnsignedRequestObject,
    requestObjectSigningAlg: client.requestObjectSigningAlg,
  });
}
