import {
  extractClientCredentials,
  resolveAuthenticatedTokenClient,
  validateClientAuthMethod,
  type MutualTlsClientAuthentication,
  type TokenClientInfo,
} from '../../../core/index.js';
import { verifyPresentedClientCredential, type VerifyPresentedClientCredentialDependencies } from '../../../client-auth.js';
import type { TokenRequestBody } from '../response.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'authenticate-client',
  endpoint: 'token',
  kind: 'validate',
  label: 'クライアントを認証する',
  spec: 'OAuth 2.1 §2.3 / OIDC Core 1.0 §9',
  function: 'authenticateTokenClient',
  consumes: ['params', 'authorization', 'mutualTls'],
  optional: ['mutualTls'],
  produces: ['tokenClient', 'authenticatedClientId'],
  removable: false,
});

export async function authenticateTokenClient(
  deps: Pick<ProviderDependencies, 'tokenClientResolver'> & VerifyPresentedClientCredentialDependencies,
  params: TokenRequestBody,
  authorization: string,
  mutualTls?: MutualTlsClientAuthentication,
): Promise<{ tokenClient: TokenClientInfo; authenticatedClientId: string }> {
  const tokenClientResolver = deps.tokenClientResolver;

  // [^token.authenticate-client.1]
  const presentedCredentials = extractClientCredentials({
    params,
    authorizationHeader: authorization,
    mutualTls,
  });

  // [^token.authenticate-client.2]
  const tokenClient = await resolveAuthenticatedTokenClient(
    presentedCredentials.clientId,
    tokenClientResolver,
  );

  // [^token.authenticate-client.3]
  validateClientAuthMethod(tokenClient, presentedCredentials);

  // [^token.authenticate-client.4]
  await verifyPresentedClientCredential(deps, tokenClient, presentedCredentials, '/token');

  return { tokenClient, authenticatedClientId: presentedCredentials.clientId };
}
