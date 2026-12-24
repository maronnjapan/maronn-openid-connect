## profileOf

JWS のアルゴリズムの名前から、鍵の種類と Web Crypto のパラメータを返す。

{@link SUPPORTED_DPOP_SIGNING_ALGS} にないアルゴリズムには `undefined` を返す。
Ed25519 の公開鍵は 32 バイトである（RFC 8032 §5.1.5）。

@spec RFC 7518 §3.1
@spec RFC 8037 §3.1

[^1]: RSASSA-PSS の salt は、ハッシュの出力と同じ長さにする（RFC 7518 §3.5）。

## ecProfile

ECDSA のアルゴリズムの鍵の種類と Web Crypto のパラメータを、曲線の座標のバイト長とともに返す。

署名（`r || s`）は、座標の 2 倍の長さになる。

@spec RFC 7518 §3.4
@spec RFC 7518 §6.2.1.2

## isSupportedDpopSigningAlg

アルゴリズムが、この実装が DPoP proof に検証できる非対称鍵の署名かを返す。

@spec RFC 9449 §4.3

## validateDpopProofJwk

DPoP proof の `jwk` ヘッダーが `alg` で使える公開鍵であることを確かめ、公開鍵として返す。

次のどれかに当たると拒否する。
- JSON のオブジェクトでない
- 秘密鍵か対称鍵のメンバー（`d`、`p`、`q`、`dp`、`dq`、`qi`、`oth`、`k`）を含む（RFC 9449 §4.2 / §4.3 の 7.）
- `kty`（と EC・OKP の `crv`）が `alg` に合わない
- 公開鍵のメンバー（RSA は `n` と `e`、EC は `x` と `y`、OKP は `x`）が正規の base64url の文字列でない（RFC 4648 §3.5）
- EC の `x` と `y` が曲線の座標の長さ（P-256 は 32 バイト、P-384 は 48 バイト、P-521 は 66 バイト）でない（RFC 7518 §6.2.1.2 / §6.2.1.3）
- Ed25519 の `x` が 32 バイトでない（RFC 8037 §2 / RFC 8032 §5.1.5）
- RSA の `n` か `e` が 0 のバイトで始まる（最小のバイト数で表す、RFC 7518 §2 の Base64urlUInt）
- RSA の鍵が 2048 ビットより短い（RFC 7518 §3.3 / §3.5）

公開鍵のメンバーに一つの符号しか認めないので、同じ公開鍵の JWK Thumbprint は一つに決まる。

@spec RFC 9449 §4.2
@spec RFC 9449 §4.3
@throws {DpopError} `invalid_dpop_proof`: `jwk` が `alg` で使える公開鍵でないとき

## hasPublicKeyLength

公開鍵のメンバーのバイト列が、鍵の種類に合う長さかを返す。

EC と OKP は、曲線の座標の長さちょうどでなければならない。
RSA の `n` と `e` は、最小のバイト数で表した整数なので、0 のバイトで始まってはならない。

@spec RFC 7518 §2
@spec RFC 7518 §6.2.1.2
@spec RFC 7518 §6.3.1
@spec RFC 8037 §2
@spec RFC 8032 §5.1.5

## rsaModulusBits

RSA の公開鍵の `n`（base64url）から、法のビット長を返す。

`n` は {@link hasPublicKeyLength} が確かめた、0 のバイトで始まらない値を渡す。

@spec RFC 7518 §6.3.1.1

## computeJwkThumbprint

公開鍵の JWK Thumbprint（SHA-256、base64url）を返す。

鍵の種類ごとの必須のメンバーだけを辞書順に並べ、空白を入れない JSON にしてハッシュにする（RFC 7638 §3.2 / §3.3）。
RSA は `e`、`kty`、`n`、EC は `crv`、`kty`、`x`、`y`、OKP は `crv`、`kty`、`x` を使う（RFC 8037 §2）。
トークンを鍵に束縛する `cnf` の `jkt` は、この値である（RFC 9449 §6.1）。

@spec RFC 7638 §3
@spec RFC 9449 §6.1

## verifyJwsSignature

DPoP proof の署名を、`jwk` ヘッダーの公開鍵で検証した結果を返す。

公開鍵は `alg` のとおりにインポートし、検証にだけ使う。
ECDSA の署名は JWS の形（`r || s`、RFC 7518 §3.4）のまま Web Crypto に渡すので、長さが曲線に合わない署名は検証せずに `false` を返す。
鍵をインポートできないときも `false` を返す。

@spec RFC 7515 §5.2
@spec RFC 7518 §3.3 / §3.4 / §3.5
@spec RFC 8037 §3.1

## invalidJwk

`jwk` ヘッダーの不備を表す `invalid_dpop_proof` のエラーを返す。

@spec RFC 9449 §5
