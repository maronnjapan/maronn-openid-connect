import { defineEndpoint } from '../../_oidc-provider/endpoint';

/**
 * 認証したコンフィデンシャルクライアントに、提示されたトークンが有効であるかどうかと、有効ならその内容（`scope`、`client_id`、`sub`、`exp` など）を JSON で返す。
 * 登録されていない、期限切れ、まだ有効になっていない、ローテーションで使用済みになったトークンには、`{ active: false }` だけを返す。
 * クライアントが `application/token-introspection+jwt` を求めたときは、同じ内容を署名付きの JWT で返す（`jwt-introspection-response` 機能）。
 * 失敗したときは OAuth のエラーレスポンスで応答し、イントロスペクションのレスポンスにもエラーレスポンスにも `Cache-Control: no-store` を付ける。
 * 署名鍵を読み込めないときは、503 で応答する。
 *
 * ここに並べるのは、`route.ts` のイントロスペクションエンドポイントのステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/features/introspection/endpoints/introspection/steps/` と、機能の `steps/`）と同じである。
 *
 * @spec RFC 7662 §2
 */
export const endpoint = defineEndpoint({
  path: '/introspect',
  steps: [
    { id: 'parse-request', consumes: [], produces: ['params', 'authorization'] },
    { id: 'authenticate-client', consumes: ['params', 'authorization'], produces: ['authenticatedClientId'] },
    { id: 'resolve-token', consumes: ['params', 'authenticatedClientId'], produces: ['resolved'] },
    { id: 'build-response', consumes: ['resolved'], produces: ['introspection'] },
    { id: 'sign-response', feature: 'jwt-introspection-response', consumes: ['introspection', 'authenticatedClientId'], produces: [] },
    { id: 'respond', consumes: ['introspection'], produces: [] },
    { id: 'respond-error', consumes: [], produces: [] },
  ],
});
