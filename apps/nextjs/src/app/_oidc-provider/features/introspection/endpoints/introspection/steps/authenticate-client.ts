import {
  extractClientCredentials,
  requireConfidentialIntrospectionCaller,
  resolveAuthenticatedTokenClient,
  validateClientAuthMethod,
  type MutualTlsClientAuthentication,
} from '../../../../../core';
import { verifyPresentedClientCredential, type VerifyPresentedClientCredentialDependencies } from '../../../../../client-auth';
import { step } from '../../../../../endpoints/step';
import type { ProviderDependencies } from '../../../../../dependencies';

export const meta = step({
  id: 'authenticate-client',
  endpoint: 'introspection',
  feature: 'introspection',
  kind: 'validate',
  label: 'コンフィデンシャルクライアントを認証する',
  spec: 'RFC 7662 §2.1 / OAuth 2.1 §2.3',
  function: 'authenticateIntrospectionClient',
  consumes: ['params', 'authorization', 'mutualTls'],
  optional: ['mutualTls'],
  produces: ['authenticatedClientId'],
  removable: false,
});

export async function authenticateIntrospectionClient(
  deps: Pick<ProviderDependencies, 'tokenClientResolver'> & VerifyPresentedClientCredentialDependencies,
  params: Record<string, string>,
  authorization: string,
  mutualTls?: MutualTlsClientAuthentication,
): Promise<string> {
  const tokenClientResolver = deps.tokenClientResolver;
  const presentedCredentials = extractClientCredentials({
    params,
    authorizationHeader: authorization,
    mutualTls,
  });
  const introspectingClient = await resolveAuthenticatedTokenClient(
    presentedCredentials.clientId,
    tokenClientResolver,
  );
  validateClientAuthMethod(introspectingClient, presentedCredentials);
  await verifyPresentedClientCredential(deps, introspectingClient, presentedCredentials, '/introspect');
  requireConfidentialIntrospectionCaller(introspectingClient);
  return presentedCredentials.clientId;
}
