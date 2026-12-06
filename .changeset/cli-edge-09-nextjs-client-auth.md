---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードの `_oidc-provider/client-auth.ts` と `_oidc-provider/client-jwks-uri.ts` を、Hono、Express、Fastify の生成コードと同じ内容にする（import の拡張子だけが違う）。クライアントの認証は依存を受け取る `verifyPresentedClientCredential(deps, …)` と `verifyPrivateKeyJwtAssertion(deps, …)`（依存の型は `ClientAuthDependencies`）になり、登録された `jwks_uri` の鍵も読むリゾルバは、`provider.ts` の `getClientKeyResolver()` の代わりに `client-jwks-uri.ts` の `getClientKeyResolver(deps)` が返す。`withRegisteredClientJwksUri()` も、設定とクライアントのリゾルバを依存（`deps.config`、`deps.clientResolver`）で受け取る。

まだ `dependencies()` で依存を受け取らない Route Handler（トークン、イントロスペクション、リボケーション、PAR、デバイス認可、CIBA）と、リクエストオブジェクトの検証は、`provider.ts` が新しく公開する `assembledDependencies`（署名鍵を除いた依存）を渡す。署名鍵を読み込めないときの振る舞いは変わらない。

`jwks_uri` の鍵のキャッシュは、`shared()` の代わりに、Hono などと同じく `globalThis.__oidcClientJwksUriCache` に置く。どのモジュールの層からも同じキャッシュを使うことは変わらない。生成した後で `provider.ts` の `getClientKeyResolver()` を呼んでいたら、`client-jwks-uri.ts` の `getClientKeyResolver(assembledDependencies)` を呼ぶ。
