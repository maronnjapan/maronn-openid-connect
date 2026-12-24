## validateIssuer

`iss` を発行者の URL として検証する。

次のどれかに当てはまれば `Error` を投げる。
- URL として解析できない
- スキームが `https` でない（開発用に、ループバックのホストの `localhost`、`127.` で始まる IPv4 アドレス、`[::1]` は除く）
- クエリを含む
- フラグメントを含む

@throws {Error} 上のどれかに当てはまるとき

[^1]: URL として解析できなければ、`new URL()` の `TypeError` をこのライブラリの `Error` に置き換えて投げる（RFC 7519 §2 の StringOrURI）。URL でない発行者に対して、呼び出し側が常に同じ形の失敗を受け取れるようにする。
[^2]: スキームが `https` でなければ例外を投げる（開発で使うループバックのホストは除く）。
[^3]: クエリを含んでいれば例外を投げる。
[^4]: フラグメントを含んでいれば例外を投げる。

## validatePayload

発行する ID トークンのペイロードを検証する。

次のどれかに当てはまれば `Error` を投げる。
- `iss` がないか、発行者の URL の条件を満たさない（{@link validateIdTokenIssuer}）
- `sub` がないか、255 文字を超える
- `aud` がない、空の配列である、または配列に空文字列や文字列でない値を含む
- `exp` がない、数値でない、または現在時刻から許すずれを引いた時刻より前である（{@link validateIdTokenExpiration}）
- `iat` がないか、数値でない
- `aud` が複数の値を持つのに、`azp` がないか `aud` のどれとも一致しない（{@link validateIdTokenAuthorizedParty}）

`exp` と `iat` を数値に限る検証は、受け取った ID トークンを検証する {@link validateIdTokenHint} と同じ厳しさにしてある。

@throws {Error} 上のどれかに当てはまるとき

[^5]: 必須のクレームを順に検証する。最初に、`iss` があり、発行者の URL の条件を満たすことを確かめる。
[^6]: `sub` が 255 文字を超えていれば例外を投げる（OIDC Core 1.0 §2 は 255 文字以下の ASCII と定める）。
[^7]: `aud` が空の配列なら例外を投げる。
[^8]: `aud` の配列に空文字列や文字列でない値があれば例外を投げる（RFC 7519 §4.1.3）。`aud` は StringOrURI かその配列なので、構造の正しくないオーディエンスを持つ ID トークンを発行しないようにする。
[^9]: `iat` が数値でなければ例外を投げる（RFC 7519 §4.1.6 では `iat` は NumericDate）。`validateIdTokenHint()` と同じ厳しさにする。

## validateIdTokenIssuer

`iss` が発行者の URL の条件を満たすか検証する。

発行者は、クエリとフラグメントを含まない `https` の URL でなければならない（OIDC Core 1.0 §2）。
ループバックのホスト（`localhost`、`127.` で始まる IPv4 アドレス、`[::1]`）に限り、`https` 以外のスキームも受け付ける。

@spec OIDC Core 1.0 §2
@throws {Error} `iss` がないとき、URL として解析できないとき、スキームが条件に合わないとき、またはクエリかフラグメントを含むとき

## validateIdTokenExpiration

ID トークンの `exp` が過ぎていないかを検証する。

`exp` が `now` から `leeway` を引いた時刻より前なら、期限切れとして拒否する。
`now` と `leeway` の単位は秒である。
`exp` を数値に限るのは、RFC 7519 §4.1.4 が `exp` を NumericDate と定めるためである。

@spec RFC 7519 §4.1.4
@throws {Error} `exp` がないとき、数値でないとき、または期限切れのとき

[^10]: `exp` が数値でなければ例外を投げる（RFC 7519 §4.1.4 では `exp` は NumericDate）。発行するペイロードの `exp` も、`validateIdTokenHint()` の `typeof === 'number'` の確認と同じく数値に限る。

## validateIdTokenAuthorizedParty

`aud` が複数なら、`azp` がその一つかを検証する。

`aud` が複数の値を持つときは、`azp` があり、`aud` の値のどれかと一致しなければならない（OIDC Core 1.0 §2、§3.1.3.7）。
`aud` が文字列か要素が 1 つの配列なら、何も確かめない。

@spec OIDC Core 1.0 §2
@spec OIDC Core 1.0 §3.1.3.7
@throws {Error} `aud` が複数の値を持つのに、`azp` がないとき、または `azp` が `aud` のどれとも一致しないとき

[^11]: 発行する側（`token-response.ts` の `buildIdTokenAudience()`）は、既定ではオーディエンスを 1 つにし、`aud` をクライアント ID にして `azp` を付けない。追加のオーディエンスを設定したときは、`aud` を `[クライアント ID, ...]` の配列にし、`azp` をクライアント ID にする。この検証は、自分で発行するトークンにも、外部から受け取る複数のオーディエンスを持ちうる ID トークン（`id_token_hint` や連携先のトークン）にも、同じ規則を当てはめる。
[^12]: `azp` が `aud` の値のどれとも一致しなければ例外を投げる。

## generateIdToken

ペイロードを検証して署名し、ID トークンの JWT を返す。

ペイロードは {@link validatePayload} で検証し、不備があれば署名せずに例外を投げる。
JOSE ヘッダーには、秘密鍵のアルゴリズムから求めた `alg` と `typ: "JWT"` を入れ、`keyId` を指定したときは `kid` も入れる。

使える署名アルゴリズムと、対応する暗号方式は次のとおりである。
- RS256、RS384、RS512: RSASSA-PKCS1-v1_5 と SHA-256、SHA-384、SHA-512
- ES256、ES384、ES512: ECDSA と P-256、P-384、P-521（ハッシュ関数は SHA-256、SHA-384、SHA-512）

RS256 は、OpenID Connect Core 1.0 で既定とされるアルゴリズムである（SHOULD）。
ES256、ES384、ES512 は楕円曲線暗号による高速で安全な署名方式なので、こちらを推奨する。

@throws {Error} ペイロードが検証を通らないとき、または秘密鍵のアルゴリズムが RSASSA-PKCS1-v1_5 でも ECDSA でもないとき

[^13]: ペイロードを検証し、不備があれば例外を投げる。
[^14]: 秘密鍵のアルゴリズムから `alg` を求め、JOSE ヘッダーを作る。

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

[^15]: 外部から鍵を取得するためのヘッダー（`jku`、`x5u`、`jwk`、`x5c`）があれば拒否する（RFC 8725 §3.1、OIDC Core 1.0 §16.18）。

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

[^16]: 鍵の `alg` がヘッダーの `alg` と違えば、検証せずにこの鍵を飛ばす（RFC 7515 §4.1.1）。1 つの鍵には 1 つのアルゴリズムだけを使う。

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
