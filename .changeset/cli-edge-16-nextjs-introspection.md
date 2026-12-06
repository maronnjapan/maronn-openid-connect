---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードのイントロスペクションエンドポイント（`app/(introspection)/introspect/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`introspect()` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/features/introspection/endpoints/introspection/steps/` と、jwt-introspection-response の機能の `steps/sign-response.ts` のステップを呼ぶ。これらのファイルと、二つの機能の `request.ts`、`features/introspection/endpoints/introspection/response.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す応答の記述を `toResponse()` でレスポンスにする。署名鍵を読み込む `[load-signing-keys]` のブロックは無くなり、鍵を読み込めないときは `POST` が今までどおり 503 で応答する。

- introspection の機能は、`features/introspection/dependencies.ts` で依存に `introspectionAccessTokenResolver` と `introspectionRefreshTokenResolver` を足し、`feature.ts` の `context` のフックで `stores` から作る。ルートのモジュール変数のリゾルバは無くなる。
- jwt-introspection-response の機能の `respond.ts`（`respondIntrospectionJwt()`）は無くなり、`steps/sign-response.ts` の `signIntrospectionResponse(deps, input, introspection, authenticatedClientId)` に代わる。機能のブロックの id は `respond-jwt` から `sign-response` に変わる。

ボディを読めないリクエストには、Hono などと同じくキャッシュさせない 500 の `server_error`（JSON）で応答する（今までは Next.js の既定の 500 だった）。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。生成した後で `introspect/route.ts` のブロックや `respond.ts` の関数を変えていたら、同じ変更を対応するステップに移す。
