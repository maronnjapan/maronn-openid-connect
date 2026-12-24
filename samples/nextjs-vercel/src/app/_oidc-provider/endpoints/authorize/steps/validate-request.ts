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
} from '../../../core';
import { isPublicClientRejected } from '../../../confidential-clients';
import { features } from '../../../features/enabled';
import { tokenGrantsOf } from '../../../features/feature';
import { findUnsupportedScopes } from '../../../scopes';
import type { AuthorizationRequestInput } from '../outcome';
import { supportedResponseTypes } from '../response-type';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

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

  if (isPublicClientRejected(config, client)) {
    throw new AuthorizationError(
      AuthorizationErrorCode.UnauthorizedClient,
      'This authorization server supports confidential clients only',
      redirectUri,
      state,
    );
  }

  rejectUnsupportedRequestParams(params, redirectUri, state, {
    requestParameterSupported: input.effectiveParams !== undefined,
  });

  validateRequestObjectConsistency(params, requestObjectClaims, redirectUri, state);

  const responseType = validateResponseType(params, client, redirectUri, state, supportedResponseTypes(config));

  let scope = validateAuthorizationScope(params, effectiveParams, redirectUri, state, {
    requireOpenIdScope: config.requireOpenIdScope,
  });

  validateOpenIdScopeForResponseType(responseType, scope, redirectUri, state);

  validateClientScope(scope, client.scope, redirectUri, state);

  const pkce = responseTypeIncludes(responseType, 'code')
    ? validateAuthorizationCodePkce(effectiveParams, client, redirectUri, state, {
      allowNonPkceAuthorizationCodeFlow: config.allowNonPkceAuthorizationCodeFlow,
    })
    : { codeChallenge: undefined, codeChallengeMethod: undefined };

  const prompt = validatePromptParameter(effectiveParams, redirectUri, state);

  const refreshTokensOffered = tokenGrantsOf(features).includes('refresh_token');
  scope = await applyOfflineAccessPolicy(
    scope,
    effectiveParams,
    prompt,
    client,
    refreshTokensOffered ? undefined : () => false,
  );

  const unsupportedScopes = findUnsupportedScopes(scope);
  if (unsupportedScopes.length > 0) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidScope,
      'Unsupported scope: ' + unsupportedScopes.join(' '),
      redirectUri,
      state,
    );
  }

  const display = validateDisplayParameter(effectiveParams, redirectUri, state);

  const maxAge = resolveMaxAge(effectiveParams, client, redirectUri, state);

  const audience = parseAudienceParameter(effectiveParams);

  const claims = parseClaimsRequestParameter(effectiveParams, redirectUri, state);

  const acrValues = validateAcrValuesParameter(effectiveParams, redirectUri, state);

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
