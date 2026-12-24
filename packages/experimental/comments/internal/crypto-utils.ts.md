## verify

署名を公開鍵で検証し、有効なら true を返す。

署名は base64url として復号し、文字列は UTF-8 のバイト列にしてから検証する。
検証の方式は鍵のアルゴリズムで決まり、ハッシュ関数は `sign()` と同じ規則で選ぶ。

@throws {Error} 鍵のアルゴリズムが RSASSA-PKCS1-v1_5 でも ECDSA でもないとき
@throws {DOMException} 署名を base64 として復号できないとき（`atob()` が投げる）

[^1]: RFC 7518 §3.5: PS256 の salt は SHA-256 の出力と同じ 32 バイト。
[^2]: 曲線からハッシュ関数を選ぶ（P-256 は SHA-256、P-384 は SHA-384、それ以外は SHA-512）。

## generateRandomString

指定したバイト数の乱数を base64url で返す。

乱数は、暗号論的に安全な乱数生成器（CSPRNG）である `crypto.getRandomValues()` で作る。

@throws {DOMException} `byteLength` が 65536 を超えるとき（`crypto.getRandomValues()` の上限）

## arrayBufferToBase64Url

バイト列を base64url の文字列にして返す。

base64 で符号化してから、`+` を `-` に、`/` を `_` に置き換え、末尾のパディング（`=`）を取り除く。

[^3]: `noUncheckedIndexedAccess` で `number | undefined` になる型を `number` に絞り込む。範囲内の添字なので、実際には `undefined` にならない。
[^4]: base64 を base64url にする（`+` を `-` に、`/` を `_` に置き換え、末尾の `=` を取り除く）。

## base64UrlToArrayBuffer

base64url の文字列を復号したバイト列を返す。

`-` を `+` に、`_` を `/` に戻し、長さが 4 の倍数になるまで `=` を足してから、base64 として復号する。
`atob()` は base64url で使わない文字（`+`、`/`、`=`、空白など）の一部も受け付けるので、正規でない符号化を拒否する必要がある値（JWS の各部分など）には {@link base64UrlToArrayBufferStrict} を使う。

@throws {DOMException} base64 として復号できないとき（`atob()` が投げる）

[^5]: base64url を base64 に戻す（`-` を `+` に、`_` を `/` に置き換える）。
[^6]: 長さが 4 の倍数になるまで `=` を足す。
[^7]: 範囲内の添字では `charCodeAt()` は必ず数値を返すので、`undefined` の確認は要らない。

## base64UrlToArrayBufferStrict

文字と長さを検証してから base64url を復号して返す。

base64url で使わない文字（`+`、`/`、`=`、空白など）を含む値と、長さを 4 で割った余りが 1 の値（base64 としてありえない長さ）を拒否してから、{@link base64UrlToArrayBuffer} で復号する。
`atob()` はこうした値の一部を受け付けてしまうので、改ざんを拒否する必要がある復号（JWS のヘッダーやペイロードなど）ではこの関数を使う。

@throws {Error} base64url で使わない文字を含むとき、または長さを 4 で割った余りが 1 のとき

## stringToArrayBuffer

文字列を UTF-8 で符号化したバイト列を返す。

## rsaModulusBitLength

JWK の `n` から RSA のモジュラスのビット長を返す。

JWK の `n` は、RSA のモジュラスを base64url で符号化した値である（RFC 7518 §6.3.1.1）。
復号したバイト列から先頭のゼロのバイトを除き、残りのバイト数に 8 を掛けた値を返すので、結果は 8 の倍数になる。
先頭のゼロを除くのは、ASN.1 の DER が最上位ビットの立つ値の前に `0x00` を付けるためで、そのゼロも数えるとビット長を大きく見積もってしまう。

鍵の強度の方針（`assertKeyStrength()`）が、RSA の鍵長が下限を満たすかを判定するために使う。
副作用のない関数で、外部の依存を増やさないよう Web 標準の API だけで実装している。

@spec RFC 7518 §6.3.1.1

[^8]: 先頭のゼロのバイトを飛ばし、ビット長を大きく見積もらないようにする。

## extractAlgorithmParamsFromJwk

JWK から `importKey()` 用のアルゴリズムの指定を返す。

