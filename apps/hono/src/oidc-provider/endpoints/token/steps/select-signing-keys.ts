import { selectSigningKeyByAlg, type SigningKey } from '../../../core/index.js';
import type { RegisteredClient } from '../../../config.js';
import { TokenEndpointError } from '../response.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'select-signing-keys',
  endpoint: 'token',
  kind: 'resolve',
  label: '署名鍵を選ぶ',
  spec: 'OIDC Dynamic Client Registration 1.0 §2 (id_token_signed_response_alg)',
  function: 'selectTokenSigningKeys',
  consumes: ['authenticatedClientId'],
  produces: ['signingKey', 'idTokenSigningKey'],
  removable: false,
});

export async function selectTokenSigningKeys(
  deps: Pick<ProviderDependencies, 'tokenClientResolver' | 'signingKeys' | 'idTokenSigningKeys'> & Partial<Pick<ProviderDependencies, 'config'>>,
  authenticatedClientId: string,
): Promise<{ signingKey: SigningKey; idTokenSigningKey: SigningKey }> {
  const tokenClientResolver = deps.tokenClientResolver;
  // [^token.select-signing-keys.1]
  const signingKey: SigningKey = deps.signingKeys[0];

  // [^token.select-signing-keys.2]
  const idTokenSigningKeys = (deps.idTokenSigningKeys as SigningKey[] | undefined) ?? [];
  const registeredClient = (await tokenClientResolver.findClient(authenticatedClientId)) as
    | RegisteredClient
    | null;
  const required = deps.config?.requiredResponseSigningAlg;
  const requestedIdTokenAlg = registeredClient?.idTokenSignedResponseAlg ?? required;
  let idTokenSigningKey: SigningKey;
  try {
    if (required && required !== requestedIdTokenAlg) throw new Error('Unsupported ID Token signing algorithm');
    idTokenSigningKey = selectSigningKeyByAlg(idTokenSigningKeys, requestedIdTokenAlg);
  } catch {
    throw new TokenEndpointError({
      status: 500,
      body: {
        error: 'server_error',
        error_description: `No ID Token signing key registered for alg "${requestedIdTokenAlg ?? 'RS256'}"`,
      },
    });
  }
  return { signingKey, idTokenSigningKey };
}
