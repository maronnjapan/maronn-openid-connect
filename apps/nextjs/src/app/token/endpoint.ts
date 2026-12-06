import { defineEndpoint } from '../_oidc-provider/endpoint';

/**
 * クライアントを認証し、提示されたグラント（認可コード、リフレッシュトークン、有効にした機能が扱うグラント）を検証して、トークンレスポンスで応答する。
 * レスポンスには、アクセストークンと、`openid` スコープが許可されたときの ID トークンと、発行したときのリフレッシュトークンを含める。
 * DPoP の機能があり、リクエストが DPoP proof を送ったときは、アクセストークンとパブリッククライアントのリフレッシュトークンをその鍵に束縛し、`token_type` を `DPoP` にする。
 * 鍵に束縛した認可コードかリフレッシュトークンは、同じ鍵の DPoP proof を送ったリクエストだけが使える。
 * DPoP の機能があれば、`dpop_bound_access_tokens` を登録したクライアントは、DPoP proof を送ったリクエストでだけトークンを得られる。
 * DPoP の機能があり、設定が認可サーバーに DPoP の nonce を求めるときは、`DPoP` ヘッダーのあるリクエストには、リクエストを解析した後のどのレスポンスにも次の nonce（`DPoP-Nonce`）を付け、認可サーバーが最近発行した nonce の無い DPoP proof を 400 の `use_dpop_nonce` で拒否する。
 * そのときも、`DPoP` ヘッダーの値が二つあるか、空か、空白を含むリクエストへの 400 の `invalid_dpop_proof` と、nonce の秘密が 32 バイトより短いときの 500 には、nonce を付けない。
 * 失敗したときは OAuth のエラーレスポンスで応答し、トークンレスポンスにもエラーレスポンスにも `Cache-Control: no-store` を付ける。
 * 署名鍵を読み込めないときは、503 で応答する。
 *
 * ここに並べるのは、`route.ts` のトークンエンドポイントのステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/endpoints/token/steps/` と、機能の `steps/`）と同じである。
 * `responseHeaders` は、どのステップより前に `POST` が用意する。
 *
 * @spec OIDC Core 1.0 §3.1.3
 */
export const endpoint = defineEndpoint({
  path: '/token',
  steps: [
    { id: 'parse-request', consumes: [], produces: ['params', 'authorization'] },
    { id: 'require-dpop-nonce', feature: 'dpop', consumes: ['responseHeaders'], produces: ['dpopNonceCheckedAt'] },
    { id: 'authenticate-client', consumes: ['params', 'authorization'], produces: ['tokenClient', 'authenticatedClientId'] },
    { id: 'verify-dpop-proof', feature: 'dpop', consumes: ['tokenClient', 'dpopNonceCheckedAt'], produces: ['dpopJkt', 'tokenBinding'] },
    { id: 'validate-dpop-grant-binding', feature: 'dpop', consumes: ['params', 'authenticatedClientId', 'dpopJkt'], produces: [] },
    { id: 'dispatch-client-credentials', feature: 'client-credentials', consumes: ['params', 'tokenClient', 'tokenBinding'], produces: [] },
    { id: 'dispatch-id-jag-issuance', feature: 'id-jag', consumes: ['params', 'tokenClient'], produces: [] },
    { id: 'dispatch-id-jag-redemption', feature: 'id-jag', consumes: ['params', 'tokenClient', 'tokenBinding'], produces: [] },
    { id: 'dispatch-token-exchange', feature: 'token-exchange', consumes: ['params', 'tokenClient', 'tokenBinding'], produces: [] },
    { id: 'dispatch-device-code', feature: 'device-authorization-grant', consumes: ['params', 'tokenClient', 'authenticatedClientId', 'tokenBinding'], produces: [] },
    { id: 'dispatch-ciba', feature: 'ciba', consumes: ['params', 'tokenClient', 'authenticatedClientId', 'tokenBinding'], produces: [] },
    { id: 'validate-grant-type', consumes: ['params', 'tokenClient'], produces: ['grantType'] },
    { id: 'validate-refresh-token-grant', feature: 'refresh-token', consumes: ['params', 'authenticatedClientId', 'grantType'], produces: ['refreshTokenRequest'] },
    { id: 'validate-authorization-code-grant', consumes: ['params', 'authenticatedClientId', 'grantType', 'refreshTokenRequest'], produces: ['validatedRequest'] },
    { id: 'select-signing-keys', consumes: ['authenticatedClientId'], produces: ['signingKey', 'idTokenSigningKey'] },
    { id: 'resolve-subject', consumes: ['validatedRequest'], produces: ['subject', 'authTime', 'nonce'] },
    { id: 'decide-refresh-token-issuance', feature: 'refresh-token', consumes: ['tokenClient', 'validatedRequest'], produces: ['refreshTokenDecision'] },
    { id: 'resolve-acr-amr', consumes: ['subject', 'validatedRequest'], produces: ['acr', 'amr'] },
    { id: 'issue-access-token', consumes: ['signingKey', 'subject', 'validatedRequest', 'acr', 'tokenBinding'], produces: ['issuedAt', 'accessToken', 'accessTokenPayload', 'audience'] },
    { id: 'issue-id-token', consumes: ['idTokenSigningKey', 'accessToken', 'subject', 'authTime', 'nonce', 'validatedRequest', 'issuedAt', 'acr', 'amr'], produces: ['idToken'] },
    { id: 'persist-access-token', consumes: ['accessToken', 'accessTokenPayload', 'subject', 'validatedRequest', 'issuedAt', 'audience', 'acr', 'tokenBinding'], produces: [] },
    { id: 'issue-refresh-token', feature: 'refresh-token', consumes: ['refreshTokenDecision', 'subject', 'authTime', 'nonce', 'validatedRequest', 'issuedAt', 'audience', 'acr', 'amr', 'tokenBinding'], produces: ['refreshToken'] },
    { id: 'revoke-rotated-refresh-token', feature: 'refresh-token', consumes: ['params', 'validatedRequest'], produces: [] },
    { id: 'build-token-response', consumes: ['accessToken', 'idToken', 'refreshToken', 'validatedRequest', 'tokenBinding'], produces: ['tokenResponse'] },
    { id: 'respond', consumes: ['tokenResponse'], produces: [] },
    { id: 'respond-error', consumes: [], produces: [] },
  ],
});
