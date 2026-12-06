import { defineEndpoint } from '../../_oidc-provider/endpoint';

/**
 * 同意フォームから送られたエンドユーザーの決定を受け取り、認可レスポンスをクライアントへ返す。
 * 承認なら認可コード（インプリシットフローとハイブリッドフローでは ID トークンやアクセストークン）を発行して同意を記録し、拒否なら `access_denied` を返す。
 *
 * 認可レスポンスは認可リクエストが求めたレスポンスモードで返し、トランザクションの Cookie を消す。
 * フォームが別オリジンから送られたとき、トランザクションが見つからないとき、`csrf_token` が一致しないとき、決定の値が `approve` でも `deny` でもないときは、OP のエラーページへリダイレクトする。
 * ログインが済んでいないときは `/login` へリダイレクトする。
 * 署名鍵を読み込めないときは、503 で応答する。
 *
 * ここに並べるのは、`route.ts` の同意フォームの POST のステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/endpoints/consent/steps/` と、機能の `steps/`）と同じである。
 * 同意画面（GET `/consent`）は、`page.tsx` が同じエンドポイントの `load-transaction` と `describe-consent-screen` のステップで描画する。
 *
 * @spec OIDC Core 1.0 §3.1.2.4
 */
export const endpoint = defineEndpoint({
  path: '/consent/decision',
  steps: [
    { id: 'reject-cross-origin-post', consumes: [], produces: [] },
    { id: 'load-transaction', consumes: [], produces: ['transactionId', 'transaction'] },
    { id: 'validate-csrf-token', consumes: ['transaction', 'csrfToken'], produces: [] },
    { id: 'deny-authorization', consumes: ['transactionId', 'transaction', 'issuer'], produces: ['outcome'] },
    { id: 'validate-decision', consumes: ['action'], produces: [] },
    { id: 'require-authenticated-subject', consumes: ['transactionId'], produces: ['session'] },
    { id: 'issue-implicit-response', feature: 'implicit-flow', consumes: ['transactionId', 'transaction', 'session', 'issuer'], produces: ['outcome'] },
    { id: 'issue-hybrid-response', feature: 'hybrid-flow', consumes: ['transactionId', 'transaction', 'session', 'issuer'], produces: ['outcome'] },
    { id: 'issue-authorization-code', consumes: ['transactionId', 'transaction', 'session'], produces: ['responseParams', 'authCodeData', 'grantedScope'] },
    { id: 'record-consent', consumes: ['transactionId', 'transaction', 'session', 'authCodeData', 'grantedScope'], produces: [] },
    { id: 'build-authorization-response', consumes: ['transaction', 'responseParams', 'authCodeData', 'issuer'], produces: ['outcome'] },
  ],
});
