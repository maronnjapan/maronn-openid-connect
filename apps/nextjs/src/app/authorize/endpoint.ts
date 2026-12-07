import { defineEndpoint } from '../_oidc-provider/endpoint';

/**
 * 認可リクエストを検証し、トランザクションとして保存してから、画面が要るかどうかで応答を分ける。
 * 画面が要らないとき（`prompt=none` でセッションと同意がそろっているとき、または有効なセッションのエンドユーザーが要求されたスコープにすでに同意しているとき）は、すぐに認可レスポンスでクライアントに応答する。
 * 画面が要るときは、トランザクションの Cookie を付けて、ログイン画面か同意画面へリダイレクトする。
 * エラーになったときは、`redirect_uri` を確かめた後ならエラーの認可レスポンスでクライアントに応答し、確かめる前なら OP のエラー画面へリダイレクトする（`Accept` ヘッダーで JSON を求める呼び出し元には 400 の JSON で応答する）。
 * `POST` の `Content-Type` の誤り、パラメータの重複、`client_id` の欠落には 400 の JSON で、署名鍵を読み込めなければ 503 で応答する。
 *
 * ここに並べるのは、`route.ts` の認可エンドポイントのステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/endpoints/authorize/steps/` と、機能の `steps/`）と同じである。
 * `issuer` と `responseMode` は、どのステップより前に `authorize()` が用意する。
 * `issue-authorization-code` は、`prompt=none` と SSO のブロック（`authenticate-silently` と `reuse-session`）の中で呼ぶので、自分のブロックを持たない（`calledFrom`）。
 *
 * @spec OIDC Core 1.0 §3.1.2
 */
export const endpoint = defineEndpoint({
  path: '/authorize',
  steps: [
    { id: 'parse-request', consumes: [], produces: ['params'] },
    { id: 'resolve-pushed-request', feature: 'par', consumes: ['params'], produces: ['params'] },
    { id: 'resolve-client', consumes: ['params'], produces: ['client'] },
    { id: 'fetch-request-uri', feature: 'request-object', consumes: ['params', 'client'], produces: ['params'] },
    { id: 'resolve-request-object', feature: 'request-object', consumes: ['params', 'client'], produces: ['effectiveParams', 'requestObjectClaims'] },
    { id: 'resolve-redirect-uri', consumes: ['params', 'effectiveParams', 'client'], produces: ['redirectUri', 'state'] },
    { id: 'resolve-jarm-response-mode', feature: 'jarm', consumes: ['params', 'effectiveParams', 'client', 'redirectUri', 'state', 'issuer'], produces: ['responseMode'] },
    { id: 'resolve-form-post-response-mode', feature: 'form-post-response-mode', consumes: ['params', 'effectiveParams', 'issuer'], produces: ['responseMode'] },
    { id: 'resolve-fragment-response-mode', feature: 'implicit-flow', consumes: ['params', 'effectiveParams', 'issuer'], produces: ['responseMode'] },
    { id: 'validate-request', consumes: ['params', 'effectiveParams', 'requestObjectClaims', 'client', 'redirectUri', 'state'], produces: ['validatedRequest'] },
    { id: 'validate-implicit-request', feature: 'implicit-flow', consumes: ['validatedRequest', 'params', 'effectiveParams', 'client', 'responseMode'], produces: [] },
    { id: 'validate-hybrid-request', feature: 'hybrid-flow', consumes: ['validatedRequest', 'params', 'effectiveParams', 'responseMode'], produces: [] },
    { id: 'validate-dpop-jkt', feature: 'dpop', consumes: ['validatedRequest', 'params', 'effectiveParams', 'requestObjectClaims'], produces: ['codeConfirmation'] },
    { id: 'create-transaction', consumes: ['validatedRequest', 'responseMode', 'codeConfirmation'], produces: ['transactionId', 'transaction', 'transactionTtlSeconds'] },
    { id: 'validate-prompt-combination', consumes: ['transactionId', 'transaction', 'issuer', 'responseMode'], produces: ['promptValues'] },
    { id: 'verify-id-token-hint', consumes: ['transactionId', 'transaction', 'issuer', 'responseMode'], produces: ['verifiedHintSubject'] },
    { id: 'authenticate-silently', consumes: ['promptValues', 'transactionId', 'transaction', 'verifiedHintSubject', 'issuer', 'responseMode'], produces: ['session'] },
    { id: 'reuse-session', consumes: ['promptValues', 'transactionId', 'transaction', 'transactionTtlSeconds', 'verifiedHintSubject'], produces: ['session'] },
    { id: 'issue-authorization-code', consumes: ['transactionId', 'transaction', 'session', 'issuer', 'responseMode'], produces: [], calledFrom: ['authenticate-silently', 'reuse-session'] },
    { id: 'continue-to-login', consumes: ['transactionId', 'transactionTtlSeconds'], produces: [] },
    { id: 'respond-error', consumes: ['responseMode'], produces: [] },
  ],
});
