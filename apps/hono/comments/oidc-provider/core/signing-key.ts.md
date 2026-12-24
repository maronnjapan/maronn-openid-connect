## SigningKeyProvider.getSigningKeys

新しいトークンに署名する鍵を先頭にした配列を返す。

## selectSigningKeyByAlg

`requestedAlg` に合う署名鍵のうち、先頭の鍵を返す。

`requestedAlg` には、クライアントの `id_token_signed_response_alg` など、`*_signed_response_alg` のメタデータの値を渡す。
`undefined` なら、OpenID Connect の既定値の `RS256` を使う（OIDC Dynamic Client Registration 1.0 §2）。
鍵の `alg` は秘密鍵のアルゴリズムから求め、求められない鍵（アルゴリズムの情報を持たないスタブの鍵など）は飛ばす。

同じ `alg` の鍵が複数あるとき（ローテーションの途中など）は、配列の先頭に近い鍵を選ぶ。
鍵の配列は、新しいトークンに署名する鍵が先頭に来るように並べてあるためである（{@link SigningKeyProvider}）。

一致する鍵がなければ `Error` を投げ、呼び出し側はこれをサーバーの設定の誤りとして扱う。
署名できない `alg` を公開したまま進めると、クライアントが検証できない ID トークンを発行することになるためである。

@spec OIDC Dynamic Client Registration 1.0 §2
@throws {Error} `keys` が空のとき、または `alg` が一致する鍵がないとき

## assertHasRs256Key

RS256 の鍵が一つもなければ `Error` を投げる。

RS256 の鍵とは、SHA-256 を使う RSASSA-PKCS1-v1_5 の鍵である。
OP は RS256 に対応しなければならない（MUST、OIDC Core 1.0 §15.1）。
この要求は鍵の集合に対するもので、RS256 で署名できれば、ES256 などを好むクライアントのためにほかの鍵を加えてもよい。
アルゴリズムを求められない鍵は、RS256 の鍵として数えない。

@spec OIDC Core 1.0 §15.1
@throws {Error} RS256（SHA-256 を使う RSASSA-PKCS1-v1_5）の鍵がないとき

## assertKidStrategyConsistent

`kid` が空か重複する鍵があれば `Error` を投げる。

鍵を二つ以上公開するときは、すべての鍵が空でない `keyId` を持ち、`keyId` が互いに異なっていなければならない。
`kid` は JWK Set の複数の鍵から使う鍵を選ぶための値であり（RFC 7517 §4.5）、鍵をローテーションするときや複数の鍵を使うときは `kid` で鍵を選ぶことが想定されている（OIDC Core 1.0 §10.1）。
`kid` が空だったり重複していたりすると、RP は検証に使う鍵を一つに決められず、ID トークンの検証が気付かれないまま失敗するおそれがある。

鍵が一つだけのときは何も確かめない。
一つの鍵は `kid` がなくても一意に決まり、OIDC Core 1.0 §10.1 も JWK Set が複数の鍵を持つときにだけ `kid` を求めているためである。

@spec RFC 7517 §4.5
@spec OIDC Core 1.0 §10.1
@throws {Error} 鍵が複数あり、空の `keyId` か重複した `keyId` を持つ鍵があるとき

## assertKeyStrength

強度が足りない署名鍵があれば `Error` を投げる。

鍵を順に確かめ、最初に見つかった弱い鍵で `Error` を投げる。
鍵の種類ごとの条件は次のとおりである:
- RSA の鍵は、公開鍵の JWK の `n` から求めたモジュラスのビット長が `minRsaModulusBits`（既定値は 2048）以上でなければならず、`n` がない鍵も拒否する。
- EC の鍵は、曲線（`crv`）が `allowedCurves`（既定値は P-256、P-384、P-521）のどれかでなければならない。
- RSA と EC 以外の種類の鍵は、対応していない鍵として拒否する。

署名を信頼できるかどうかは、署名した鍵の強度で決まる（RFC 8725 §3.5、§3.3）。
Web Crypto の `importKey()` は 512 ビットや 1024 ビットの RSA の鍵も受け付けるので、設定を誤った OP が、検証は通るのに偽造できる ID トークンを配布するおそれがある。
そこで起動時に {@link assertHasRs256Key} と一緒に呼び、弱い鍵がトークンに署名する前に拒否する。

エラーのメッセージには問題の鍵の `keyId` を含め、運用者が鍵を特定できるようにする。
このメッセージはログと起動時のためのもので、クライアントに返す `error_description` には含めない。

@spec RFC 8725 §3.5
@spec RFC 8725 §3.3
@throws {Error} 強度が足りない鍵、`n` がない RSA の鍵、許されていない曲線の EC の鍵、RSA でも EC でもない鍵があるとき

## CachedSigningKeyProvider.invalidate

キャッシュした鍵を捨てる。次の `getSigningKeys()` は `base.getSigningKeys()` を呼んで読み直す。

## createCachedSigningKeyProvider

`base` の署名鍵をキャッシュするプロバイダを返す。

返すプロバイダの `getSigningKeys()` は、キャッシュがないとき、またはキャッシュしてから `ttlMs` ミリ秒を超えたときだけ `base.getSigningKeys()` を呼び、結果をキャッシュしてから返す。
それ以外のときは、キャッシュした鍵を返す。
`base.getSigningKeys()` が失敗したときは、キャッシュを更新せずにそのエラーを投げる。
`invalidate()` はキャッシュを捨て、次の `getSigningKeys()` に `base` から読み直させる。

リクエストのたびにシークレットストアを読みに行くのを避けつつ、ローテーションした鍵を `ttlMs` ミリ秒後には読み込める。
ローテーションをすぐに反映するときは、鍵を変えた後で `invalidate()` を呼ぶ。

@spec OIDC Core 1.0 §10.1.1
