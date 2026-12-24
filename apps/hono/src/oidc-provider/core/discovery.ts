import { getJwaAlgorithm } from './crypto-utils';
import { isLoopbackHostname } from './loopback';
import { assertHasRs256Key } from './signing-key';

export interface ProviderMetadataConfig {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  responseTypesSupported: string[];
  subjectTypesSupported: string[];
  idTokenSigningKeys: CryptoKey[];

  userinfoEndpoint?: string;
  registrationEndpoint?: string;
  scopesSupported?: string[];
  claimsSupported?: string[];
  claimTypesSupported?: string[];
  userinfoSigningAlgValuesSupported?: string[];

  grantTypesSupported?: string[];
  tokenEndpointAuthMethodsSupported?: string[];
  tokenEndpointAuthSigningAlgValuesSupported?: string[];
  responseModesSupported?: string[];
  claimsParameterSupported?: boolean;
  requestParameterSupported?: boolean;
  requestUriParameterSupported?: boolean;
  requestObjectSigningAlgValuesSupported?: string[];

  authorizationResponseIssParameterSupported?: boolean;

  introspectionEndpoint?: string;
  introspectionEndpointAuthMethodsSupported?: string[];
  revocationEndpoint?: string;
  revocationEndpointAuthMethodsSupported?: string[];
}

export interface ProviderMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  response_types_supported: string[];
  subject_types_supported: string[];
  id_token_signing_alg_values_supported: string[];

  userinfo_endpoint?: string;
  registration_endpoint?: string;
  scopes_supported?: string[];
  claims_supported?: string[];
  claim_types_supported?: string[];
  userinfo_signing_alg_values_supported?: string[];

  grant_types_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
  token_endpoint_auth_signing_alg_values_supported?: string[];
  response_modes_supported?: string[];
  claims_parameter_supported?: boolean;
  request_parameter_supported?: boolean;
  request_uri_parameter_supported?: boolean;
  request_object_signing_alg_values_supported?: string[];

  authorization_response_iss_parameter_supported?: boolean;

  introspection_endpoint?: string;
  introspection_endpoint_auth_methods_supported?: string[];
  revocation_endpoint?: string;
  revocation_endpoint_auth_methods_supported?: string[];
}

function validateIssuer(issuer: string): void {
  if (!issuer) {
    throw new Error('issuer is required');
  }

  let url: URL;
  try {
    url = new URL(issuer);
  } catch {
    throw new Error(`issuer must be a valid URL: ${issuer}`);
  }

  if (url.protocol !== 'https:' && !isLoopbackHostname(url.hostname)) {
    throw new Error('issuer must use https scheme (except loopback hosts)');
  }

  if (url.search) {
    throw new Error('issuer must not contain query parameters');
  }

  if (url.hash) {
    throw new Error('issuer must not contain a fragment');
  }
}

