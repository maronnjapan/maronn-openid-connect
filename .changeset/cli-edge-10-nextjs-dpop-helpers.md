---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードの `_oidc-provider/features/dpop/proof.ts` を、Hono、Express、Fastify の生成コードと同じ内容にする（import の拡張子だけが違う）。DPoP proof の検査は依存を受け取る `verifyDpopRequestProof(deps, proof, target)`（依存の型は `DpopProofDependencies`）になり、設定、DPoP の nonce の秘密、`jti` を覚えるストアを、`provider.ts` のモジュール変数と環境変数の代わりに依存（`deps.config`、`deps.dpopNonceSecret`、`deps.clientAssertionJtiStore`）から読む。

`_oidc-provider/features/dpop/server-nonce.ts` の `requireDpopNonce()` も Hono などと同じ形になる。依存、`DPoP` ヘッダーの値、nonce のサーバー、レスポンスヘッダーを受け取り、次の nonce をレスポンスヘッダーの `DPoP-Nonce` に入れて、nonce を受け付けた時刻を返す。まだ依存を受け取らないトークンと PAR のブロックは、`request` を受け取る `requireRequestDpopNonce(deps, request, server)` を呼び、これが nonce を `setResponseHeader()` でレスポンスに預けて、時刻を `dpopNonceCheckedAtOf(request)` で読めるように覚える。`provideDpopNonce()` は依存を最初の引数に受け取る。これらのブロックは、`provider.ts` の `assembledDependencies` を渡す。

DPoP の nonce の秘密（環境変数 `OIDC_DPOP_NONCE_SECRET`）は、リクエストごとではなく、`provider.ts` が依存を組み立てるときに一度だけ読む。秘密を変えたら、サーバーを起動し直す。生成した後で `verifyDpopRequestProof()`、`requireDpopNonce()`、`provideDpopNonce()` を呼んでいたら、新しい引数に合わせて書き直す。
