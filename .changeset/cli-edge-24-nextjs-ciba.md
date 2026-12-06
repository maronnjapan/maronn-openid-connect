---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードのバックチャネル認証エンドポイント（`--enable ciba` の `app/(ciba)/backchannel_authentication/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`backchannelAuthentication(deps, request)` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/` のステップを呼ぶ。これらのファイルと、同じフォルダの `request.ts`、`response.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す応答の記述を `toResponse()` でレスポンスにする。ステップの並びを書いた `endpoint.ts` も、同じフォルダに生成する。

クライアントは、`provider.ts` の `clientResolver` の代わりに依存の `tokenClientResolver` から探し、保留中のリクエストは、機能の `context` のフックが依存に入れた `cibaAuthenticationRequestStore` に保存する。`login_hint` のユーザーは、依存の `cibaUserResolver` で特定する。Next.js では、このフックが `_oidc-provider/features/ciba/user.ts` の `resolveCibaUser()` を呼ぶので、ユーザーの特定の仕方を変えるときは、今までどおり `resolveCibaUser()` を書き換える。どれも今までと同じクライアント、ストア、ユーザーである。

署名鍵を読み込めないとき、バックチャネル認証エンドポイントは、Hono などと同じく 503 の `server_error` で応答するようになる（今までは鍵を読まずに応答していた）。ボディを読めないリクエストには、Hono などと同じくキャッシュさせない 500 の `server_error`（JSON）で応答する（今までは Next.js の既定の 500 だった）。ほかの応答（ステータス、ボディ、`WWW-Authenticate`、キャッシュのヘッダー）は変わらない。生成した後で `backchannel_authentication/route.ts` を変えていたら、同じ変更を対応するステップに移す。

`_oidc-provider/http.ts` は `noStoreJson()` と `oauthError()` を export しなくなる。生成コードで使うところがなくなったためである。自分のコードで使っていたら、エンドポイントの `response.ts` の `noStore()` で記述を作って `toResponse()` でレスポンスにするか、`Response.json()` に `Cache-Control: no-store` と `Pragma: no-cache` を付けて返す。

Hono、Express、Fastify の生成コードでは、`features/ciba/endpoints/backchannel-authentication/steps/create-request.ts` の JSDoc だけが変わる。`login_hint` からユーザーを特定する処理を差し替える方法に、Next.js での場所を書き足した。
