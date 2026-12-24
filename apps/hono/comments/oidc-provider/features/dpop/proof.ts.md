## verifyDpopRequestProof

リクエストの DPoP proof を検査し、その鍵の JWK Thumbprint を返す。

次の順に検査の関数を呼ぶ（RFC 9449 §4.3）。
1. JWS を分解し、`typ` が `dpop+jwt`（またはそれと同じ型の `application/dpop+jwt`）であることと JOSE ヘッダーを確かめる（`decodeDpopProof()`）
2. `alg` が設定の `dpopSigningAlgValuesSupported` のうちこの実装が検証できるものであることを確かめる（`validateDpopProofAlg()`）
3. `jwk` が `alg` の公開鍵であることを確かめ、その鍵で署名を検証する（`validateDpopProofJwk()`、`verifyDpopProofSignature()`）
4. `jti`、`htm`、`htu`、`iat` を確かめる（`validateDpopProofClaims()`）。`htu` は、プロキシの後ろでもクライアントが見る URL と比べられるよう、リクエストの URL ではなく issuer とエンドポイントのパスから組み立てる（`endpointUrisOf()`）。`iat` の範囲は設定の `dpopProofMaxAgeSeconds` と `dpopProofLeewaySeconds` で決まる
5. `target.nonceServer` があれば、`nonce` がそのサーバーの最近発行した nonce であることを確かめる（`validateDpopProofNonce()`）。`target.nonceCheckedAt` があれば、今ではなくその時刻で確かめる。nonce の鍵は `OidcProviderOptions.dpopNonceSecret` の秘密（dpop の機能が依存の `dpopNonceSecret` に入れる）から作り（`dpopNonceKeyOf()`）、受け付ける期間は設定の `dpopNonceLifetimeSeconds` で決まる
6. 保護されたリソースへのリクエストでは、`ath` がアクセストークンのハッシュであることを確かめる（`validateDpopProofAccessTokenHash()`）
7. `jti` を消費し、同じ DPoP proof の再利用を拒否する（`consumeDpopProofJti()`）

`jti` を覚えるストアには、private_key_jwt のクライアントアサーションの `jti` を覚えるストア（`clientAssertionJtiStore`）を使う。
キーの形が違う（DPoP は `["dpop", jkt, jti のハッシュ]`）ので、二つの `jti` が重なることはない。
nonce は `jti` を消費する前に確かめるので、nonce を受け付けない DPoP proof の `jti` は、ほかの検査で拒否した DPoP proof と同じく覚えない。

@spec RFC 9449 §4.3
@spec RFC 9449 §8
@spec RFC 9449 §9
@spec RFC 9449 §11.1
@throws {DpopError} `invalid_dpop_proof`: DPoP proof を受け付けないとき
@throws {DpopError} `use_dpop_nonce`: `target.nonceServer` があり、`nonce` がそのサーバーの最近発行した nonce でないとき
@throws {Error} 設定の `dpopProofMaxAgeSeconds` か `dpopProofLeewaySeconds` が 0 以上の有限の数でないとき、nonce を確かめるのに秘密が 32 バイトより短いか `dpopNonceLifetimeSeconds` が 0 以上の有限の数でないとき（設定の誤り）

[^1]: 署名とクレームを確かめた後で消費する。検証できない DPoP proof の `jti` を覚えると、正しいクライアントの `jti` を先に使わせる妨害ができるためである。

## DpopProofJtiStore.consume

`key` を `expiresAt`（Unix epoch 秒）まで覚え、初めての `key` なら `true`、覚えている `key` なら `false` を返す。

## readDpopProofHeader

`DPoP` ヘッダーの値から DPoP proof を返す。

ヘッダーがなければ `undefined` を返す。
同じ名前のヘッダーは `, ` でつながった一つの値で届く（`ProviderRequest` の `headers`）ので、`,` を含む値は複数の `DPoP` ヘッダーとして拒否する（JWT のコンパクト形式は `,` を含まない）。
空の値、空白を含む値も、一つの JWT ではないので拒否する。

