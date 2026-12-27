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

    // [parse-request] 認可リクエストを解析する — OIDC Core 1.0 §3.1.2.1 / §13.2
    const parsed = parseAuthorizationRequest(await rawAuthorizationRequestOf(request));
    if ('kind' in parsed) return parsed;
    let params = parsed.params;

    // [resolve-pushed-request] (feature: par) プッシュされた request_uri を展開する — RFC 9126 §4 / §5
    params = await resolvePushedAuthorizationRequest(deps, params);

    // [resolve-client] クライアントを特定する — OAuth 2.1 §4.1.2.1 / RFC 8252 §8
    const client = await resolveAuthorizationClient(deps, params);

    // [fetch-request-uri] (feature: request-object) request_uri からリクエストオブジェクトを取得する — OIDC Core 1.0 §6.2
    params = await fetchRequestUri(deps, params, client);

    // [resolve-request-object] (feature: request-object) リクエストオブジェクトを検証し、その値で上書きする — OIDC Core 1.0 §6.1
    const { effectiveParams, requestObjectClaims } = await resolveRequestObject(deps, params, client);

    // [resolve-redirect-uri] redirect_uri を確定し、エラーの返し先を決める — OIDC Core 1.0 §3.1.2.1 / RFC 6749 §4.1.2.1
    const { redirectUri, state } = resolveRedirectTarget(effectiveParams ?? params, client);

    // [resolve-jarm-response-mode] (feature: jarm) response_mode=query.jwt を解釈する — JARM §2.3 / §3
    responseMode ??= resolveJarmResponseContext(deps, effectiveParams ?? params, client, redirectUri, state, issuer);

    // [resolve-form-post-response-mode] (feature: form-post-response-mode) response_mode=form_post を解釈する — OAuth 2.0 Form Post Response Mode §2
    responseMode ??= resolveFormPostResponseContext(effectiveParams ?? params, issuer);

    // [resolve-fragment-response-mode] (feature: implicit-flow) インプリシットフローをフラグメントで返す — OAuth 2.0 Multiple Response Type Encoding Practices §2.1 / §3 / §5
    responseMode ??= resolveFragmentResponseContext(effectiveParams ?? params, issuer);

    // [validate-request] リクエストのパラメータを検証する — OIDC Core 1.0 §3.1.2.1-§3.1.2.2 / OAuth 2.1 §4.1.1 / §7.5
    const validatedRequest = await validateAuthorizationRequestParams(deps, { params, effectiveParams, requestObjectClaims, client, redirectUri, state });

    // [validate-implicit-request] (feature: implicit-flow) インプリシットフローのリクエストを検証する — OIDC Core 1.0 §3.2.2.1 / OAuth 2.0 Multiple Response Type Encoding Practices §3 / §5
    validateImplicitRequest(validatedRequest, effectiveParams ?? params, client, responseMode);

    // [validate-hybrid-request] (feature: hybrid-flow) ハイブリッドフローのリクエストを検証する — OIDC Core 1.0 §3.3.2.1 / §3.3.2.11 / OAuth 2.0 Multiple Response Type Encoding Practices §5
    validateHybridRequest(validatedRequest, effectiveParams ?? params, responseMode);

    // [validate-dpop-jkt] (feature: dpop) 認可コードを束縛する鍵（dpop_jkt）を確かめる — RFC 9449 §10
    const codeConfirmation = validateDpopJktParameter(validatedRequest, effectiveParams ?? params, requestObjectClaims);

    // [create-transaction] 認可トランザクションを作って保存する — OIDC Core 1.0 §3.1.2.3
    const { transactionId, transaction, transactionTtlSeconds } = await createAuthorizationTransaction(deps, validatedRequest, responseMode, codeConfirmation);

    // [validate-prompt-combination] ほかの値と併用された prompt=none を拒否する — OIDC Core 1.0 §3.1.2.1
    // [^authorize.pipeline.3]
    const promptValues = transaction.prompt?.trim().split(/\s+/).filter(Boolean) ?? [];
    const promptCombinationError = await rejectCombinedPromptNone(deps, promptValues, transactionId, transaction, issuer, responseMode);
    if (promptCombinationError) return promptCombinationError;

    // [verify-id-token-hint] id_token_hint を検証する — OIDC Core 1.0 §3.1.2.1
    const hint = await verifyIdTokenHint(deps, transactionId, transaction, issuer, responseMode);
    if ('kind' in hint) return hint;
    const { verifiedHintSubject } = hint;

    // [authenticate-silently] prompt=none: 画面を出さずに認証する — OIDC Core 1.0 §3.1.2.1
    const silent = await completePromptNoneRequest(deps, sessionRequestInputOf(request, edge), { promptValues, transactionId, transaction, verifiedHintSubject, issuer, responseMode });
    if (silent !== undefined) {
      if ('kind' in silent) return silent;
      return issueAuthorizationCodeResponse(deps, { transactionId, transaction, session: silent.session, issuer, responseMode });
    }

    // [reuse-session] SSO: 有効な OP のセッションを再利用する — OIDC Core 1.0 §3.1.2.3
    const sso = await reuseExistingSession(deps, sessionRequestInputOf(request, edge), { promptValues, transactionId, transaction, transactionTtlSeconds, verifiedHintSubject });
    if (sso !== undefined) {
      if ('kind' in sso) return sso;
      return issueAuthorizationCodeResponse(deps, { transactionId, transaction, session: sso.session, issuer, responseMode });
    }

    // [continue-to-login] ログイン画面へ進む — OIDC Core 1.0 §3.1.2.3
    return continueToLogin(transactionId, transactionTtlSeconds);
  } catch (error) {
    return authorizationErrorOutcome(deps, error, responseMode);
  }
}
