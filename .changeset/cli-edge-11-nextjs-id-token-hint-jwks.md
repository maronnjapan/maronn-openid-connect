---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードに、Hono、Express、Fastify の生成コードと同じ内容の `_oidc-provider/id-token-hint-jwks.ts` を足す（import の拡張子だけが違う）。`id_token_hint` と ID-JAG の `subject_token` を検証する JWK Set は、`provider.ts` の `idTokenHintJwks(keys)` の代わりに、依存を受け取る `idTokenHintJwks(deps)` が返す。依存に `jwksProvider` があればその JWK Set を、無ければ OP が ID トークンに署名する鍵の公開鍵を返す。Next.js の生成コードは `jwksProvider` を組み立てないので、返す JWK Set は変わらない。

まだ `dependencies()` で依存を受け取らない認可エンドポイント、ログアウトエンドポイント、ID-JAG の発行は、`provider.ts` の `assembledDependencies` に読み込んだ ID トークンの署名鍵を足して渡す。生成した後で `provider.ts` の `idTokenHintJwks()` を呼んでいたら、`id-token-hint-jwks.ts` の `idTokenHintJwks()` に依存を渡して呼ぶ。