@spec RFC 9449 §4.1
@spec RFC 9449 §4.3
@throws {DpopError} `invalid_dpop_proof`: ヘッダーが複数あるとき、一つの JWT でないとき

## decodeDpopProof

DPoP proof を JWS のコンパクト形式として分解し、ヘッダー、クレーム、署名の対象と署名を返す。

`.` で区切った三つのセグメントからなり、ヘッダーとペイロードが JSON のオブジェクトで、署名のセグメントが空でないものだけを受け付ける。
ヘッダーは、`typ` が `dpop+jwt` で、文字列の `alg` と `jwk` を持たなければならない。
`typ` はメディアタイプなので大文字と小文字を区別せず、`application/` を付けた `application/dpop+jwt` も同じ型として受け付ける（RFC 7515 §4.1.9）。
ヘッダーの `crit`（RFC 7515 §4.1.11）は、この実装が理解する拡張が無いので、あれば拒否する。
署名は検証しないので、返したクレームは {@link verifyDpopProofSignature} が通るまで信用しない。

@spec RFC 9449 §4.2
@spec RFC 9449 §4.3
@spec RFC 7515 §7.1
@throws {DpopError} `invalid_dpop_proof`: 形式が正しくないとき

## validateDpopProofAlg

DPoP proof の `alg` が、OP の受け付ける非対称鍵の署名であることを確かめる。

`acceptedAlgs` は OP が DPoP proof に受け付ける alg（`dpopSigningAlgsOf()` の値）で、この実装が検証できない値は含めても受け付けない。
`none` と MAC（HS 系）は、`acceptedAlgs` に含めても受け付けない。

@spec RFC 9449 §4.3
@spec RFC 9449 §5.1
@throws {DpopError} `invalid_dpop_proof`: `alg` を受け付けないとき

## verifyDpopProofSignature

DPoP proof の署名を、`jwk` ヘッダーの公開鍵で検証する。

`jwk` は `validateDpopProofJwk()` が公開鍵であることを確かめた値を渡す。

@spec RFC 9449 §4.3
@spec RFC 7515 §5.2
@throws {DpopError} `invalid_dpop_proof`: 署名を検証できないとき

## validateDpopProofClaims

DPoP proof の `jti`、`htm`、`htu`、`iat` を確かめ、`jti` の消費に使う値を返す。

次をすべて満たすときだけ受け付ける。
- `jti` が空でない文字列で、{@link MAX_DPOP_PROOF_JTI_LENGTH} 文字より長くない
- `htm` がリクエストの HTTP メソッドと同じである
- `htu` が、エンドポイントの URI のどれかと、クエリとフラグメントを除いて同じである（どちらも {@link normalizeDpopHtu} で正規化して比べる）
- `iat` が数値で、`now - maxAgeSeconds - leewaySeconds` 以上、`now + leewaySeconds` 以下である

`nonce` は確かめない（nonce を求めるエンドポイントでは {@link validateDpopProofNonce} が確かめる）。
`maxAgeSeconds` か `leewaySeconds` が 0 以上の有限の数でない（設定に無い `undefined`、`NaN`、負の数など）ときは、範囲を決められないので、クレームを確かめずに `Error` を投げる。
`undefined` や `NaN` のままでは `iat` の比較がどれも偽になり、どの `iat` も受け付けて、`jti` を覚える期限も無くなるためである。

@spec RFC 9449 §4.2
@spec RFC 9449 §4.3
@spec RFC 9449 §11.1
@throws {DpopError} `invalid_dpop_proof`: どれかを満たさないとき
@throws {Error} `maxAgeSeconds` か `leewaySeconds` が 0 以上の有限の数でないとき（設定の誤り）

[^2]: RFC 9449 §11.1: 必要以上に大きな `jti` の DPoP proof は受け付けない。
[^3]: 受け付ける最後の秒（`now` が `iat + maxAge + leeway` 以下の整数）の次の秒までを、`jti` を覚える期間にする。`jti` のストアは期限の時刻になった `jti` を忘れてよい（`DpopProofJtiStore`）ので、最後の秒を期限にすると、その秒の再利用を見逃す。