返す値は `crypto.subtle.importKey()` に渡すアルゴリズムの指定で、JWK の `kty`、`alg`、`crv` から次のように決める。
- `kty` が `RSA` で `alg` が `RS256`、`RS384`、`RS512` なら、RSASSA-PKCS1-v1_5 と SHA-256、SHA-384、SHA-512
- `kty` が `EC` で `crv` が `P-256`、`P-384`、`P-521` なら、ECDSA とその曲線

JWKS のルートで RS256、RS384、RS512 を決め打ちすると ES256 などの鍵を扱えないので、JWK の項目からアルゴリズムを決める。

@throws {Error} `kty` が `RSA` でも `EC` でもないとき、RSA の鍵の `alg` が上の 3 つのどれでもないとき（未指定も含む）、または EC の鍵の `crv` が上の 3 つのどれでもないとき（未指定も含む）

## rsaSigningHashOf

`alg` が RS256、RS384、RS512、PS256 なら、その署名に使うハッシュの名前を返し、ほかの alg なら `undefined` を返す。

@spec RFC 7518 §3.3

## ecSigningCurveOf

`alg` が ES256、ES384、ES512 なら、その署名に使う曲線の名前を返し、ほかの alg なら `undefined` を返す。

@spec RFC 7518 §3.4

## ecSigningAlgOfCurve

曲線 `crv` が P-256、P-384、P-521 なら、その曲線で署名する ES256、ES384、ES512 を返し、ほかの曲線なら `undefined` を返す。

@spec RFC 7518 §3.4

## resolveJwkSigningAlg

JWK で署名を検証してよい、ただ一つの JWS の署名アルゴリズムを返し、決められなければ `undefined` を返す。

鍵はちょうど一つのアルゴリズムで使い、それを処理のときに確かめなければならない（RFC 8725 §3.1 の MUST）。
署名を検証する側は、JOSE ヘッダーの `alg` がこの関数の返す値と一致する鍵だけを使う。
- RSA の鍵: `alg` が RS256、RS384、RS512、PS256 ならその値を、`alg` がなければ RS256 を返し、ほかの `alg`（PS512 など）なら `undefined` を返す。`alg` は省略できる（RFC 7517 §4.4）ので、省く JWK Set が多い。DCR の `validateJwks()` の正規化と同じ規則である
- EC の鍵: `crv` が P-256、P-384、P-521 ならそれぞれ ES256、ES384、ES512 を返し、`alg` があって `crv` と食い違えば `undefined` を返す
- ほかの鍵（`oct`、`OKP` など）: `undefined` を返す

@spec RFC 8725 §3.1
@spec RFC 7517 §4.4
@spec RFC 7518 §3.4

## importJwkForJwsVerification

公開鍵の JWK を、JWS の `alg` の署名の検証にだけ使える、エクスポートできない `CryptoKey` としてインポートして返す。

インポートの引数は、JWK ではなく `alg` から組み立てる。
RS 系は RSASSA-PKCS1-v1_5 と対応するハッシュ（RFC 7518 §3.3）、PS256 は RSA-PSS と SHA-256、ES 系は対応する曲線の ECDSA（RFC 7518 §3.4）である。
`verify()` は EC の曲線からハッシュを選ぶので、曲線を `alg` に固定すれば、検証のアルゴリズムは `alg` と一致する。

{@link resolveJwkSigningAlg} が `alg` と同じ値を返さない鍵（`kty`、`crv`、`alg` の食い違いや、`alg` のない RSA の鍵を RS384 で使う場合など）は拒否する（RFC 8725 §3.1）。
2048 ビット未満の RSA の鍵も拒否する（RFC 7518 §3.3 の MUST）。
インポートするのは公開鍵のメンバー（RSA は `kty`、`n`、`e`、EC は `kty`、`crv`、`x`、`y`）だけで、`use`、`key_ops`、秘密鍵のメンバーは渡さない。

@spec RFC 8725 §3.1
@spec RFC 7518 §3.3 / §3.4
@throws {Error} `alg` と鍵が対応しないとき、RSA の鍵が短いとき、鍵のメンバーが欠けているとき
@throws {DOMException} WebCrypto が鍵を受け付けないとき（`crypto.subtle.importKey()` が投げる）

[^9]: resolveJwkSigningAlg() は RS 系、PS256、ES 系しか返さないので、ここには来ない。
