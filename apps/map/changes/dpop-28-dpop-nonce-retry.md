# トークンと PAR のリクエストの DPoP nonce を、クライアントの認証の前と後で同じ時刻で確かめる（DPoP の段 28）

DPoP（RFC 9449）を生成 OP に入れる段の 28 個目で、認可サーバーが nonce を求めるとき（`dpopNonceRequiredAtAuthorizationServer: true`）の、トークンエンドポイントと PAR エンドポイントの nonce の検査の食い違いを直す。
nonce は、クライアントの認証の前のブロック（`[require-dpop-nonce]`、`[require-pushed-dpop-nonce]`）と、認証の後の DPoP proof の検査（`[verify-dpop-proof]`、`[bind-pushed-dpop-key]`）の二か所で確かめ、これまではそれぞれが時計を読み直していた。
そのため、受け付ける期間（`dpopNonceLifetimeSeconds`）の最後の秒にある nonce は、認証の前の検査を通り、認証が秒をまたぐと（`jwks_uri` から鍵を取るなど）認証の後の検査で 400 の `use_dpop_nonce` になった。
そのときには `private_key_jwt` のクライアントアサーションの `jti` を消費しているので、DPoP のガイドと CLI の README が言うとおりに同じクライアントアサーションでやり直すと、401 の `invalid_client` になっていた。
この段から、認証の後の検査は、認証の前の検査が nonce を受け付けた時刻で nonce を確かめる。認証の前に受け付けた nonce を、認証の後で古いとして拒否することはなくなり、そのリクエストは後の検査の答え（ほかに誤りが無ければトークン、PAR は 201）を受け取る。生成したパイプラインでは、nonce で拒否するのは認証の前の検査だけになるので、nonce で拒否したリクエストのクライアントアサーションは使用済みにならない。
変わるのは、設定が `true` で、認証の前の検査を通った nonce が、認証の間に期間を過ぎたリクエストの答えだけである。設定が `false`（既定）の OP、`DPoP` ヘッダーの無いリクエスト、dpop の機能の無い OP、UserInfo エンドポイントの答えは変わらない（地図の生きた OP のケースも、すべて期待どおりの状態とエラーで答える）。
DPoP proof の `iat` の検査は、これまでどおり認証の後の時刻で行う。

## requireDpopNonce, dpopNonceCheckedAtOf <!-- hono:oidc-provider/features/dpop/server-nonce.ts#requireDpopNonce hono:oidc-provider/features/dpop/server-nonce.ts#dpopNonceCheckedAtOf nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#requireDpopNonce nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#dpopNonceCheckedAtOf -->

認証の前の検査（`requireDpopNonce()`）は、nonce を受け付けたら、その時刻をリクエストに結びつけて覚え、`dpopNonceCheckedAtOf()` が返す。
二つの検査が同じ時刻を使えば、同じ nonce（同じ `DPoP` ヘッダーの同じ値）に同じ答えを出すので、認証の前に通した nonce を認証の後で拒否することがない。
時刻は、Hono ではリクエストコンテキストの `dpopNonceCheckedAt` に（`c.set()`）、Next.js ではリクエストのオブジェクトをキーにした `WeakMap` に置く。Next.js の `WeakMap` は、レスポンスのヘッダーを預ける `setResponseHeader()`（http.ts）と同じ形で、ほかのリクエストに混ざらず、リクエストと一緒に消える。
時刻を、パイプライン（Next.js は Route Handler）のブロックの出力として認証の後のブロックへ渡す形も比べたが、採らなかった。トークンと PAR のパイプライン、Route Handler、ステップの meta（`graph` の出力）を変えずに済み、認証の前のブロックの無いパイプライン（手で直したもの）でも、認証の後の検査がこれまでどおり今の時刻で動くためである。そのかわり、Hono のコンテキストへの書き込みと、Next.js の `WeakMap` を作るモジュールの初期化は、地図では値の行き先を型で辿れない配線として出る（http.ts の `setResponseHeader()` の `WeakMap` と同じ扱いで、値を読むのは `dpopNonceCheckedAtOf()` だけである）。
認証の前の検査で、期間の終わりに近い nonce を先に拒否する形も比べたが、採らなかった。受け付ける期間が設定より短くなり、決めた余裕より長くかかる認証では同じ食い違いが残るためである。
nonce を拒否したリクエストには時刻を覚えない。そのリクエストはそこで答えるので、後の検査は無い。

## verifyDpopRequestProof <!-- hono:oidc-provider/features/dpop/proof.ts#verifyDpopRequestProof nextjs:app/_oidc-provider/features/dpop/proof.ts#verifyDpopRequestProof -->

DPoP proof の検査に、nonce を確かめる時刻（`DpopProofTarget.nonceCheckedAt`）を渡せるようにした。渡されれば、今ではなくその時刻で nonce を確かめる。
署名を確かめた後の nonce の検査は、受け付ける DPoP proof の `nonce` が、その proof の署名した値であることを保つためのもので、時刻を変えてもその役目は変わらない（同じ時刻で確かめるので、認証の前の検査が受け付けた値と同じ値だけを受け付ける）。
渡さなければ、これまでどおり今の時刻で確かめる。UserInfo エンドポイント（認証の前の検査が無い）と、認証の前のブロックの無いパイプラインがこれにあたる。
`iat` の検査と `jti` の期限は、これまでどおり今の時刻で決める。認証の前の検査は `iat` を見ないので、そちらに時刻を合わせる理由が無い。

## verifyDpopTokenRequest, bindPushedDpopKey <!-- hono:oidc-provider/features/dpop/steps/verify-dpop-proof.ts#verifyDpopTokenRequest hono:oidc-provider/features/dpop/steps/bind-pushed-dpop-key.ts#bindPushedDpopKey nextjs:app/_oidc-provider/features/dpop/token.ts#verifyDpopTokenRequest nextjs:app/_oidc-provider/features/dpop/par.ts#bindPushedDpopKey -->

トークンエンドポイントと PAR エンドポイントの、認証の後の DPoP proof の検査に、認証の前の検査が nonce を受け付けた時刻（`dpopNonceCheckedAtOf()`）を渡すようにした。
設定が nonce を求めないときは、認証の前の検査が何もせず時刻も無いので、これまでと同じに動く（nonce も確かめない）。
テストは、`private_key_jwt` のクライアントの鍵を読む間に時計を 1 秒進め、期間の最後の秒にある nonce が受け付けられること（200、201）と、期間を 1 秒過ぎた nonce は認証の前に拒否され、同じクライアントアサーションでのやり直しが通ることを、両方のエンドポイントで Hono と Next.js の両方について確かめる。