export function buildProviderMetadata(config: ProviderMetadataConfig): ProviderMetadata {
  validateIssuer(config.issuer);

  if (!config.authorizationEndpoint) {
    throw new Error('authorizationEndpoint is required');
  }
  if (!config.tokenEndpoint) {
    throw new Error('tokenEndpoint is required');
  }
  if (!config.jwksUri) {
    throw new Error('jwksUri is required');
  }
  if (!config.responseTypesSupported || config.responseTypesSupported.length === 0) {
    throw new Error('responseTypesSupported must not be empty');
  }
  if (!config.subjectTypesSupported || config.subjectTypesSupported.length === 0) {
    throw new Error('subjectTypesSupported must not be empty');
  }
  if (!config.idTokenSigningKeys || config.idTokenSigningKeys.length === 0) {
    throw new Error('idTokenSigningKeys must not be empty');
  }
  // [^core.discovery.1]
  assertHasRs256Key(config.idTokenSigningKeys);

  // [^core.discovery.2]
  const idTokenAlgs: string[] = [];
  const seenAlgs = new Set<string>();
  for (const key of config.idTokenSigningKeys) {
    const alg = getJwaAlgorithm(key);
    if (!seenAlgs.has(alg)) {
      seenAlgs.add(alg);
      idTokenAlgs.push(alg);
    }
  }

  const metadata: ProviderMetadata = {
    issuer: config.issuer,
    authorization_endpoint: config.authorizationEndpoint,
    token_endpoint: config.tokenEndpoint,
    jwks_uri: config.jwksUri,
    response_types_supported: config.responseTypesSupported,
    subject_types_supported: config.subjectTypesSupported,
    id_token_signing_alg_values_supported: idTokenAlgs,
  };

  // [^core.discovery.3]
  if (config.userinfoEndpoint) {
    metadata.userinfo_endpoint = config.userinfoEndpoint;
  }
  if (config.registrationEndpoint) {
    metadata.registration_endpoint = config.registrationEndpoint;
  }
  // [^core.discovery.4]
  if (config.scopesSupported && config.scopesSupported.length > 0) {
    metadata.scopes_supported = config.scopesSupported;
  }
  if (config.claimsSupported && config.claimsSupported.length > 0) {
    metadata.claims_supported = config.claimsSupported;
  }
  if (config.claimTypesSupported && config.claimTypesSupported.length > 0) {
    // [^core.discovery.5]
    const invalid = config.claimTypesSupported.filter((t) => t !== 'normal');
    if (invalid.length > 0) {
      throw new Error(
        `Unsupported claim_types_supported value(s): ${invalid.join(', ')}. Only 'normal' is supported.`,
      );
    }
    metadata.claim_types_supported = config.claimTypesSupported;
  }
  if (
    config.userinfoSigningAlgValuesSupported &&
    config.userinfoSigningAlgValuesSupported.length > 0
  ) {
    metadata.userinfo_signing_alg_values_supported =
      config.userinfoSigningAlgValuesSupported;
  }

  // [^core.discovery.6]
  if (config.grantTypesSupported && config.grantTypesSupported.length > 0) {
    metadata.grant_types_supported = config.grantTypesSupported;
  }
  if (config.tokenEndpointAuthMethodsSupported && config.tokenEndpointAuthMethodsSupported.length > 0) {
    metadata.token_endpoint_auth_methods_supported = config.tokenEndpointAuthMethodsSupported;
  }
  // [^core.discovery.7]
  const advertisesJwtClientAuth = (config.tokenEndpointAuthMethodsSupported ?? []).some(
    (method) => method === 'private_key_jwt' || method === 'client_secret_jwt',
  );
  if (
    advertisesJwtClientAuth &&
    !(
      config.tokenEndpointAuthSigningAlgValuesSupported &&
      config.tokenEndpointAuthSigningAlgValuesSupported.length > 0
    )
  ) {
    throw new Error(
      'token_endpoint_auth_signing_alg_values_supported is required when token_endpoint_auth_methods_supported lists private_key_jwt or client_secret_jwt',
    );
  }
  if (
    config.tokenEndpointAuthSigningAlgValuesSupported &&
    config.tokenEndpointAuthSigningAlgValuesSupported.length > 0
  ) {
    // [^core.discovery.8]
    if (config.tokenEndpointAuthSigningAlgValuesSupported.includes('none')) {
      throw new Error('token_endpoint_auth_signing_alg_values_supported must not contain none');
    }
    metadata.token_endpoint_auth_signing_alg_values_supported =
      config.tokenEndpointAuthSigningAlgValuesSupported;
  }
  if (config.responseModesSupported && config.responseModesSupported.length > 0) {
    metadata.response_modes_supported = config.responseModesSupported;
  }
  if (config.claimsParameterSupported !== undefined) {
    metadata.claims_parameter_supported = config.claimsParameterSupported;
  }
  if (config.requestParameterSupported !== undefined) {
    metadata.request_parameter_supported = config.requestParameterSupported;
  }
  if (config.requestUriParameterSupported !== undefined) {
    metadata.request_uri_parameter_supported = config.requestUriParameterSupported;
  }
  if (
    config.requestObjectSigningAlgValuesSupported &&
    config.requestObjectSigningAlgValuesSupported.length > 0
  ) {
    metadata.request_object_signing_alg_values_supported =
      config.requestObjectSigningAlgValuesSupported;
  }

  // [^core.discovery.9]
  if (config.authorizationResponseIssParameterSupported !== undefined) {
    metadata.authorization_response_iss_parameter_supported =
      config.authorizationResponseIssParameterSupported;
  }

  // [^core.discovery.10]
  if (config.introspectionEndpoint) {
    metadata.introspection_endpoint = config.introspectionEndpoint;
  }
  if (
    config.introspectionEndpointAuthMethodsSupported &&
    config.introspectionEndpointAuthMethodsSupported.length > 0
  ) {
    metadata.introspection_endpoint_auth_methods_supported =
      config.introspectionEndpointAuthMethodsSupported;
  }
  if (config.revocationEndpoint) {
    metadata.revocation_endpoint = config.revocationEndpoint;
  }
  if (
    config.revocationEndpointAuthMethodsSupported &&
    config.revocationEndpointAuthMethodsSupported.length > 0
  ) {
    metadata.revocation_endpoint_auth_methods_supported =
      config.revocationEndpointAuthMethodsSupported;
  }

  return metadata;
}
