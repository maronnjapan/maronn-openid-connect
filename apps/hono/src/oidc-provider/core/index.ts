export const version = '0.0.1';

export {
  appendAuthorizationResponse,
  resolveClientForAuthorization,
  validateRegisteredRedirectUris,
  resolveRequestObjectParams,
  resolveAuthorizationRedirectUri,
  rejectUnsupportedRequestParams,
  validateRequestObjectConsistency,
  validateResponseType,
  validateAuthorizationScope,
  validateOpenIdScopeForResponseType,
  validateAuthorizationCodePkce,
  validatePromptParameter,
  applyOfflineAccessPolicy,
  validateDisplayParameter,
  resolveMaxAge,
  parseAudienceParameter,
  parseClaimsRequestParameter,
  validateAcrValuesParameter,
  validateAcrValues,
  defaultIsOfflineAccessGranted,
  AuthorizationError,
  AuthorizationErrorCode,
  DEFAULT_MAX_CLAIMS_PARAMETER_LENGTH,
  SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS,
  validateSupportedResponseType,
  validateClientResponseType,
  validateClientScope,
  requireAuthorizationScope,
  requireExplicitAuthorizationScope,
  validateAuthorizationScopeNotEmpty,
  validateOpenIdScope,
  filterOfflineAccessScope,
  validateMaxAge,
  validateDefaultMaxAge,
  validateCodeChallenge,
  validatePrompt,
  parsePromptValues,
  validatePromptValues,
  validatePromptNoneNotCombined,
  requireCodeChallenge,
  requireCodeChallengeMethod,
  validateCodeChallengeMethod,
  validateS256CodeChallenge,
  resolveRedirectUri,
  mergeRequestObjectParams,
} from './authorization-request';

export {
  normalizeResponseType,
  responseTypeIncludes,
  isImplicitResponseType,
  isHybridResponseType,
  defaultResponseModeOf,
  IMPLICIT_RESPONSE_TYPES,
  HYBRID_RESPONSE_TYPES,
} from './response-type';

export type { AuthorizationResponseType, ResponseTypeValue } from './response-type';

export {
  requireNonce,
  validateImplicitRedirectUri,
  validateImplicitResponseMode,
  returnsScopeClaimsInIdToken,
  buildImplicitResponseParameters,
  buildFragmentResponseUrl,
} from './implicit-flow';

export type { ImplicitResponseParametersInput } from './implicit-flow';

export {
  requireHybridNonce,
  validateHybridResponseMode,
  buildHybridResponseParameters,
} from './hybrid-flow';

export type { HybridResponseParametersInput } from './hybrid-flow';

export { parseScope, findUnregisteredClientScopes } from './scope';

export { parseAcrValues } from './acr';

export {
  clientAllowsGrantType,
  clientAllowsRefreshTokenGrant,
  DEFAULT_CLIENT_GRANT_TYPES,
} from './client-grant-types';

export type {
  GrantTypeRegisteredClient,
} from './client-grant-types';

export {
  parseRequestObject,
  RequestObjectError,
} from './request-object';

export type {
  ParseRequestObjectOptions,
} from './request-object';

export type {
  AuthorizationRequestParams,
  ClientInfo,
  ClientResolver,
  ResolvedRequestObjectParams,
  ResolveRequestObjectOptions,
  AuthorizationScopeOptions,
  ValidatedAuthorizationRequest,
  OfflineAccessGrantedCallback,
} from './authorization-request';

export {
  TokenError,
  TokenErrorCode,
} from './token-error';

export {
  validateGrantTypeSupported,
  resolveAuthenticatedTokenClient,
  validateClientGrantType,
} from './token-request';

