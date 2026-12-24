import {
  resolveClientForAuthorization,
  validateRegisteredRedirectUris,
  type ClientInfo,
} from '../../../core';
import type { AuthorizationRequestInput } from '../outcome';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'resolve-client',
  endpoint: 'authorize',
  kind: 'resolve',
  label: 'クライアントを特定する',
  spec: 'OAuth 2.1 §4.1.2.1 / RFC 8252 §8',
  function: 'resolveAuthorizationClient',
  consumes: ['params'],
  produces: ['client'],
  removable: false,
});

export async function resolveAuthorizationClient(
  deps: Pick<ProviderDependencies, 'clientResolver'>,
  params: AuthorizationRequestInput,
): Promise<ClientInfo> {
  const clientResolver = deps.clientResolver;
  const client = await resolveClientForAuthorization(params, clientResolver);
  validateRegisteredRedirectUris(client.redirectUris);
  return client;
}
