import { defineEndpoint } from '../../_oidc-provider/endpoint';

/**
 * クライアントを認証し、そのクライアントに発行されたトークンを失効させて、ボディが空の 200 で応答する。
 * リフレッシュトークンを失効させるときは、同じグラントのアクセストークンも失効させる。
 * ストアにないトークンにも、同じ 200 で応答する。
 * ほかのクライアントに発行されたトークンや不正なリクエストには OAuth のエラーレスポンスで応答し、成功のレスポンスにもエラーレスポンスにも `Cache-Control: no-store` を付ける。
 * 署名鍵を読み込めないときは、503 で応答する。
 *
 * ここに並べるのは、`route.ts` の失効エンドポイントのステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/features/revocation/endpoints/revocation/steps/`）と同じである。
 *
 * @spec RFC 7009 §2
 */
export const endpoint = defineEndpoint({
  path: '/revoke',
  steps: [
    { id: 'parse-request', consumes: [], produces: ['params', 'authorization'] },
    { id: 'authenticate-client', consumes: ['params', 'authorization'], produces: ['authenticatedClientId'] },
    { id: 'resolve-token', consumes: ['params', 'authenticatedClientId'], produces: ['token', 'resolved'] },
    { id: 'revoke-token', consumes: ['token', 'resolved', 'authenticatedClientId'], produces: [] },
    { id: 'respond', consumes: [], produces: [] },
    { id: 'respond-error', consumes: [], produces: [] },
  ],
});
