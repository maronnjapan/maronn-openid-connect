import {
  resolveClientForAuthorization,
  validateRegisteredRedirectUris,
  type ClientInfo,
} from '../../../core/index.js';
import type { AuthorizationRequestInput } from '../outcome.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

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
