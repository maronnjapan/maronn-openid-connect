import { buildProviderMetadata } from '../../../core/index.js';
import { acceptedClientAuthMethods } from '../../../confidential-clients.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { features } from '../../../features/enabled.js';
import { discoveryOf, tokenGrantsOf } from '../../../features/feature.js';
import { ADVERTISED_SCOPES } from '../../../scopes.js';
import { supportedResponseTypes } from '../../authorize/response-type.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'build-metadata',
  endpoint: 'discovery',
  kind: 'transform',
  label: 'OP のメタデータを組み立てる',
  spec: 'OIDC Discovery 1.0 §3 / RFC 8414',
  function: 'buildDiscoveryMetadata',
  consumes: ['idTokenSigningKeys', 'userinfoSigningAlgValues'],
  produces: ['metadata'],
  removable: false,
});

export function buildDiscoveryMetadata(
  deps: Pick<ProviderDependencies, 'config'>,
  input: { idTokenSigningKeys: CryptoKey[]; userinfoSigningAlgValues: string[] },
): Record<string, unknown> {
  const { idTokenSigningKeys, userinfoSigningAlgValues } = input;
  const { config } = deps;
  const issuer = config.issuer;

  const metadata = buildProviderMetadata({
    issuer,
    authorizationEndpoint: `${issuer}/authorize`,
    tokenEndpoint: `${issuer}/token`,
    jwksUri: `${issuer}/.well-known/jwks.json`,
    responseTypesSupported: supportedResponseTypes(config),
    responseModesSupported: ['query'],
    subjectTypesSupported: ['public'],
    idTokenSigningKeys,
    userinfoEndpoint: `${issuer}/userinfo`,
    scopesSupported: [...ADVERTISED_SCOPES],
    claimTypesSupported: ['normal'],
    claimsSupported: [
      'sub',
      'iss',
      'aud',
      'exp',
      'iat',
      'auth_time',
      'nonce',
      'acr',
      'amr',
      'azp',
      'at_hash',
      'name',
      'family_name',
      'given_name',
      'middle_name',
      'nickname',
      'preferred_username',
      'profile',
      'picture',
      'website',
      'gender',
      'birthdate',
      'zoneinfo',
      'locale',
      'updated_at',
      'email',
      'email_verified',
      'address',
      'phone_number',
      'phone_number_verified',
    ],
    grantTypesSupported: ['authorization_code', ...tokenGrantsOf(features)],
    tokenEndpointAuthMethodsSupported: acceptedClientAuthMethods(config, [
      'client_secret_basic',
      'client_secret_post',
      'private_key_jwt',
      'none',
    ]),
    tokenEndpointAuthSigningAlgValuesSupported: [...config.tokenEndpointAuthSigningAlgValuesSupported],
    userinfoSigningAlgValuesSupported: userinfoSigningAlgValues,
    requestParameterSupported: false,
    requestUriParameterSupported: false,
    claimsParameterSupported: true,
    authorizationResponseIssParameterSupported: true,
  });

  // [^discovery.build-metadata.1]
  const merged = discoveryOf(
    features,
    { ...metadata, code_challenge_methods_supported: ['S256'] },
    issuer,
    config,
  );

  // [^discovery.build-metadata.2]
  const allowed = config.allowedClientAuthMethods;
  if (allowed) {
    const methods = (merged.token_endpoint_auth_methods_supported as string[]).filter(method => allowed.includes(method));
    for (const endpoint of ['token', 'introspection', 'revocation']) {
      const name = endpoint + '_endpoint_auth_methods_supported';
      if (name in merged) merged[name] = methods;
    }
  }
  if (config.requiredResponseSigningAlg) {
    merged.id_token_signing_alg_values_supported = [config.requiredResponseSigningAlg];
    merged.userinfo_signing_alg_values_supported = [config.requiredResponseSigningAlg];
  }
  return Object.fromEntries(
    Object.entries(merged).filter(([, value]) => !(Array.isArray(value) && value.length === 0)),
  );
}
