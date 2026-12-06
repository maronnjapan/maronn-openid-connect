---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードの UserInfo エンドポイント（`app/userinfo/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`userinfo()` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/endpoints/userinfo/steps/` と DPoP の機能の `steps/` のステップを呼ぶ。これらのファイルと、`endpoints/userinfo/request.ts`、`endpoints/userinfo/response.ts`、`features/dpop/resource.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`GET` と `POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す応答の記述を `toResponse()` でレスポンスにして、ステップが `responseHeaders` に入れたヘッダー（DPoP の機能の `DPoP-Nonce`）を付ける。署名鍵を読み込む `[load-signing-keys]` のブロックは無くなり、鍵を読み込めないときは `GET` と `POST` が 503 で応答する。

`app/userinfo/response.ts` は `_oidc-provider/endpoints/userinfo/response.ts` に移る。`features/dpop/userinfo.ts` は無くなり、その関数は `features/dpop/steps/read-dpop-access-token.ts` と `features/dpop/steps/verify-dpop-access-token.ts` に移る。`readDpopUserInfoRequest()` は、`request` の代わりに依存、マッパーの値、`DPoP` ヘッダーの値、チャレンジ、レスポンスヘッダーを受け取る。`features/dpop/server-nonce.ts` の `provideDpopNonce(deps, server, responseHeaders)` は、`request` の代わりにレスポンスヘッダーを受け取り、次の nonce をその `DPoP-Nonce` に入れる。

ボディに `access_token` を繰り返したフォームの POST は、Hono などと同じく最後の値を読む（今までは最初の値を読んだ）。ほかの応答は変わらない。生成した後で `userinfo/route.ts` のブロックや、無くなったファイルの関数を変えていたら、同じ変更を対応するステップに移す。