## validateDpopProofNonce

DPoP proof の `nonce` が、`scope` のサーバーが `key` で最近発行した nonce であることを確かめる。

`nonce` が無いときと、文字列でないとき、そのサーバーが発行した nonce でないとき、`policy.lifetimeSeconds` より古いとき（`verifyDpopNonce()`）は拒否する。
nonce を求めるサーバーは、`nonce` の無い DPoP proof を受け付けない（RFC 9449 §11.3）。
拒否には、そのサーバーの新しい nonce を入れてやり直すよう求める `use_dpop_nonce` を使う（RFC 9449 §8 / §9）。

@spec RFC 9449 §4.3
@spec RFC 9449 §8
@spec RFC 9449 §9
@spec RFC 9449 §11.3
@throws {DpopError} `use_dpop_nonce`: `nonce` を受け付けないとき
@throws {Error} `policy.lifetimeSeconds` が 0 以上の有限の数でないとき（設定の誤り）

## computeDpopAccessTokenHash

アクセストークンの `ath`（ASCII のアクセストークンの SHA-256 を base64url にした値）を返す。

@spec RFC 9449 §4.2

## validateDpopProofAccessTokenHash

保護されたリソースへの DPoP proof の `ath` が、一緒に提示されたアクセストークンのハッシュであることを確かめる。

トークンエンドポイントへの DPoP proof には呼ばない（`ath` はアクセストークンと一緒に送る DPoP proof だけのクレームである）。

@spec RFC 9449 §4.3
@spec RFC 9449 §7
@throws {DpopError} `invalid_dpop_proof`: `ath` がないとき、アクセストークンのハッシュと違うとき

## consumeDpopProofJti

DPoP proof の `jti` を消費し、使用済みなら拒否する。

キーは、DPoP proof の鍵の JWK Thumbprint と、`jti` の SHA-256 の base64url の組の JSON（`["dpop", jkt, hash]`）である。
`jti` の代わりにそのハッシュを覚えるので、ストアのキーの長さは `jti` の長さによらない（RFC 9449 §11.1）。
先頭の `"dpop"` で、同じストアを使う private_key_jwt の `jti` のキー（`[clientId, jti]`）と重ならないようにする。
署名とクレームを確かめた後で呼ぶ。検証できない DPoP proof の `jti` を覚えると、正しいクライアントの `jti` を先に使わせる妨害ができるためである。

@spec RFC 9449 §11.1
@throws {DpopError} `invalid_dpop_proof`: 同じ `jti` の DPoP proof がすでに使われたとき

## endpointUrisOf

issuer とエンドポイントのパスから、DPoP proof の `htu` と比べるエンドポイントの URI を返す。

OP のメタデータはエンドポイントの URL を issuer にパスをつないで作るので、`/` で終わる issuer（`https://op.example.com/`）では、パスの `/` が重なる（`https://op.example.com//token`）。
そのときは、メタデータのとおりの URI と、`/` を重ねない URI（`https://op.example.com/token`）の両方を返す。
メタデータのとおりに送るクライアントも、エンドポイントのパスのとおりに送るクライアントも、同じエンドポイントへの `htu` として受け付けるためである。
そのエンドポイントに mTLS 用の別名（設定の `mtlsEndpointAliases`、RFC 8705 §5）があれば、別名の URL も返す。mTLS のクライアントは、別名の URL へリクエストを送るためである。

@spec RFC 9449 §4.3
@spec RFC 8705 §5

## sha256Base64Url

文字列の UTF-8 の SHA-256 を、パディングのない base64url にして返す。

## decodeJsonObject

JWT のセグメントを base64url として復号し、JSON のオブジェクトとして返す。

復号できないとき、UTF-8 として読めないとき、JSON のオブジェクト（配列と `null` を除く）でないときは `undefined` を返す。

## invalidProof

DPoP proof の不備を表す `invalid_dpop_proof` のエラーを返す。

@spec RFC 9449 §5
@spec RFC 9449 §7.1
