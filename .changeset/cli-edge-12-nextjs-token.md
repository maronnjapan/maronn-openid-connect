---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードのトークンエンドポイント（`app/token/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`token()` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/endpoints/token/steps/` と各機能の `steps/` のステップを呼ぶ。これらのファイルと、`endpoints/token/request.ts`、`endpoints/token/response.ts`、`features/dpop/request.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す応答の記述を `toResponse()` でレスポンスにして、ステップが `responseHeaders` に入れたヘッダー（DPoP の機能の `DPoP-Nonce`）を付ける。署名鍵を読み込む `[load-signing-keys]` のブロックは無くなり、鍵を読み込めないときは `POST` が 503 で応答する。

各機能の `grant.ts`（client-credentials、token-exchange、id-jag、device-authorization-grant、ciba）と、`features/dpop/token.ts`、`features/refresh-token/token.ts` は無くなる。そのブロックは、各機能の `steps/` のステップを呼ぶ。ステップは失敗を応答にして返す代わりに投げ、`[respond-error]` のブロックが OAuth のエラーレスポンスにする。ID-JAG で信頼する ID プロバイダの鍵を返す `resolveTrustedIdentityProviders()` は `features/id-jag/config.ts` に移り、`features/dpop/error-responses.ts` の `tokenEndpointRejectionOf()` は、トークンエンドポイントのエラーを返す `tokenEndpointErrorOf()` に変わる。

ボディを読めないトークンリクエストには、Hono などと同じく、キャッシュさせない 500 の `server_error`（JSON）で応答する。トークンエンドポイントのアクセストークンは、`provider.ts` の `accessTokenIssuer` ではなく、ステップがリクエストごとに設定の `accessTokenFormat` から選ぶ方式で発行する。生成した後で `token/route.ts` のブロック、`accessTokenIssuer`、無くなったファイルの関数を変えていたら、同じ変更を対応するステップに移す。