export {
  resolveAuthorizationCode,
  validateAuthorizationCodeUnused,
  validateAuthorizationCodeClient,
  validateAuthorizationCodeExpiration,
  validateAuthorizationCodeRedirectUri,
  verifyAuthorizationCodePkce,
  consumeAuthorizationCode,
  buildValidatedAuthorizationCodeRequest,
  requireAuthorizationCode,
  requireStoredAuthorizationCode,
  validateAuthorizationCodeNotUsed,
  requireTokenRequestRedirectUri,
  validateAuthorizationCodeRedirectUriMatch,
  hasPkceBinding,
  requirePkceBinding,
  requireCodeVerifier,
  validateCodeVerifier,
  verifyCodeChallenge,
  verifyPkceCodeVerifier,
} from './authorization-code-grant';

export {
  resolveRefreshToken,
  validateRefreshTokenUnused,
  validateRefreshTokenClient,
  validateRefreshTokenExpiration,
  validateRefreshTokenIdleTimeout,
  validateRefreshTokenScope,
  validateRefreshTokenSession,
  buildValidatedRefreshTokenRequest,
  requireRefreshToken,
  requireStoredRefreshToken,
  validateRefreshTokenNotUsed,
  requireRefreshTokenSession,
  validateRefreshTokenSessionSubject,
  validateRefreshTokenScopeNotEmpty,
  validateRefreshTokenScopeWithinGrant,
} from './refresh-token-grant';

export {
  CLIENT_CREDENTIALS_GRANT_TYPE,
  CLIENT_CREDENTIALS_FORBIDDEN_SCOPES,
  validateClientCredentialsGrantAllowed,
  validateClientCredentialsConfidentialClient,
  validateClientCredentialsScopeAllowed,
  validateClientCredentialsScopeRegistered,
  resolveClientCredentialsScope,
  resolveClientCredentialsAudience,
  buildValidatedClientCredentialsRequest,
  buildClientCredentialsTokenResponse,
} from './client-credentials-grant';

export type {
  ValidatedClientCredentialsRequest,
  ClientCredentialsTokenResponse,
} from './client-credentials-grant';

export type {
  TokenRequestParams,
  TokenClientInfo,
  ClientAuthMethod,
  MutualTlsClientAuthMethod,
  TokenClientResolver,
  AuthorizationCodeInfo,
  AuthorizationCodeResolver,
  RefreshTokenInfo,
  RefreshTokenResolver,
  ValidatedTokenRequest,
  ValidatedAuthorizationCodeRequest,
  ValidatedRefreshTokenRequest,
} from './token-request';

export type {
  ResolvedAuthorizationCode,
} from './authorization-code-grant';

export type {
  ResolvedRefreshToken,
} from './refresh-token-grant';

export type {
  AuthenticationSessionInfo,
  AuthenticationSessionResolver,
} from './authentication-session';

export {
  buildAccessTokenAudience,
  buildIdTokenAudience,
  buildAccessTokenPayload,
  computeAtHash,
  computeCHash,
  extractEssentialAcrRequest,
  requireEssentialAcrSatisfied,
  resolveAcrAmr,
  selectRequestedAcrValues,
  selectPreferredAcr,
  buildIdTokenPayload,
  applyRequestedIdTokenClaims,
} from './token-response';

export type {
  AccessTokenAudienceInput,
  IdTokenAudienceInput,
  IdTokenAudienceResult,
  AcrResolver,
  AccessTokenPayloadInput,
  EssentialAcrRequest,
  IdTokenPayloadInput,
  ResolveAcrAmrInput,
  ResolvedAcrAmr,
} from './token-response';

export {
  exportPublicJwk,
  exportJwks,
  signingKeysToJwkSet,
} from './jwks';

export {
  generateIdToken,
  validateIdTokenHint,
  IdTokenHintError,
  decodeIdTokenHint,
  validateIdTokenHintHeader,
  selectIdTokenHintKeys,
  verifyIdTokenHintSignature,
  validateIdTokenHintIssuer,
  validateIdTokenHintAudience,
  validateIdTokenHintExpiration,
  validateIdTokenHintIssuedAt,
  requireIdTokenHintSubject,
  validateIdTokenIssuer,
  validateIdTokenExpiration,
  validateIdTokenAuthorizedParty,
} from './id-token';

