import { defineEndpoint } from '../../_oidc-provider/endpoint';

/**
 * 認証したクライアントが送った認可リクエストのパラメータを、認可エンドポイントと同じ規則で検証して保存する。
 * 201 で、`/authorize` に渡す `request_uri` とその有効期間（`expires_in`）を返す。
 *
 * 失敗したときはトークンエンドポイントと同じ形の JSON のエラーで応答し（クライアントの認証の失敗は 401、それ以外は 400）、リダイレクトはしない。
 * DPoP の機能があれば、プッシュされた `dpop_jkt` の形を `DPoP` ヘッダーの有無にかかわらず確かめ（JWK Thumbprint の形でなければ 400 の `invalid_request`）、リクエストに `DPoP` ヘッダーがあれば、その鍵を `dpop_jkt` として保存するリクエストに入れる。
 * DPoP の機能があり、設定が認可サーバーに DPoP の nonce を求めるときは、`DPoP` ヘッダーのあるリクエストには、リクエストを解析した後のどのレスポンスにも次の nonce（`DPoP-Nonce`）を付け、認可サーバーが最近発行した nonce の無い DPoP proof を 400 の `use_dpop_nonce` で拒否する。
 * そのときも、`DPoP` ヘッダーの値が二つあるか、空か、空白を含むリクエストへの 400 の `invalid_dpop_proof` と、nonce の秘密が 32 バイトより短いときの 500 には、nonce を付けない。
 * 署名鍵を読み込めないときは、503 で応答する。
 *
 * 実験的な機能で、`--enable par` を指定したときに生成される。
 * ここに並べるのは、`route.ts` の PAR エンドポイントのステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/features/par/endpoints/par/steps/` と、dpop の機能の `_oidc-provider/features/dpop/steps/`）と同じである。
 *
 * @spec RFC 9126 §2
 */
export const endpoint = defineEndpoint({
  path: '/par',
  steps: [
    { id: 'parse-request', consumes: [], produces: ['params', 'authorization'] },
    { id: 'require-pushed-dpop-nonce', feature: 'dpop', consumes: ['responseHeaders'], produces: ['dpopNonceCheckedAt', 'dpopNonceRejection'] },
    { id: 'authenticate-client', consumes: ['params', 'authorization'], produces: ['clientId', 'pushedParams'] },
    { id: 'bind-pushed-dpop-key', feature: 'dpop', consumes: ['pushedParams', 'dpopNonceCheckedAt'], produces: ['dpopBoundParams', 'dpopRejection'] },
    { id: 'validate-request', consumes: ['pushedParams', 'dpopBoundParams'], produces: [] },
    { id: 'store-request', consumes: ['clientId', 'pushedParams', 'dpopBoundParams'], produces: ['parResponse'] },
    { id: 'respond', consumes: ['parResponse'], produces: [] },
    { id: 'respond-error', consumes: [], produces: [] },
  ],
});
