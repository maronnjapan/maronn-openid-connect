## buildAccessTokenAudience

アクセストークンの `aud` に入れる値の配列を返す。

`userInfoEndpoint` があれば先頭に入れ、その後ろに `requested`（`resource` パラメータで要求されたリソース、RFC 8707）を並べて、重複を取り除く（最初に現れた位置に残す）。
結果が空なら、`issuer` だけの配列を返す。
JWT のアクセストークンの `aud` は空であってはならないためである（RFC 9068 §3）。

`userInfoEndpoint` を常に入れるのは、どのアクセストークンも OP の UserInfo エンドポイントで使えるようにするためである。
各フレームワークのテンプレートと core の呼び出し側が同じ規則で `aud` を組み立てられるように、規則をこの関数にまとめている。

@spec RFC 9068 §3

## buildIdTokenAudience

ID トークンの `aud` と `azp` を決めて返す。

`clientId` を先頭に、`additional`（クライアント自身以外のオーディエンス）を後ろに並べて、重複を取り除く。
結果がクライアント自身だけなら、`aud` を `clientId` の文字列にし、`azp` は付けない。
結果が複数なら、`aud` をその配列にし、`azp` に `clientId` を入れる。

@spec OIDC Core 1.0 §2

## buildAccessTokenPayload

アクセストークンのペイロードを組み立てて返す。

返すペイロードは `iss`、`sub`、`aud`、`exp`、`iat`、`jti`、`scope`、`client_id` を持ち（RFC 9068 §2.2）、`acr` を渡したときだけ `acr` も持つ（RFC 9068 §2.2.1）。
`scope` が空の配列のときは、`scope` を持たない（RFC 9068 §2.2.3）。
`aud` は `audience` から重複を取り除いた配列で、`audience` が空か省略されていれば `issuer` だけの配列にする（{@link buildAccessTokenAudience}）。
`iat` は `issuedAt`（省略したときは現在のエポック秒）、`exp` は `iat` に `expiresIn` を足した値で、`scope` はスコープを半角空白でつないだ文字列である。
`jti` を省略すると 128 ビットの乱数から作った値を入れるので、`jti` は発行のたびに異なる。

トークンの発行（JWT への署名や、不透明な文字列の生成）は {@link AccessTokenIssuer} が行う。
独自のクレームを加えたいときは、返したペイロードに加えてから `AccessTokenIssuer` に渡す。
呼び出し側が `jti` をトークンのメタデータとしてストアに保存しておくと、イントロスペクションが `jti` を返せる（RFC 7662 §2.2）。

@spec RFC 9068 §2.2
@spec RFC 9068 §2.2.1

## computeAtHash

アクセストークンの `at_hash` を計算して返す。

`at_hash` は、ID トークンの JOSE ヘッダーの `alg` が使うハッシュ関数でアクセストークンをハッシュし、左半分を base64url で符号化した値である（OIDC Core 1.0 §3.1.3.6）。
ハッシュ関数は `idTokenPrivateKey` のアルゴリズムから決める（RS256 と ES256 なら SHA-256、RS384 と ES384 なら SHA-384、RS512 と ES512 なら SHA-512）。
左半分はハッシュ値の前半のバイト（SHA-256 なら 16 バイト、SHA-384 なら 24 バイト、SHA-512 なら 32 バイト）なので、`alg` によらず同じ計算で求まる。
対応していないアルゴリズムの鍵には `Error` を投げる。

@spec OIDC Core 1.0 §3.1.3.6

## computeCHash

認可コードの `c_hash` を計算して返す。

`c_hash` は、ID トークンの JOSE ヘッダーの `alg` が使うハッシュ関数で認可コードの ASCII 表現をハッシュし、左半分を base64url で符号化した値で、対象が違うだけで `at_hash` と同じ求め方である（{@link computeAtHash}）。
ハイブリッドフローで認可エンドポイントが認可コードと一緒に ID トークンを返すとき（`code id_token` と `code id_token token`）、ID トークンは `c_hash` を含まなければならない（OIDC Core 1.0 §3.3.2.11）。

@spec OIDC Core 1.0 §3.3.2.11

## computeLeftHalfHash

値のハッシュの左半分を base64url で符号化して返す。

`idTokenPrivateKey` のアルゴリズム（`alg`）に対応するハッシュ関数で `value` のバイト列をハッシュし、ハッシュ値の前半のバイトを base64url で符号化する。
`at_hash` と `c_hash` に共通の求め方である（OIDC Core 1.0 §3.1.3.6、§3.3.2.11）。
対応していないアルゴリズムの鍵には `Error` を投げる。

@spec OIDC Core 1.0 §3.1.3.6
@spec OIDC Core 1.0 §3.3.2.11

## ResolveAcrAmrInput.acrResolver

acr / amr を解決する resolver

## resolveAcrAmr

トークンに入れる `acr` と `amr` を決めて返す。

次の順に決める:
- 呼び出し側が `acr` か `amr` を渡したときは、渡された値を返す（リフレッシュで最初の認証の値を引き継ぐとき、OIDC Core 1.0 §12.1）。
- `acrResolver` があれば、それが返した値を返す（新しく認証したとき）。
- どちらもなければ、どちらも `undefined` を返す（core は認証のポリシーを決めない）。

