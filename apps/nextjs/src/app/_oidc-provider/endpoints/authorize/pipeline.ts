import { validateDpopJktParameter } from '../../features/dpop/steps/validate-dpop-jkt';
import { resolveFormPostResponseContext } from '../../features/form-post-response-mode/steps/resolve-form-post-response-mode';
import { validateHybridRequest } from '../../features/hybrid-flow/steps/validate-hybrid-request';
import { resolveFragmentResponseContext } from '../../features/implicit-flow/steps/resolve-fragment-response-mode';
import { validateImplicitRequest } from '../../features/implicit-flow/steps/validate-implicit-request';
import { resolveJarmResponseContext } from '../../features/jarm/steps/resolve-jarm-response-mode';
import { resolvePushedAuthorizationRequest } from '../../features/par/steps/resolve-pushed-request';
import { fetchRequestUri } from '../../features/request-object/steps/fetch-request-uri';
import { resolveRequestObject } from '../../features/request-object/steps/resolve-request-object';
import type { AuthorizationOutcome } from './outcome';
import { rawAuthorizationRequestOf } from './request';
import type { AuthorizationResponseMode } from './response-mode';
import { completePromptNoneRequest } from './steps/authenticate-silently';
import { continueToLogin } from './steps/continue-to-login';
import { createAuthorizationTransaction } from './steps/create-transaction';
import { issueAuthorizationCodeResponse } from './steps/issue-authorization-code';
import { parseAuthorizationRequest } from './steps/parse-request';
import { resolveAuthorizationClient } from './steps/resolve-client';
import { resolveRedirectTarget } from './steps/resolve-redirect-uri';
import { authorizationErrorOutcome } from './steps/respond-error';
import { reuseExistingSession } from './steps/reuse-session';
import { rejectCombinedPromptNone } from './steps/validate-prompt-combination';
import { validateAuthorizationRequestParams } from './steps/validate-request';
import { verifyIdTokenHint } from './steps/verify-id-token-hint';
import { sessionRequestInputOf } from '../handler';
import type { ProviderDependencies, ProviderEdge, ProviderRequest } from '../handler';

export async function processAuthorizationRequest(
  deps: ProviderDependencies,
  request: ProviderRequest,
  edge: ProviderEdge,
): Promise<AuthorizationOutcome> {
  // [^authorize.pipeline.1]
  let responseMode: AuthorizationResponseMode | undefined;
  try {
    // [^authorize.pipeline.2]
    const issuer: string = deps.config.issuer;

    const parsed = parseAuthorizationRequest(await rawAuthorizationRequestOf(request));
    if ('kind' in parsed) return parsed;
    let params = parsed.params;

    params = await resolvePushedAuthorizationRequest(deps, params);

    const client = await resolveAuthorizationClient(deps, params);

    params = await fetchRequestUri(deps, params, client);

    const { effectiveParams, requestObjectClaims } = await resolveRequestObject(deps, params, client);

    const { redirectUri, state } = resolveRedirectTarget(effectiveParams ?? params, client);

    responseMode ??= resolveJarmResponseContext(deps, effectiveParams ?? params, client, redirectUri, state, issuer);

    responseMode ??= resolveFormPostResponseContext(effectiveParams ?? params, issuer);

    responseMode ??= resolveFragmentResponseContext(effectiveParams ?? params, issuer);

    const validatedRequest = await validateAuthorizationRequestParams(deps, { params, effectiveParams, requestObjectClaims, client, redirectUri, state });

    validateImplicitRequest(validatedRequest, effectiveParams ?? params, client, responseMode);

    validateHybridRequest(validatedRequest, effectiveParams ?? params, responseMode);

    const codeConfirmation = validateDpopJktParameter(validatedRequest, effectiveParams ?? params, requestObjectClaims);

    const { transactionId, transaction, transactionTtlSeconds } = await createAuthorizationTransaction(deps, validatedRequest, responseMode, codeConfirmation);

    const promptCombinationError = await rejectCombinedPromptNone(deps, transactionId, transaction, issuer, responseMode);
    if (promptCombinationError) return promptCombinationError;

    const hint = await verifyIdTokenHint(deps, transactionId, transaction, issuer, responseMode);
    if ('kind' in hint) return hint;
    const { verifiedHintSubject } = hint;

    const silent = await completePromptNoneRequest(deps, sessionRequestInputOf(request, edge), { transactionId, transaction, verifiedHintSubject, issuer, responseMode });
    if (silent !== undefined) {
      if ('kind' in silent) return silent;
      return issueAuthorizationCodeResponse(deps, { transactionId, transaction, session: silent.session, issuer, responseMode });
    }

    const sso = await reuseExistingSession(deps, sessionRequestInputOf(request, edge), { transactionId, transaction, transactionTtlSeconds, verifiedHintSubject });
    if (sso !== undefined) {
      if ('kind' in sso) return sso;
      return issueAuthorizationCodeResponse(deps, { transactionId, transaction, session: sso.session, issuer, responseMode });
    }

    return continueToLogin(transactionId, transactionTtlSeconds);
  } catch (error) {
    return authorizationErrorOutcome(deps, error, responseMode);
  }
}
