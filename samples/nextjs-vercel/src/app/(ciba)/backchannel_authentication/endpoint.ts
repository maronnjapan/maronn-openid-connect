import { defineEndpoint } from '../../_oidc-provider/endpoint';

/**
 * 消費デバイスからバックチャネル認証リクエストを受け付け、`/token` のポーリングに使う `auth_req_id` を JSON で返す。
 * クライアントを認証し、要求されたスコープを登録内容と照合してから、`login_hint` のユーザー宛ての保留中のリクエストを保存する。
 * エンドユーザーは自分のブラウザで `/ciba` を開いて承認か拒否をし、消費デバイスは `auth_req_id` でトークンエンドポイントをポーリングする。
 * 検証に失敗すると OAuth のエラーレスポンスで応答し、成功のレスポンスにもエラーレスポンスにも `Cache-Control: no-store` を付ける。
 * 署名鍵を読み込めないときは、503 で応答する。
 *
 * 実験的な機能で、`--enable ciba` を指定したときに生成される。
 * ここに並べるのは、`route.ts` のバックチャネル認証エンドポイントのステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/`）と同じである。
 *
 * @spec CIBA Core 1.0 §7
 */
export const endpoint = defineEndpoint({
  path: '/backchannel_authentication',
  steps: [
    { id: 'parse-request', consumes: [], produces: ['params', 'authorization'] },
    { id: 'authenticate-client', consumes: ['params', 'authorization'], produces: ['client'] },
    { id: 'validate-client-scope', consumes: ['params', 'client'], produces: [] },
    { id: 'create-request', consumes: ['params', 'client'], produces: ['cibaResponse'] },
    { id: 'respond', consumes: ['cibaResponse'], produces: [] },
    { id: 'respond-error', consumes: [], produces: [] },
  ],
});
