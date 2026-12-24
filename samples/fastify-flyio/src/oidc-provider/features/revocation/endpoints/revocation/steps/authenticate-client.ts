import {
  extractClientCredentials,
  resolveAuthenticatedTokenClient,
  validateClientAuthMethod,
  type MutualTlsClientAuthentication,
} from '../../../../../core/index.js';
import { verifyPresentedClientCredential, type VerifyPresentedClientCredentialDependencies } from '../../../../../client-auth.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'authenticate-client',
  endpoint: 'revocation',
  feature: 'revocation',
  kind: 'validate',
  label: 'クライアントを認証する',
  spec: 'RFC 7009 §2.1 / OAuth 2.1 §2.3',
  function: 'authenticateRevocationClient',
  consumes: ['params', 'authorization', 'mutualTls'],
  optional: ['mutualTls'],
  produces: ['authenticatedClientId'],
  removable: false,
});

export async function authenticateRevocationClient(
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
  const revokingClient = await resolveAuthenticatedTokenClient(
    presentedCredentials.clientId,
    tokenClientResolver,
  );
  validateClientAuthMethod(revokingClient, presentedCredentials);
  await verifyPresentedClientCredential(deps, revokingClient, presentedCredentials, '/revoke');
  return presentedCredentials.clientId;
}
