---
'@maronn-openid-connect/cli': patch
---

生成コードの説明のうち、プロバイダのロジックをフレームワークから引きはがした後の形と合わなくなっていたものを直す。コードの振る舞いは変わらない。

- `endpoints/login/request.ts` と `endpoints/consent/request.ts` の冒頭に、Next.js の Route Handler も同じマッパーを使うこと、ページは `transactionReferenceOfPage()` で同じ値を取り出すこと、フォームの値を読むのはハンドラーであることを書く。
- Express と Fastify の `web-router.ts` の冒頭に、Hono の API で書かれているのは縁（`app.ts`、`cors.ts`、`endpoints/handler.ts`、各エンドポイントの `pipeline.ts` と `page.ts(x)`、`pages/`、ビュー）で、ステップはコンテキストを受け取らないことを書く。
- `app.ts` の `ProviderStoresFactory` の説明に、Hono の `Context` と Express / Fastify の `WebContext` の違い（`c.env` の有無）を書く。
- `features/ciba/config.ts` の冒頭から、`cibaConfig` を読まないトークンエンドポイントの CIBA grant を外す。
- Next.js の `provider.ts` の冒頭と `assembledDependencies`、`clientResolver` の説明から、依存をまだ受け取らない Route Handler やページがあるという説明を消す。
- Next.js の `db/index.ts` の冒頭に、`instrumentation.ts` は CLI が生成しないことを書く。`features/dpop/feature.ts` の説明は、DPoP の登録のステップを import するのが `register/route.ts` だけであることに直す。
