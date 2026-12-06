import { defineEndpoint } from '../../_oidc-provider/endpoint';

/**
 * ログインフォームの認証情報を確かめ、合えば新しい OP のセッションを確立し、セッションの Cookie を付けて同意画面へリダイレクトする。
 * 認証情報が誤っていれば失敗を 1 回数え、残りの回数を添えてログイン画面へリダイレクトする。
 *
 * 失敗の回数が上限に達したとき、フォームが別オリジンから送られたとき、トランザクションが見つからないとき、`csrf_token` が一致しないときは、OP のエラーページへリダイレクトする。
 * 署名鍵を読み込めないときは、503 で応答する。
 *
 * ここに並べるのは、`route.ts` のログインフォームの POST のステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/endpoints/login/steps/`）と同じである。
 * ログイン画面（GET `/login`）は、`page.tsx` が同じエンドポイントの `load-transaction` と `describe-login-screen` のステップで描画する。
 *
 * @spec OIDC Core 1.0 §3.1.2.3
 */
export const endpoint = defineEndpoint({
  path: '/login/submit',
  steps: [
    { id: 'reject-cross-origin-post', consumes: [], produces: [] },
    { id: 'load-transaction', consumes: [], produces: ['transactionId', 'transaction'] },
    { id: 'validate-csrf-token', consumes: ['transaction', 'csrfToken'], produces: [] },
    { id: 'authenticate-user', consumes: ['username', 'password'], produces: ['user'] },
    { id: 'record-login-failure', consumes: ['transactionId', 'transaction'], produces: [] },
    { id: 'discard-session-for-fresh-login', consumes: ['transactionId', 'transaction'], produces: [] },
    { id: 'establish-session', consumes: ['user'], produces: ['sessionId', 'authTime'] },
    { id: 'hand-off-to-consent', consumes: ['transactionId', 'user', 'sessionId', 'authTime'], produces: ['outcome'] },
  ],
});
