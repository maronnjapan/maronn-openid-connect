import { defineEndpoint } from '../../_oidc-provider/endpoint';

/**
 * デバイスからデバイス認可リクエストを受け付け、`device_code`、`user_code`、検証用の URI を JSON で返す。
 * クライアントを認証し、グラントタイプの登録とスコープを検証してから、保留中のレコードを保存する。
 * エンドユーザーは別のデバイスのブラウザで検証用の URI（`/device`）を開いてユーザーコードを入力し、デバイスは `device_code` でトークンエンドポイントをポーリングする。
 * 検証に失敗すると OAuth のエラーレスポンスで応答し、成功のレスポンスにもエラーレスポンスにも `Cache-Control: no-store` を付ける。
 * 署名鍵を読み込めないときは、503 で応答する。
 *
 * 実験的な機能で、`--enable device-authorization-grant` を指定したときに生成される。
 * ここに並べるのは、`route.ts` のデバイス認可エンドポイントのステップである。
 * 読む値と決める値は、各ステップの `meta`（`_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/`）と同じである。
 *
 * @spec RFC 8628 §3.1
 * @spec RFC 8628 §3.2
 */
export const endpoint = defineEndpoint({
  path: '/device_authorization',
  steps: [
    { id: 'parse-request', consumes: [], produces: ['params', 'authorization'] },
    { id: 'authenticate-client', consumes: ['params', 'authorization'], produces: ['client'] },
    { id: 'validate-request', consumes: ['params', 'client'], produces: ['scope'] },
    { id: 'issue-device-code', consumes: ['client', 'scope'], produces: ['record'] },
    { id: 'respond', consumes: ['record'], produces: [] },
    { id: 'respond-error', consumes: [], produces: [] },
  ],
});
