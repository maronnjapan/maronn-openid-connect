---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードのクライアント登録エンドポイント（`--enable dynamic-client-registration` の `app/(dynamic-client-registration)/register/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`registerClient(deps, request)` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/` のステップを呼ぶ。これらのファイルと、同じフォルダの `request.ts`、`response.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す応答の記述を `toResponse()` でレスポンスにする。`endpoint.ts` のステップの並びも、ステップの `meta` と同じ値を読み書きする形になる。

- 登録の設定（`dynamicClientRegistrationConfig`）とストア（`dynamicClientStore`）は、機能の `context` のフック（`_oidc-provider/features/dynamic-client-registration/feature.ts`）が依存に入れる。どちらも今までと同じオブジェクトなので、アプリの起動時（`instrumentation.ts`）に `extendDynamicClientRegistrationConfig()` で変えた設定も、今までどおりステップに届く。依存の型は、同じフォルダの `dependencies.ts` で宣言する。
- dpop の機能のブロックが呼ぶ `registerDpopClientMetadata()` は、`_oidc-provider/features/dpop/register.ts` から、Hono などと同じ `_oidc-provider/features/dpop/steps/validate-dpop-client-metadata.ts` に移り、拒否を `Response` の代わりに記述で返す。`register.ts` は生成しなくなる。
- `route.ts` は、`registrableGrantTypes()`、`registrableScopes()`、`registrableRequestObjectSigningAlgs()`、`requestUriRegistrationPolicyOf()` を export しなくなる。同じ関数は、ステップの `steps/validate-metadata.ts` が export する。

署名鍵を読み込めないとき、クライアント登録エンドポイントは、Hono などと同じく、リクエストを確かめる前に 503 の `server_error` で応答するようになる（今までは、初期アクセストークンの 401 と、`Content-Type` と `Content-Length` の 400 を先に返していた）。設定の `verifyInitialAccessToken` が投げたときは、ほかのステップが投げたときと同じく `[respond-error]` のブロックで応答する。登録のエラー（`ClientRegistrationError`）なら 400、それ以外はキャッシュさせない 500 の `server_error`（JSON）である（今までは Next.js の既定の 500 だった）。ほかの応答（ステータス、ボディ、`WWW-Authenticate`、キャッシュのヘッダー）は変わらない。生成した後で `register/route.ts` を変えていたら、同じ変更を対応するステップに移す。
