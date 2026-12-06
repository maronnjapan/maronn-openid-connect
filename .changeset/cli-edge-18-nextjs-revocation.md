---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードの失効エンドポイント（`app/(revocation)/revoke/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`revoke()` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/features/revocation/endpoints/revocation/steps/` のステップを呼ぶ。これらのファイルと、`features/revocation/endpoints/revocation/request.ts`、`response.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。ステップの並びは、新しい `app/(revocation)/revoke/endpoint.ts` に書く。`POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す応答の記述を `toResponse()` でレスポンスにする。

revocation の機能は、`features/revocation/dependencies.ts` で依存に `revocationResolvers` を足し、`feature.ts` の `context` のフックで `stores` から作る。ルートのモジュール変数のリゾルバは無くなる。

署名鍵を読み込めないとき、失効エンドポイントは、Hono などと同じく 503 の `server_error` で応答するようになる（今までは鍵を読まずに応答していた）。ボディを読めないリクエストには、Hono などと同じくキャッシュさせない 500 の `server_error`（JSON）で応答する（今までは Next.js の既定の 500 だった）。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。生成した後で `revoke/route.ts` を変えていたら、同じ変更を対応するステップに移す。
