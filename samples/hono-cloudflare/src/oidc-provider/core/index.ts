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
} from './authorization-request.js';

export {
  normalizeResponseType,
  responseTypeIncludes,
  isImplicitResponseType,
  isHybridResponseType,
  defaultResponseModeOf,
  IMPLICIT_RESPONSE_TYPES,
  HYBRID_RESPONSE_TYPES,
} from './response-type.js';

export type { AuthorizationResponseType, ResponseTypeValue } from './response-type.js';

export {
  requireNonce,
  validateImplicitRedirectUri,
  validateImplicitResponseMode,
  returnsScopeClaimsInIdToken,
  buildImplicitResponseParameters,
  buildFragmentResponseUrl,
} from './implicit-flow.js';

export type { ImplicitResponseParametersInput } from './implicit-flow.js';

export {
  requireHybridNonce,
  validateHybridResponseMode,
  buildHybridResponseParameters,
} from './hybrid-flow.js';

export type { HybridResponseParametersInput } from './hybrid-flow.js';

export { parseScope, findUnregisteredClientScopes } from './scope.js';

export { parseAcrValues } from './acr.js';

export {
  clientAllowsGrantType,
  clientAllowsRefreshTokenGrant,
  DEFAULT_CLIENT_GRANT_TYPES,
} from './client-grant-types.js';

export type {
  GrantTypeRegisteredClient,
} from './client-grant-types.js';

export {
  parseRequestObject,
  RequestObjectError,
} from './request-object.js';

export type {
  ParseRequestObjectOptions,
} from './request-object.js';

export type {
  AuthorizationRequestParams,
  ClientInfo,
  ClientResolver,
  ResolvedRequestObjectParams,
  ResolveRequestObjectOptions,
  AuthorizationScopeOptions,
  ValidatedAuthorizationRequest,
  OfflineAccessGrantedCallback,
} from './authorization-request.js';

export {
  TokenError,
  TokenErrorCode,
} from './token-error.js';

export {
  validateGrantTypeSupported,
  resolveAuthenticatedTokenClient,
  validateClientGrantType,
} from './token-request.js';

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
} from './authorization-code-grant.js';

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
} from './refresh-token-grant.js';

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
} from './client-credentials-grant.js';

export type {
  ValidatedClientCredentialsRequest,
  ClientCredentialsTokenResponse,
} from './client-credentials-grant.js';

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
} from './token-request.js';

export type {
  ResolvedAuthorizationCode,
} from './authorization-code-grant.js';

export type {
  ResolvedRefreshToken,
} from './refresh-token-grant.js';

export type {
  AuthenticationSessionInfo,
  AuthenticationSessionResolver,
} from './authentication-session.js';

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
} from './token-response.js';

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
} from './token-response.js';

export {
  exportPublicJwk,
  exportJwks,
  signingKeysToJwkSet,
} from './jwks.js';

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
} from './id-token.js';

export type {
  IdTokenPayload,
  GenerateIdTokenOptions,
  DecodedIdTokenHint,
} from './id-token.js';

export type {
  Jwk,
  JwkSet,
  JwksKeyEntry,
} from './jwks.js';

export {
  generateRandomString,
  sha256,
  extractAlgorithmParamsFromJwk,
  getJwaAlgorithm,
  resolveJwkSigningAlg,
  importJwkForJwsVerification,
} from './crypto-utils.js';

export {
  sanitizeErrorDescription,
} from './error-utils.js';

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
} from './auth-transaction.js';

export type {
  AuthTransaction,
  AuthTransactionStore,
  AuthorizationResponseParams,
  ConsentResolver,
  CreateAuthTransactionOptions,
  LoginFailureResult,
  SessionInfo,
  SessionResolver,
} from './auth-transaction.js';

export {
  buildProviderMetadata,
} from './discovery.js';

export type {
  ProviderMetadataConfig,
  ProviderMetadata,
} from './discovery.js';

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
} from './userinfo.js';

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
} from './userinfo.js';

export {
  assertHasRs256Key,
  assertKeyStrength,
  assertKidStrategyConsistent,
  createCachedSigningKeyProvider,
  selectSigningKeyByAlg,
} from './signing-key.js';

export type {
  SigningKey,
  SigningKeyProvider,
  CachedSigningKeyProvider,
  KeyStrengthPolicy,
} from './signing-key.js';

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
} from './client-auth.js';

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
} from './client-assertion.js';

export type {
  DecodedClientAssertion,
  ClientAssertionClaimsPolicy,
  ValidatedClientAssertionClaims,
  ClientAssertionJtiStore,
} from './client-assertion.js';

export type {
  ClientAuthContext,
  MutualTlsClientAuthentication,
  PresentedClientCredentials,
} from './client-auth.js';

export {
  RequestUriError,
  isRequestUriError,
  DEFAULT_REQUEST_URI_OPTIONS,
  validateRequestUri,
  requestUriFetchUrl,
  matchesRegisteredRequestUri,
  fetchRequestObjectByReference,
  resolveRequestUriParams,
} from './request-uri.js';

export type {
  RequestUriPolicy,
  FetchRequestObjectOptions,
  ResolveRequestUriOptions,
} from './request-uri.js';

export {
  createClientKeyResolver,
} from './client-keys.js';

export type {
  ClientKeyLookupHint,
  ClientKeyPurpose,
  ClientKeyResolver,
  ClientKeysByPurpose,
} from './client-keys.js';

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
} from './client-jwks-uri.js';

export type {
  ClientJwksUriPolicy,
  ClientJwksTtlPolicy,
  FetchClientJwkSetOptions,
  FetchedClientJwkSet,
  ClientJwksUriLoadOptions,
  ClientJwksUriCache,
  ClientJwksUriKeyOptions,
} from './client-jwks-uri.js';

export {
  createAuthorizationCode,
  buildAuthorizationCodeData,
} from './authorization-code.js';

export type {
  AuthorizationCodeData,
  CreateAuthorizationCodeOptions,
} from './authorization-code.js';

export {
  createJwtAccessTokenIssuer,
  createOpaqueAccessTokenIssuer,
} from './access-token-issuer.js';

export type {
  AccessTokenFormat,
  AccessTokenIssuer,
  AccessTokenIssuanceContext,
} from './access-token-issuer.js';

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
} from './introspection.js';

export type {
  IntrospectionResponse,
  IntrospectionAccessTokenResolver,
  IntrospectionRefreshTokenResolver,
  ResolvedIntrospectionToken,
  ResolveIntrospectionTokenOptions,
} from './introspection.js';

export {
  RevocationError,
  RevocationErrorCode,
  requireRevocationToken,
  requireRevocationClient,
  resolveRevocationTarget,
  validateRevocationTokenClient,
  revokeResolvedToken,
  revokeGrantAccessTokens,
} from './revocation.js';

export type {
  RevocationTokenResolvers,
  ResolvedRevocationToken,
  ResolveRevocationTargetOptions,
} from './revocation.js';

export { buildJoseHeader, encodeJwtSigningInput, signJwt } from './jwt.js';