export type {
  IdTokenPayload,
  GenerateIdTokenOptions,
  DecodedIdTokenHint,
} from './id-token';

export type {
  Jwk,
  JwkSet,
  JwksKeyEntry,
} from './jwks';

export {
  generateRandomString,
  sha256,
  extractAlgorithmParamsFromJwk,
  getJwaAlgorithm,
  resolveJwkSigningAlg,
  importJwkForJwsVerification,
} from './crypto-utils';

export {
  sanitizeErrorDescription,
} from './error-utils';

export {
  createAuthTransaction,
  getAuthTransaction,
  validateCsrfToken,
  validateTransactionId,
  getTransactionIdFromUrl,
  buildTransactionPath,
  computeTransactionBindingHash,
  validateTransactionBinding,
  handleLoginFailure,
  completeAuthTransaction,
  requiresReauthentication,
  AuthTransactionError,
  AuthTransactionErrorCode,
  resolvePromptNoneSession,
  validatePromptNoneIdTokenHint,
  validatePromptNoneConsent,
  validateAuthTransactionExpiration,
  evaluateLoginFailure,
  computeAuthTransactionTtlSeconds,
  buildAuthTransaction,
  buildAuthorizationResponseParams,
  requirePromptNoneSession,
  validatePromptNoneConsentGranted,
} from './auth-transaction';

export type {
  AuthTransaction,
  AuthTransactionStore,
  AuthorizationResponseParams,
  ConsentResolver,
  CreateAuthTransactionOptions,
  LoginFailureResult,
  SessionInfo,
  SessionResolver,
} from './auth-transaction';

export {
  buildProviderMetadata,
} from './discovery';

export type {
  ProviderMetadataConfig,
  ProviderMetadata,
} from './discovery';

export {
  generateUserInfoJwt,
  filterClaimsByScope,
  UserInfoError,
  UserInfoErrorCode,
  SCOPE_CLAIMS_MAP,
  resolveUserInfoAccessToken,
  validateUserInfoTokenExpiration,
  validateUserInfoScope,
  validateUserInfoAudience,
  resolveUserInfoClaims,
  applyRequestedClaims,
  matchesRequestedClaimValue,
  DEFAULT_REQUESTABLE_CLAIMS,
} from './userinfo';

export type {
  AccessTokenInfo,
  AccessTokenResolver,
  AddressClaim,
  UserClaims,
  UserClaimsResolver,
  ClaimsParameter,
  ClaimRequestEntry,
  ClaimRequestValue,
  UserInfoResponse,
  UserInfoJwtOptions,
} from './userinfo';

export {
  assertHasRs256Key,
  assertKeyStrength,
  assertKidStrategyConsistent,
  createCachedSigningKeyProvider,
  selectSigningKeyByAlg,
} from './signing-key';

export type {
  SigningKey,
  SigningKeyProvider,
  CachedSigningKeyProvider,
  KeyStrengthPolicy,
} from './signing-key';

export {
  extractClientCredentials,
  validateClientAuthMethod,
  verifyClientSecret,
  parseBasicClientCredentials,
  validateSingleClientAuthMethod,
  validateClientIdConsistency,
  requireClientId,
  selectPresentedClientAuthMethod,
  requireClientSecret,
  verifyClientSecretValue,
  hashClientSecret,
  verifyClientSecretHash,
  selectRegisteredClientAuthMethods,
  isPublicTokenClient,
  validateClientAuthMethodAllowed,
  extractClientAssertion,
  validateClientAssertionNotCombined,
  resolveClientAssertionClientId,
  isMutualTlsClientAuthMethod,
  selectMutualTlsClientAuthMethod,
} from './client-auth';

