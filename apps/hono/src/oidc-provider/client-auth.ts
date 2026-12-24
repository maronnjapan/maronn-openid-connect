import {
  TokenError,
  TokenErrorCode,
  consumeClientAssertionJti,
  decodeClientAssertion,
  isMutualTlsClientAuthMethod,
  loadClientAssertionKeys,
  validateClientAssertionAlg,
  validateClientAssertionClaims,
  verifyClientAssertionSignature,
  verifyClientSecret,
  type PresentedClientCredentials,
  type TokenClientInfo,
} from './core/index.js';
import { getClientKeyResolver, type GetClientKeyResolverDependencies } from './client-jwks-uri.js';
import type { ProviderConfig } from './config.js';
import { PUBLIC_CLIENT_AUTH_METHOD } from './confidential-clients.js';
import { mtlsEndpointAliasOf } from './mtls-endpoint-aliases.js';
import type { ClientAssertionJtiStorage } from './store.js';
import type { ProviderDependencies } from './dependencies.js';

export type VerifyPresentedClientCredentialDependencies = VerifyPrivateKeyJwtAssertionDependencies;

export async function verifyPresentedClientCredential(
  deps: VerifyPresentedClientCredentialDependencies,
  client: TokenClientInfo,
  presented: PresentedClientCredentials,
  endpointPath: string,
): Promise<void> {
  // [^client-auth.1]
  rejectPublicClient(deps.config, presented);
  const allowed = deps.config.allowedClientAuthMethods;
  if (allowed && !allowed.includes(presented.method)) {
    throw new TokenError(TokenErrorCode.InvalidClient, 'Unsupported authentication method');
  }
  if (presented.method === 'private_key_jwt') {
    await verifyPrivateKeyJwtAssertion(deps, client, presented.clientAssertion ?? '', endpointPath);
    return;
  }
  // [^client-auth.2]
  if (isMutualTlsClientAuthMethod(presented.method)) return;
  // [^client-auth.3]
  await verifyClientSecret(client, presented.clientSecret);
}

export type VerifyPrivateKeyJwtAssertionDependencies = Pick<ProviderDependencies, 'config' | 'clientAssertionJtiStore'> & GetClientKeyResolverDependencies;

export async function verifyPrivateKeyJwtAssertion(
  deps: VerifyPrivateKeyJwtAssertionDependencies,
  client: TokenClientInfo,
  clientAssertion: string,
  endpointPath: string,
): Promise<void> {
  const config: ProviderConfig = deps.config;
  const jtiStore: ClientAssertionJtiStorage = deps.clientAssertionJtiStore;

  // [^client-auth.4]
  const decoded = decodeClientAssertion(clientAssertion);
  validateClientAssertionAlg(decoded.alg, {
    supportedAlgs: config.tokenEndpointAuthSigningAlgValuesSupported,
    ...(client.tokenEndpointAuthSigningAlg === undefined ? {} : { registeredAlg: client.tokenEndpointAuthSigningAlg }),
  });

  // [^client-auth.5]
  requireStringAudienceWhenIssuerOnly(config, decoded.claims);
  const { jti, replayWindowEndsAt } = validateClientAssertionClaims(decoded.claims, {
    clientId: client.clientId,
    audiences: clientAssertionAudiencesOf(config, endpointPath),
    now: Math.floor(Date.now() / 1000),
  });

  // [^client-auth.6]
  const jwks = await loadClientAssertionKeys(getClientKeyResolver(deps), client.clientId, decoded.kid);
  await verifyClientAssertionSignature(decoded, jwks);

  // [^client-auth.7]
  await consumeClientAssertionJti(jtiStore, { clientId: client.clientId, jti, replayWindowEndsAt });
}

export function clientAssertionAudiencesOf(
  config: Pick<ProviderConfig, 'issuer' | 'mtlsEndpointAliases' | 'requireIssuerAsClientAssertionAudience'>,
  endpointPath: string,
): string[] {
  if (config.requireIssuerAsClientAssertionAudience) return [config.issuer];
  const alias = mtlsEndpointAliasOf(config, endpointPath);
  return [`${config.issuer}${endpointPath}`, config.issuer, ...(alias === undefined ? [] : [alias])];
}

export function requireStringAudienceWhenIssuerOnly(
  config: Pick<ProviderConfig, 'requireIssuerAsClientAssertionAudience'>,
  claims: Readonly<Record<string, unknown>>,
): void {
  if (!config.requireIssuerAsClientAssertionAudience) return;
  if (typeof claims['aud'] !== 'string') {
    throw new TokenError(TokenErrorCode.InvalidClient, 'client_assertion aud must be the issuer identifier as a single string');
  }
}

export function rejectPublicClient(
  config: Pick<ProviderConfig, 'requireConfidentialClients'>,
  presented: Pick<PresentedClientCredentials, 'method'>,
): void {
  if (config.requireConfidentialClients && presented.method === PUBLIC_CLIENT_AUTH_METHOD) {
    throw new TokenError(TokenErrorCode.InvalidClient, 'This authorization server supports confidential clients only');
  }
}
