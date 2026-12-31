import { validateDpopJktParameter } from '../../features/dpop/steps/validate-dpop-jkt.js';
import { resolveFormPostResponseContext } from '../../features/form-post-response-mode/steps/resolve-form-post-response-mode.js';
import { validateHybridRequest } from '../../features/hybrid-flow/steps/validate-hybrid-request.js';
import { resolveFragmentResponseContext } from '../../features/implicit-flow/steps/resolve-fragment-response-mode.js';
import { validateImplicitRequest } from '../../features/implicit-flow/steps/validate-implicit-request.js';
import { resolveJarmResponseContext } from '../../features/jarm/steps/resolve-jarm-response-mode.js';
import { resolvePushedAuthorizationRequest } from '../../features/par/steps/resolve-pushed-request.js';
import { fetchRequestUri } from '../../features/request-object/steps/fetch-request-uri.js';
import { resolveRequestObject } from '../../features/request-object/steps/resolve-request-object.js';
import type { AuthorizationOutcome } from './outcome.js';
import { rawAuthorizationRequestOf } from './request.js';
import type { AuthorizationResponseMode } from './response-mode.js';
import { completePromptNoneRequest } from './steps/authenticate-silently.js';
import { continueToLogin } from './steps/continue-to-login.js';
import { createAuthorizationTransaction } from './steps/create-transaction.js';
import { issueAuthorizationCodeResponse } from './steps/issue-authorization-code.js';
import { parseAuthorizationRequest } from './steps/parse-request.js';
import { resolveAuthorizationClient } from './steps/resolve-client.js';
import { resolveRedirectTarget } from './steps/resolve-redirect-uri.js';
import { authorizationErrorOutcome } from './steps/respond-error.js';
import { reuseExistingSession } from './steps/reuse-session.js';
import { rejectCombinedPromptNone } from './steps/validate-prompt-combination.js';
import { validateAuthorizationRequestParams } from './steps/validate-request.js';
import { verifyIdTokenHint } from './steps/verify-id-token-hint.js';
import { sessionRequestInputOf } from '../handler.js';
import type { ProviderDependencies, ProviderEdge, ProviderRequest } from '../handler.js';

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
