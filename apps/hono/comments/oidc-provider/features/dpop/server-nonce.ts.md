## authorizationServerNonceOf

設定が認可サーバーに DPoP の nonce を求めるなら、nonce を発行して確かめるサーバーの役割（`'authorization-server'`）を返す。

設定の `dpopNonceRequiredAtAuthorizationServer` が false なら `undefined` を返す。
認可サーバーのエンドポイント（トークンエンドポイントと PAR エンドポイント）は、返った役割を {@link requireDpopNonce} と DPoP proof の検査（`DpopProofTarget.nonceServer`）に渡す。
`undefined` のときは、nonce を渡さず、DPoP proof の `nonce` も確かめない。
nonce を渡したサーバーだけが nonce を求めるので、渡した nonce の無い DPoP proof を受け付けることはない（RFC 9449 §11.3）。

@spec RFC 9449 §8
@spec RFC 9449 §11.3

## resourceServerNonceOf

設定が保護されたリソースに DPoP の nonce を求めるなら、nonce を発行して確かめるサーバーの役割（`'resource-server'`）を返す。

設定の `dpopNonceRequiredAtResourceServer` が false なら `undefined` を返す。
保護されたリソース（UserInfo エンドポイント）は、返った役割を {@link provideDpopNonce} と DPoP proof の検査（`DpopProofTarget.nonceServer`）に渡す。
`undefined` のときは、nonce を渡さず、DPoP proof の `nonce` も確かめない（RFC 9449 §11.3）。
認可サーバーとは役割が違うので、認可サーバーの nonce は受け付けず、保護されたリソースの nonce は認可サーバーが受け付けない（RFC 9449 §9）。

@spec RFC 9449 §9
@spec RFC 9449 §11.3

## provideDpopNonce

このリクエストへのレスポンスに、`server` が今発行した nonce を `DPoP-Nonce` ヘッダーで一つ付ける。

ヘッダーはハンドラの持つ `responseHeaders` に書くので、この後でステップが返すどのレスポンス（成功もエラーも）にも付く。
クライアントは、拒否されたリクエストをやり直すときも、受け付けられた次のリクエストでも、この nonce を DPoP proof に入れる（RFC 9449 §8 / §8.2 / §9）。
nonce の鍵は `OidcProviderOptions.dpopNonceSecret` の秘密（依存の `dpopNonceSecret`）から作る（`dpopNonceKeyOf()`）。

@spec RFC 9449 §8.2
@spec RFC 9449 §9
@throws {Error} 秘密が 32 バイトより短いとき（設定の誤り）

## requireDpopNonce

`DPoP` ヘッダーのあるリクエストへのレスポンスに `server` の新しい nonce を付け、DPoP proof の `nonce` が `server` の最近発行した nonce であることを確かめて、受け付けた時刻を返す。

`DPoP` ヘッダーがなければ何もせず、`undefined` を返す（DPoP を使わないリクエストには、nonce を渡さず、求めもしない）。
`DPoP` ヘッダーが一つの値（空でなく、空白もコンマも含まない）なら、拒否するときも含め、このリクエストへのレスポンスに、`server` が今発行した nonce を `DPoP-Nonce` ヘッダーで一つだけ付ける（ハンドラの持つ `responseHeaders` に書く。RFC 9449 §8 / §8.2）。
クライアントは、拒否されたリクエストをやり直すときも、受け付けられた次のリクエストでも、この nonce を DPoP proof に入れる。
次に、DPoP proof を署名を確かめずに分解し（`decodeDpopProof()`。JWS のコンパクト形式で、JOSE ヘッダーの `typ` が `dpop+jwt`、`alg` と `jwk` があり、`crit` が無いものだけを受け付ける）、`nonce` が無いか、`server` が `dpopNonceLifetimeSeconds` 秒の間に発行した nonce でなければ拒否する（`validateDpopProofNonce()`）。
署名を確かめないので、ここを通った DPoP proof も、後の DPoP proof の検査が署名と一緒に `nonce` を確かめ直す。
`nonce` を受け付けたら、その時刻（Unix epoch 秒）を返す。
クライアントの認証の後の DPoP proof の検査は、この時刻を `DpopProofTarget.nonceCheckedAt` に渡し、認証の前と同じ時刻で `nonce` を確かめる。
二つの検査の時刻が違うと、認証の前に受け付けた `nonce` を、認証の間に古くなったとして後で拒否し、そのときには `private_key_jwt` のクライアントアサーションの `jti` を消費しているので、クライアントは同じクライアントアサーションでやり直せないためである。
nonce の鍵は `OidcProviderOptions.dpopNonceSecret` の秘密（依存の `dpopNonceSecret`）から作る（`dpopNonceKeyOf()`）。

@spec RFC 9449 §8
@spec RFC 9449 §8.2
@spec RFC 9449 §11.3
@throws {DpopError} `use_dpop_nonce`: DPoP proof の `nonce` を受け付けないとき
@throws {DpopError} `invalid_dpop_proof`: `DPoP` ヘッダーが一つの DPoP proof の形でないとき（複数ある、空か空白を含む、JWS のコンパクト形式でない、`typ` が `dpop+jwt` でない、`alg` か `jwk` が無い、`crit` がある）
@throws {Error} 秘密が 32 バイトより短いとき、設定の `dpopNonceLifetimeSeconds` が 0 以上の有限の数でないとき（設定の誤り）
