import { readBearerToken } from '../../../bearer-token';
import { RegistrationEndpointError } from '../response';
import { step } from '../../../../../endpoints/step';
import type { ProviderDependencies } from '../../../../../dependencies';
import type { RegistrationRequestHeaders } from './check-request-headers';

export const meta = step({
  id: 'verify-initial-access-token',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'validate',
  label: '登録してよいリクエストか確かめる',
  spec: 'OIDC Dynamic Client Registration 1.0 §3 / RFC 6750 §3.1',
  function: 'verifyRegistrationAccess',
  consumes: ['request'],
  produces: [],
  removable: false,
});

export async function verifyRegistrationAccess(
  deps: Pick<ProviderDependencies, 'dynamicClientRegistrationConfig'>,
  input: Pick<RegistrationRequestHeaders, 'authorization'>,
): Promise<void> {
  const config = deps.dynamicClientRegistrationConfig;
  if (config.verifyInitialAccessToken === undefined) return;
  const token = readBearerToken(input.authorization ?? undefined);
  if (token === undefined) {
    throw new RegistrationEndpointError({ status: 401, body: null, headers: { 'WWW-Authenticate': 'Bearer' } });
  }
  if (await config.verifyInitialAccessToken(token, config)) return;
  throw new RegistrationEndpointError({
    status: 401,
    body: null,
    headers: { 'WWW-Authenticate': 'Bearer error="invalid_token"' },
  });
}