export {
  CLIENT_ASSERTION_TYPE_JWT_BEARER,
  SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS,
  DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS,
  decodeClientAssertion,
  validateClientAssertionAlg,
  validateClientAssertionSubject,
  validateClientAssertionAudience,
  validateClientAssertionTimes,
  requireClientAssertionJti,
  validateClientAssertionClaims,
  loadClientAssertionKeys,
  verifyClientAssertionSignature,
  consumeClientAssertionJti,
} from './client-assertion';

export type {
  DecodedClientAssertion,
  ClientAssertionClaimsPolicy,
  ValidatedClientAssertionClaims,
  ClientAssertionJtiStore,
} from './client-assertion';

export type {
  ClientAuthContext,
  MutualTlsClientAuthentication,
  PresentedClientCredentials,
} from './client-auth';

export {
  RequestUriError,
  isRequestUriError,
  DEFAULT_REQUEST_URI_OPTIONS,
  validateRequestUri,
  requestUriFetchUrl,
  matchesRegisteredRequestUri,
  fetchRequestObjectByReference,
  resolveRequestUriParams,
} from './request-uri';

export type {
  RequestUriPolicy,
  FetchRequestObjectOptions,
  ResolveRequestUriOptions,
} from './request-uri';

export {
  createClientKeyResolver,
} from './client-keys';

export type {
  ClientKeyLookupHint,
  ClientKeyPurpose,
  ClientKeyResolver,
  ClientKeysByPurpose,
} from './client-keys';

export {
  ClientJwksUriError,
  isClientJwksUriError,
  DEFAULT_CLIENT_JWKS_URI_OPTIONS,
  validateClientJwksUri,
  parseClientJwkSet,
  readJwkCertificateChain,
  resolveClientJwksTtlSeconds,
  fetchClientJwkSet,
  createClientJwksUriCache,
  withClientJwksUriKeys,
} from './client-jwks-uri';

export type {
  ClientJwksUriPolicy,
  ClientJwksTtlPolicy,
  FetchClientJwkSetOptions,
  FetchedClientJwkSet,
  ClientJwksUriLoadOptions,
  ClientJwksUriCache,
  ClientJwksUriKeyOptions,
} from './client-jwks-uri';

export {
  createAuthorizationCode,
  buildAuthorizationCodeData,
} from './authorization-code';

export type {
  AuthorizationCodeData,
  CreateAuthorizationCodeOptions,
} from './authorization-code';

export {
  createJwtAccessTokenIssuer,
  createOpaqueAccessTokenIssuer,
} from './access-token-issuer';

export type {
  AccessTokenFormat,
  AccessTokenIssuer,
  AccessTokenIssuanceContext,
} from './access-token-issuer';

export {
  IntrospectionError,
  IntrospectionErrorCode,
  requireIntrospectionToken,
  requireIntrospectionClient,
  requireConfidentialIntrospectionCaller,
  resolveIntrospectionToken,
  isIntrospectionTokenActive,
  isAccessTokenActive,
  isRefreshTokenActive,
  buildIntrospectionResponse,
  INACTIVE_INTROSPECTION_RESPONSE,
} from './introspection';

export type {
  IntrospectionResponse,
  IntrospectionAccessTokenResolver,
  IntrospectionRefreshTokenResolver,
  ResolvedIntrospectionToken,
  ResolveIntrospectionTokenOptions,
} from './introspection';

export {
  RevocationError,
  RevocationErrorCode,
  requireRevocationToken,
  requireRevocationClient,
  resolveRevocationTarget,
  validateRevocationTokenClient,
  revokeResolvedToken,
  revokeGrantAccessTokens,
} from './revocation';

export type {
  RevocationTokenResolvers,
  ResolvedRevocationToken,
  ResolveRevocationTargetOptions,
} from './revocation';

export { buildJoseHeader, encodeJwtSigningInput, signJwt } from './jwt';
