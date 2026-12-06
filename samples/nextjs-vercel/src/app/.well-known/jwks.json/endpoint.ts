import { defineEndpoint } from '../../_oidc-provider/endpoint';

/**
 * OP が署名に使う鍵（ID トークン、アクセストークン、UserInfo のレスポンス）の公開鍵を、JWK Set の JSON で返す。
 * クライアントは、この公開鍵で署名を検証する。
 *
 * 鍵を入れ替えた後も残した古い鍵を含めて公開し、レスポンスは 1 時間キャッシュしてよい（`Cache-Control: public, max-age=3600`）。
 * 署名鍵を読み込めないときは、503 の `server_error` で応答する。
 * 鍵を書き出せないときは、500 の `server_error` で応答する。
 *
 * @spec OIDC Discovery 1.0 §3 (jwks_uri)
 */
export const endpoint = defineEndpoint({
  path: '/.well-known/jwks.json',
  steps: [
    { id: 'collect-public-keys', consumes: [], produces: ['keys'] },
    { id: 'export-jwks', consumes: ['keys'], produces: ['jwks'] },
    { id: 'respond', consumes: ['jwks'], produces: [] },
  ],
});
