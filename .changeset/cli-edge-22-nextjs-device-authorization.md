---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードのデバイス認可エンドポイント（`--enable device-authorization-grant` の `app/(device-authorization-grant)/device_authorization/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`deviceAuthorization(deps, request)` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/` のステップを呼ぶ。これらのファイルと、同じフォルダの `request.ts`、`response.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す応答の記述を `toResponse()` でレスポンスにする。ステップの並びを書いた `endpoint.ts` も、同じフォルダに生成する。

クライアントは、`provider.ts` の `clientResolver` の代わりに依存の `tokenClientResolver` から探し、レコードは、機能の `context` のフックが依存に入れた `deviceAuthorizationStore` に保存する。どちらも今までと同じクライアントとストアである。`_oidc-provider/scopes.ts` は、Hono などの生成コードと同じ内容になる（独自のスコープのクレームを返す場所を説明するコメントだけが変わる）。

署名鍵を読み込めないとき、デバイス認可エンドポイントは、Hono などと同じく 503 の `server_error` で応答するようになる（今までは鍵を読まずに応答していた）。ボディを読めないリクエストには、Hono などと同じくキャッシュさせない 500 の `server_error`（JSON）で応答する（今までは Next.js の既定の 500 だった）。ほかの応答（ステータス、ボディ、`WWW-Authenticate`、キャッシュのヘッダー）は変わらない。生成した後で `device_authorization/route.ts` を変えていたら、同じ変更を対応するステップに移す。
