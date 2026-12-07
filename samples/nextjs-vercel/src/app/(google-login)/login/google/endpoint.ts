import { defineEndpoint } from '../../../_oidc-provider/endpoint';

/**
 * Google から送られた ID トークンを検証し、OP のセッションを確立して同意画面へリダイレクトする。
 *
 * 「Google でログイン」の `login_uri` で、ログインを終えたブラウザから ID トークンが POST で届く。
 * 検証した Google アカウントは OP のユーザーに対応付け（既定では初回のログインでユーザーを作る）、そのユーザーでトランザクションのセッションを始める。
 * 検証かトランザクションの読み込みに失敗したときは、OP のエラーページへリダイレクトする。
 * `config.googleLogin` が設定されていなければ 404、署名鍵を読み込めないときは 503 で応答する。
 *
 * ここに並べるのは、`route.ts` のステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/features/google-login/endpoints/login-google/steps/`）と同じである。
 *
 * @spec OIDC Core 1.0 §3.1.2.3
 */
export const endpoint = defineEndpoint({
  path: '/login/google',
  steps: [
    { id: 'verify-google-callback', consumes: [], produces: ['transactionId', 'subject'] },
    { id: 'load-transaction', consumes: ['transactionId'], produces: ['transaction'] },
    { id: 'discard-session-for-fresh-login', consumes: ['transactionId', 'transaction'], produces: [] },
    { id: 'establish-session', consumes: ['subject'], produces: ['sessionId', 'authTime'] },
    { id: 'hand-off-to-consent', consumes: ['transactionId', 'subject', 'sessionId', 'authTime'], produces: ['outcome'] },
  ],
});