`acrResolver` には、サブジェクト、クライアント ID、要求された `acr` の値を渡す。
要求された値は認可リクエストの `acr_values` で、ないときは `claims` パラメータの `claims.id_token.acr.values` を使う（{@link selectRequestedAcrValues}）。
`claims.id_token.acr.values` は、`acr_values` での要求と同じ意味を持つためである（OIDC Core 1.0 §5.5.1.1）。
呼び出し側は、返した `acr` と `amr` を ID トークンに入れ、`acr` をアクセストークンにも入れる。

@spec OIDC Core 1.0 §12.1
@spec OIDC Core 1.0 §5.5.1.1

## selectPreferredAcr

要求された `acr` の値のうち、最も優先する値を返す。

`acr_values` は値を優先順に並べるので（OIDC Core 1.0 §3.1.2.1）、半角空白で分けた最初の値を返す。
`requestedAcrValues` が `undefined` のとき、または値が一つもないときは `undefined` を返す。

`AcrResolver` を使わない構成で、要求された `acr` をそのままトークンの `acr` にするときに使う。
この値は要求をそのまま信じたもので、OP が実際に行った認証を表すとは限らない。

@spec OIDC Core 1.0 §3.1.2.1

## selectRequestedAcrValues

`acrResolver` に渡す、要求された `acr` の値を返す。

`acr_values` パラメータの値（`requestedAcrValues`）があれば、それをそのまま返す。
なければ、`claims.id_token.acr.values` の文字列の値を半角空白でつないで返す（OIDC Core 1.0 §5.5.1.1）。
どちらもないとき（`values` に文字列が一つもないときを含む）は `undefined` を返す。

@spec OIDC Core 1.0 §5.5.1.1

## buildIdTokenPayload

ID トークンのペイロードを組み立てて返す。

`userClaims` があれば、まず `scope` に応じたユーザーのクレームを入れる（{@link filterClaimsByScope}、OIDC Core 1.0 §5.4）。
その後で `iss`、`sub`、`aud`、`exp`、`iat` を代入し、`azp`、`at_hash`、`c_hash`、`nonce`、`auth_time`、`acr`、`amr` は値があるときだけ代入する。
必須のクレームを後から代入するので、ユーザーのクレームの `sub` などで必須のクレームを偽ることはできない。
`aud` と `azp` は {@link buildIdTokenAudience} で決め、`iat` は `issuedAt`（省略したときは現在のエポック秒）、`exp` は `iat` に `expiresIn` を足した値にする。

署名は {@link generateIdToken} が行う。
独自のクレームを加えたいときは、返したペイロードに加えてから署名する。

@spec OIDC Core 1.0 §2
@spec OIDC Core 1.0 §3.1.3.6
@spec OIDC Core 1.0 §3.3.2.11
@spec OIDC Core 1.0 §5.4

[^1]: スコープに応じたユーザーのクレームを入れる（OIDC Core 1.0 §5.4、§12）。必須のクレーム（`iss`、`sub`、`aud`、`exp`、`iat`、`at_hash` など）は後の代入で上書きするので、ユーザーのクレームの `sub` などで値を偽ることはできない。
[^2]: `aud` と `azp` は `buildIdTokenAudience()` で決める（OIDC Core 1.0 §2、§3.1.3.7 の 4 と 5）。`idTokenAudiences` がなければ、`aud` を `clientId` の文字列にし、`azp` は付けない。追加のオーディエンスがあれば、`aud` を配列にして `azp` に `clientId` を入れるので、複数のオーディエンスを持つ ID トークンに必要な `azp`（OIDC Core 1.0 §2）が抜けることはない。

## applyRequestedIdTokenClaims

個別に要求されたクレームをペイロードに加えて返す。

`claims` パラメータの `id_token` メンバーで個別に要求されたクレームは、ID トークンの既定のクレームに加えて返すよう要求されたものである（OIDC Core 1.0 §5.5）。
このうち、エンドユーザーのクレーム（`userClaims`）に値があるものをペイロードに加える。
`value` か `values` が指定されたクレームは、実際の値が一致するときだけ加える。
値がないクレームと一致しないクレームは、エラーにせずに省く（OIDC Core 1.0 §5.5.1）。

ID トークン自身のクレーム（`iss`、`sub`、`aud`、`exp`、`iat`、`auth_time`、`nonce`、`acr`、`amr`、`azp`、`at_hash`、`c_hash`）は、エンドユーザーのクレームから取らない。
ペイロードがすでに持つクレームも置き換えない。
`acr` の要求は、`acr_values` と同じく {@link resolveAcrAmr} が扱う（OIDC Core 1.0 §5.5.1.1）。

読み出すのは、許可リスト（`allowedClaimNames`、既定値は {@link DEFAULT_REQUESTABLE_CLAIMS}）にある名前のクレームだけである。
`claims` のキーの名前は RP が自由に指定できるので、確かめずに読むと、リゾルバが返した余分なフィールド（データベースの行など）が、スコープによる制限を通らずに ID トークンで開示されてしまう。
許可リストにないクレームも、エラーにせずに省く（OIDC Core 1.0 §5.5.1 は、要求されたクレームを返せないときにエラーを返すことを禁じている）。

`userClaims` か `claims.id_token` がなければ、渡されたペイロードをそのまま返す。
それ以外のときは、ペイロードを複製してからクレームを加えるので、渡されたペイロードは変更しない。

@spec OIDC Core 1.0 §5.5
@spec OIDC Core 1.0 §5.5.1

[^3]: エンドユーザーのクレームのオブジェクト自身が持つプロパティだけを読み、継承したプロパティ（`constructor`、`toString` など）は読まない。
