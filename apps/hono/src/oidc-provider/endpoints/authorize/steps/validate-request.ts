import {
  type AuthorizationRequestParams,
  type ClientInfo,
  type ResolvedRequestObjectParams,
  AuthorizationError,
  AuthorizationErrorCode,
  rejectUnsupportedRequestParams,
  validateRequestObjectConsistency,
  validateResponseType,
  validateAuthorizationScope,
  validateOpenIdScopeForResponseType,
  validateClientScope,
  validateAuthorizationCodePkce,
  validatePromptParameter,
  applyOfflineAccessPolicy,
  validateDisplayParameter,
  resolveMaxAge,
  parseAudienceParameter,
  parseClaimsRequestParameter,
  validateAcrValuesParameter,
  responseTypeIncludes,
  type ValidatedAuthorizationRequest,
} from '../../../core/index.js';
import { isPublicClientRejected } from '../../../confidential-clients.js';
import { features } from '../../../features/enabled.js';
import { tokenGrantsOf } from '../../../features/feature.js';
import { findUnsupportedScopes } from '../../../scopes.js';
import type { AuthorizationRequestInput } from '../outcome.js';
import { supportedResponseTypes } from '../response-type.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'validate-request',
  endpoint: 'authorize',
  kind: 'validate',
  label: 'リクエストのパラメータを検証する',
  spec: 'OIDC Core 1.0 §3.1.2.1-§3.1.2.2 / OAuth 2.1 §4.1.1 / §7.5',
  function: 'validateAuthorizationRequestParams',
  consumes: ['params', 'effectiveParams', 'requestObjectClaims', 'client', 'redirectUri', 'state'],
  optional: ['effectiveParams', 'requestObjectClaims'],
  produces: ['validatedRequest'],
  removable: false,
});

export async function validateAuthorizationRequestParams(
  deps: Pick<ProviderDependencies, 'config'>,
  input: {
    params: AuthorizationRequestInput;
    effectiveParams: AuthorizationRequestParams | undefined;
    requestObjectClaims: ResolvedRequestObjectParams['requestObjectClaims'];
    client: ClientInfo;
    redirectUri: string;
    state: string | undefined;
  },
): Promise<ValidatedAuthorizationRequest> {
  const { params, requestObjectClaims, client, redirectUri, state } = input;
  const effectiveParams = input.effectiveParams ?? params;
  const config = deps.config;

  // [^authorize.validate-request.1]
  if (isPublicClientRejected(config, client)) {
    throw new AuthorizationError(
      AuthorizationErrorCode.UnauthorizedClient,
      'This authorization server supports confidential clients only',
      redirectUri,
      state,
    );
  }

  // [^authorize.validate-request.2]
  rejectUnsupportedRequestParams(params, redirectUri, state, {
    requestParameterSupported: input.effectiveParams !== undefined,
  });

  // [^authorize.validate-request.3]
  validateRequestObjectConsistency(params, requestObjectClaims, redirectUri, state);

  // [^authorize.validate-request.4]
  const responseType = validateResponseType(params, client, redirectUri, state, supportedResponseTypes(config));

  // [^authorize.validate-request.5]
  let scope = validateAuthorizationScope(params, effectiveParams, redirectUri, state, {
    requireOpenIdScope: config.requireOpenIdScope,
  });

  // [^authorize.validate-request.6]
  validateOpenIdScopeForResponseType(responseType, scope, redirectUri, state);

  // [^authorize.validate-request.7]
  validateClientScope(scope, client.scope, redirectUri, state);

  // [^authorize.validate-request.8]
  const pkce = responseTypeIncludes(responseType, 'code')
    ? validateAuthorizationCodePkce(effectiveParams, client, redirectUri, state, {
      allowNonPkceAuthorizationCodeFlow: config.allowNonPkceAuthorizationCodeFlow,
    })
    : { codeChallenge: undefined, codeChallengeMethod: undefined };

  // [^authorize.validate-request.9]
  const prompt = validatePromptParameter(effectiveParams, redirectUri, state);

  // [^authorize.validate-request.10]
  const refreshTokensOffered = tokenGrantsOf(features).includes('refresh_token');
  scope = await applyOfflineAccessPolicy(
    scope,
    effectiveParams,
    prompt,
    client,
    refreshTokensOffered ? undefined : () => false,
  );

  // [^authorize.validate-request.11]
  const unsupportedScopes = findUnsupportedScopes(scope);
  if (unsupportedScopes.length > 0) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidScope,
      'Unsupported scope: ' + unsupportedScopes.join(' '),
      redirectUri,
      state,
    );
  }

  // [^authorize.validate-request.12]
  const display = validateDisplayParameter(effectiveParams, redirectUri, state);

  // [^authorize.validate-request.13]
  const maxAge = resolveMaxAge(effectiveParams, client, redirectUri, state);

  // [^authorize.validate-request.14]
  const audience = parseAudienceParameter(effectiveParams);

  // [^authorize.validate-request.15]
  const claims = parseClaimsRequestParameter(effectiveParams, redirectUri, state);

  // [^authorize.validate-request.16]
  const acrValues = validateAcrValuesParameter(effectiveParams, redirectUri, state);

  // [^authorize.validate-request.17]
  const validatedRequest = {
    responseType,
    clientId: client.clientId,
    redirectUri,
    redirectUriExplicit: effectiveParams.redirect_uri !== undefined,
    scope,
    codeChallenge: pkce.codeChallenge,
    codeChallengeMethod: pkce.codeChallengeMethod,
    state,
    nonce: effectiveParams.nonce,
    prompt,
    display,
    maxAge,
    uiLocales: effectiveParams.ui_locales,
    claimsLocales: effectiveParams.claims_locales,
    acrValues,
    loginHint: effectiveParams.login_hint,
    idTokenHint: effectiveParams.id_token_hint,
    audience,
    claims,
  };
  return validatedRequest;
}
