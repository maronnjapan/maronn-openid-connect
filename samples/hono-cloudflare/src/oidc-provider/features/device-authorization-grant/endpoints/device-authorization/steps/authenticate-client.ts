import {
  extractClientCredentials,
  resolveAuthenticatedTokenClient,
  validateClientAuthMethod,
  type MutualTlsClientAuthentication,
  type TokenClientInfo,
} from '../../../../../core/index.js';
import { verifyPresentedClientCredential, type VerifyPresentedClientCredentialDependencies } from '../../../../../client-auth.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'authenticate-client',
  endpoint: 'device-authorization',
  feature: 'device-authorization-grant',
  kind: 'validate',
  label: 'クライアントを認証する',
  spec: 'RFC 8628 §3.1 / RFC 6749 §3.2.1',
  function: 'authenticateDeviceClient',
  consumes: ['params', 'authorization', 'mutualTls'],
  optional: ['mutualTls'],
  produces: ['client'],
  removable: false,
});

export async function authenticateDeviceClient(
  deps: Pick<ProviderDependencies, 'tokenClientResolver'> & VerifyPresentedClientCredentialDependencies,
  params: Record<string, string>,
  authorization: string,
  mutualTls?: MutualTlsClientAuthentication,
): Promise<TokenClientInfo> {
  const tokenClientResolver = deps.tokenClientResolver;
  const presentedCredentials = extractClientCredentials({
    params,
    authorizationHeader: authorization,
    mutualTls,
  });
  const client = await resolveAuthenticatedTokenClient(
    presentedCredentials.clientId,
    tokenClientResolver,
  );
  validateClientAuthMethod(client, presentedCredentials);
  await verifyPresentedClientCredential(deps, client, presentedCredentials, '/device_authorization');
  return client;
}
