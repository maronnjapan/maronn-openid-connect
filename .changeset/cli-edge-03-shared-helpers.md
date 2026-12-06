---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、複数のエンドポイントが使う helper が、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）を受け取る。`verifyPresentedClientCredential(deps, …)` と `verifyPrivateKeyJwtAssertion(deps, …)`（`client-auth.ts`、依存の型は `ClientAuthDependencies`）、`getClientKeyResolver(deps)` と `withRegisteredClientJwksUri(deps, …)`（`client-jwks-uri.ts`）、`idTokenHintJwks(deps)`（`id-token-hint-jwks.ts`）、DPoP の機能の `verifyDpopRequestProof(deps, …)`（`features/dpop/proof.ts`）になる。まだ `c` を受け取るステップは、`endpoints/handler.ts` の `dependenciesOf(c)` で依存を渡す。

DPoP の機能の `requireDpopNonce()`（`features/dpop/server-nonce.ts`）は、`DPoP` ヘッダーの値とハンドラーが持つレスポンスヘッダーを受け取り、次の nonce をそのレスポンスヘッダーの `DPoP-Nonce` に入れ、`nonce` を受け付けた時刻を返す。リクエストコンテキストには何も入れない。

`idTokenHintJwks()` は鍵の集合を必ず返す（`jwksProvider` が無ければ、ID トークンの署名鍵の公開鍵）。

自分で書いたコードがこれらの helper に `c` を渡していたら、`dependenciesOf(c)` を渡す。生成した OP の振る舞いは変わらない。
