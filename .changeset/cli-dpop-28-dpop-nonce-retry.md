---
'@maronn-openid-connect/cli': patch
---

`--enable dpop` で生成する OP で、認可サーバーが DPoP の nonce を求めるとき（`dpopNonceRequiredAtAuthorizationServer: true`。Next.js は環境変数 `OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1`）、トークンエンドポイントと PAR エンドポイントが、クライアントの認証の前に受け付けた nonce を、認証の後で古いとして拒否しないようにした（RFC 9449 §8）。

- nonce は、クライアントの認証の前のブロック（`[require-dpop-nonce]`、PAR では `[require-pushed-dpop-nonce]`）と、認証の後の DPoP proof の検査（`[verify-dpop-proof]`、PAR では `[bind-pushed-dpop-key]`）の二か所で確かめる。これまでは二つの検査がそれぞれ今の時刻を読んだので、受け付ける期間（`dpopNonceLifetimeSeconds`）の最後の秒にある nonce は、認証の前の検査を通り、認証が秒をまたぐと（`jwks_uri` から鍵を取るなど）認証の後の検査で 400 の `use_dpop_nonce` になった。そのときには `private_key_jwt` のクライアントアサーションの `jti` を使っているので、同じクライアントアサーションでやり直すと 401 の `invalid_client` になった。
- この版から、認証の後の検査は、認証の前の検査が nonce を受け付けた時刻で nonce を確かめる。そのようなリクエストは、nonce では拒否されず、後の検査の答えを受け取る（ほかに誤りが無ければトークンレスポンス、PAR エンドポイントは 201）。生成したパイプラインでは nonce で拒否するのは認証の前の検査だけになり、nonce で拒否したリクエストのクライアントアサーションは使用済みにならない（DPoP のガイドと CLI の README が言うとおり、同じクライアントアサーションでやり直せる）。
- 応答が変わるのは、設定が `true` で、認証の前の検査を通った nonce が認証の間に期間を過ぎたリクエストだけである。設定が `false`（既定）のとき、`DPoP` ヘッダーの無いリクエスト、UserInfo エンドポイントの応答は変わらない。DPoP proof の `iat` は、これまでどおり認証の後の時刻で確かめる。

生成コードの変更（`dpop` を有効にしたときだけ。有効にしない生成物は変わらない）:

- `features/dpop/server-nonce.ts`（Next.js は `_oidc-provider/features/dpop/server-nonce.ts`）の `requireDpopNonce()` が、nonce を受け付けた時刻を覚えるようになり、それを返す `dpopNonceCheckedAtOf()` が加わる。時刻は、Hono、Express、Fastify ではリクエストコンテキストの `dpopNonceCheckedAt` に、Next.js ではリクエストのオブジェクトをキーにした `WeakMap` に置く。
- `features/dpop/proof.ts` の `DpopProofTarget` に、nonce を確かめる時刻 `nonceCheckedAt?: number` が加わる。渡さなければ、これまでどおり今の時刻で確かめる。トークンエンドポイントの `verifyDpopTokenRequest()` と PAR エンドポイントの `bindPushedDpopKey()` が、`dpopNonceCheckedAtOf()` の時刻を渡す。
- パイプライン、Route Handler、ステップの meta（id と並び。`graph` の出力）は変わらない。ステップのファイルで変わるのは、`features/dpop/steps/verify-dpop-proof.ts` と `features/dpop/steps/bind-pushed-dpop-key.ts` の関数と、`steps/require-dpop-nonce.ts` と `steps/require-pushed-dpop-nonce.ts` の JSDoc である（Next.js では、同じ関数と JSDoc が `_oidc-provider/features/dpop/token.ts` と `par.ts` にある）。認証の前のブロックを除いて書き換えたパイプラインでは、認証の後の検査がこれまでどおり今の時刻で nonce を確かめる。
