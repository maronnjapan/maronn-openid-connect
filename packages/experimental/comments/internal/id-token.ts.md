## assertNoExternalKeyHeaders

外部の鍵を指すヘッダーを含む JWS を拒否する。

受け取った JWS の JOSE ヘッダーに `jku`、`x5u`、`jwk`、`x5c` のどれかがあれば、`IdTokenHintError` を投げる。
これらは鍵を外部から取得するための情報で、この OP は事前に登録された JWK Set だけから鍵を選ぶ。
`logout_token` やリクエストオブジェクトなど、今後追加する JWS の受信処理でも使えるように、小さな関数として切り出している。

@throws {IdTokenHintError} `login_required`: ヘッダーに `jku`、`x5u`、`jwk`、`x5c` のどれかがあるとき

## validateIdTokenHint

`id_token_hint` を検証し、ペイロードを返す。

`id_token_hint` を受け取った OP は、署名、`iss`、`aud`、`exp` を検証してから `sub` を信頼してよい（OIDC Core 1.0 §3.1.2.1）。
この関数は、JWS を分解し、JWK Set から鍵を選んで署名を検証してから、クレームを検証する。
検証に失敗すると `IdTokenHintError` を投げるので、呼び出し側はそのまま `login_required` のエラーとして返せる。

鍵は次のように選ぶ。
- JOSE ヘッダーに `kid` があれば、同じ `kid` の鍵だけを候補にする
- `kid` がなければ、`alg` がヘッダーと一致する鍵をすべて候補にする
- 候補を順に試し、どれか一つで署名を検証できれば通す（`alg` がヘッダーと違う鍵は使わない）

クレームは次のことを確かめる。
- `iss` が `expectedIss` と一致する
- `aud` が `expectedAud` を含む
- `exp` に許すずれを足した時刻が、現在時刻より前でない
- `iat` が、現在時刻に許すずれを足した時刻より後でない
- `sub` が空でない文字列である

@spec OIDC Core 1.0 §3.1.2.1
@throws {IdTokenHintError} `login_required`: どれかの検証に失敗したとき

## decodeIdTokenHint

`id_token_hint` を分解し、ヘッダーとペイロードを返す。

JWS のコンパクト形式を `.` で 3 つに分け、ヘッダーとペイロードを base64url として厳密に復号してから JSON として解析する（{@link base64UrlToArrayBufferStrict}）。
署名入力（ヘッダーとペイロードを `.` でつないだ文字列）と署名も一緒に返す。
署名、発行者、有効期限は検証しないので、返す値のどのクレームもまだ信頼できない。

@throws {IdTokenHintError} `login_required`: 値が空のとき、`.` で 3 つに分かれないとき、またはヘッダーかペイロードを base64url の JSON として読めないとき

## validateIdTokenHintHeader

ヘッダーを検証し、`alg` と `kid` を返す。

`id_token_hint` のヘッダーが署名を示し（`alg` が空でない文字列で、`none` でない）、外部の鍵を参照しないことを確かめる（RFC 8725 §3.1）。
`kid` が文字列でなければ、`kid` には `undefined` を返す。

@spec RFC 8725 §3.1
@throws {IdTokenHintError} `login_required`: `alg` がないか `none` のとき、またはヘッダーに `jku`、`x5u`、`jwk`、`x5c` のどれかがあるとき

[^1]: 外部から鍵を取得するためのヘッダー（`jku`、`x5u`、`jwk`、`x5c`）があれば拒否する（RFC 8725 §3.1、OIDC Core 1.0 §16.18）。

## selectIdTokenHintKeys

ヘッダーの `kid` か `alg` に合う鍵の一覧を返す。

`keyId` があれば `kid` が同じ鍵を、なければ `alg` が `algorithm` と同じ鍵を、登録済みの鍵から選ぶ。
`keyId` で選んだ鍵の `alg` がヘッダーと一致するかは、{@link verifyIdTokenHintSignature} が確かめる。

@throws {IdTokenHintError} `login_required`: 合う鍵が 1 つもないとき

## verifyIdTokenHintSignature

候補の鍵を順に試し、署名を検証する。

どれか一つの鍵で署名を検証できれば返り、どの鍵でも検証できなければ `IdTokenHintError` を投げる。
`alg` が `algorithm` と違う鍵（`alg` のない鍵を含む）と、読み込めない鍵は飛ばす（RFC 7515 §4.1.1）。

@spec RFC 7515 §4.1.1
@throws {IdTokenHintError} `login_required`: どの候補の鍵でも署名を検証できないとき

[^2]: 鍵の `alg` がヘッダーの `alg` と違えば、検証せずにこの鍵を飛ばす（RFC 7515 §4.1.1）。1 つの鍵には 1 つのアルゴリズムだけを使う。

## validateIdTokenHintIssuer

`iss` が期待する発行者と一致するかを検証する。

`id_token_hint` の署名を検証した後に呼ぶ。

@throws {IdTokenHintError} `login_required`: `iss` が `expectedIssuer` と一致しないとき

## validateIdTokenHintAudience

`aud` が期待するオーディエンスを含むかを検証する。

`id_token_hint` の `aud` は文字列か配列で、文字列なら一致すること、配列なら要素に含むことを確かめる（OIDC Core 1.0 §2）。

@spec OIDC Core 1.0 §2
@throws {IdTokenHintError} `login_required`: `aud` が `expectedAudience` を含まないとき

## validateIdTokenHintExpiration

`exp` が数値で、期限切れでないことを検証する。

`id_token_hint` の `exp` に `leeway` を足した時刻が `now` より前なら、期限切れとして拒否する。
時刻の単位は秒である。

@throws {IdTokenHintError} `login_required`: `exp` が数値でないとき、または期限切れのとき

## validateIdTokenHintIssuedAt

`iat` が数値で、未来の時刻でないことを検証する。

`id_token_hint` の `iat` が `now` に `leeway` を足した時刻より後なら、未来に発行されたものとして拒否する（RFC 8725 §3.8）。
時刻の単位は秒である。

@spec RFC 8725 §3.8
@throws {IdTokenHintError} `login_required`: `iat` が数値でないとき、または未来の時刻のとき

## requireIdTokenHintSubject

`sub` が空でない文字列ならそのまま返す。

`id_token_hint` のほかのすべての検証を通した後に使う。

@throws {IdTokenHintError} `login_required`: `sub` が文字列でないか、空文字列のとき
