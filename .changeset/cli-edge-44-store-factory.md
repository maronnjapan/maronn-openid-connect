---
'@maronn-openid-connect/cli': minor
---

Hono、Express、Fastify の生成コードで、`storage` オプションに渡す関数の型 `ProviderStoresFactory` を、共有の `store.ts` から縁の `app.ts` へ移す。引数の型は `any` ではなく、ルーターのリクエストコンテキスト（Hono は `Context`、Express と Fastify は `web-router.ts` の `WebContext`）になる。生成した後のコードで `store.ts` から `ProviderStoresFactory` を import していたら、`app.ts` から import する。

Next.js の生成コードの `store.ts` からも `ProviderStoresFactory` が無くなる（Next.js では使っていなかった）。`store.ts` の冒頭の説明は、独自のストアを渡す場所として、`createApp()` / `applyOidc()` の `storage` と、Next.js の `provider.ts` の `stores` の両方を挙げる。
