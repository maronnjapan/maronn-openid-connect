import { getJwaAlgorithm, responseTypeIncludes, type SigningKey } from '../../../../../core/index.js';
import {
  buildRegisteredClient,
  type DynamicallyRegisteredClient,
} from '../../../registered-client.js';
import { validateClientMetadata } from '../../../registration-request.js';
import type { ProviderConfig } from '../../../../../config.js';
import { acceptedClientAuthMethods } from '../../../../../confidential-clients.js';
import { supportedResponseTypes } from '../../../../../endpoints/authorize/response-type.js';
import { step } from '../../../../../endpoints/step.js';
import { CUSTOM_SCOPES, STANDARD_SCOPES } from '../../../../../scopes.js';
import { features } from '../../../../enabled.js';
import { discoveryOf, tokenGrantsOf } from '../../../../feature.js';
import type { DynamicClientRegistrationConfig } from '../../../config.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'validate-metadata',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'validate',
  label: 'メタデータを検証してクライアントを組み立てる',
  spec: 'RFC 7591 §2 / §2.1',
  function: 'validateRegistrationMetadata',
  consumes: ['metadata'],
  produces: ['client'],
  removable: false,
});

export type ValidateRegistrationMetadataDependencies = Pick<
  ProviderDependencies,
  | 'dynamicClientRegistrationConfig'
  | 'config'
  | 'idTokenSigningKeys'
  | 'userinfoSigningKeys'
>;

export function validateRegistrationMetadata(
  deps: ValidateRegistrationMetadataDependencies,
  metadata: Record<string, unknown>,
): DynamicallyRegisteredClient {
  const config: DynamicClientRegistrationConfig = deps.dynamicClientRegistrationConfig;
  const providerConfig: ProviderConfig = deps.config;
  const responseTypes = supportedResponseTypes(providerConfig);
  const requestObjectSigningAlgs = registrableRequestObjectSigningAlgs(providerConfig);
  const requestUris = requestUriRegistrationPolicyOf(providerConfig);
  const validated = validateClientMetadata(metadata, {
    tokenEndpointAuthMethods: acceptedClientAuthMethods(providerConfig, config.tokenEndpointAuthMethods),
    grantTypes: registrableGrantTypes(config.grantTypes, responseTypes),
    responseTypes,
    scopes: registrableScopes(),
    idTokenSigningAlgValuesSupported: signingAlgsOf(deps.idTokenSigningKeys),
    userinfoSigningAlgValuesSupported: signingAlgsOf(deps.userinfoSigningKeys),
    acceptJwksUri: config.acceptJwksUri,
    allowInsecureJwksUri: providerConfig.allowInsecureClientJwksUri,
    ...(requestObjectSigningAlgs === undefined
      ? {}
      : { requestObjectSigningAlgValuesSupported: requestObjectSigningAlgs }),
    tokenEndpointAuthSigningAlgValuesSupported: providerConfig.tokenEndpointAuthSigningAlgValuesSupported,
    acceptRequestUris: requestUris.accept,
    allowInsecureRequestUris: requestUris.allowInsecure,
    customMetadata: config.customClientMetadata,
  });
  return buildRegisteredClient(validated);
}

export function requestUriRegistrationPolicyOf(config: ProviderConfig): { accept: boolean; allowInsecure: boolean } {
  const advertised = discoveryOf(features, {}, config.issuer, config)['request_uri_parameter_supported'];
  return {
    accept: advertised === true,
    allowInsecure: (config as unknown as Record<string, unknown>)['allowInsecureRequestUri'] === true,
  };
}

export function registrableRequestObjectSigningAlgs(config: ProviderConfig): readonly string[] | undefined {
  const advertised = discoveryOf(features, {}, config.issuer, config)['request_object_signing_alg_values_supported'];
  return Array.isArray(advertised) ? advertised.filter((alg): alg is string => typeof alg === 'string') : undefined;
}

export function registrableGrantTypes(configured: readonly string[], responseTypes: readonly string[]): string[] {
  const offered = ['authorization_code', ...tokenGrantsOf(features)];
  const answersImplicit = responseTypes.some(
    (responseType) => responseTypeIncludes(responseType, 'token') || responseTypeIncludes(responseType, 'id_token'),
  );
  if (answersImplicit) offered.push('implicit');
  return configured.filter((grantType) => offered.includes(grantType));
}

export function registrableScopes(): readonly string[] | undefined {
  return CUSTOM_SCOPES.length === 0 ? undefined : [...STANDARD_SCOPES, ...CUSTOM_SCOPES];
}

function signingAlgsOf(keys: SigningKey[] | undefined): string[] {
  return [...new Set((keys ?? []).map((key) => getJwaAlgorithm(key.privateKey)))];
}
