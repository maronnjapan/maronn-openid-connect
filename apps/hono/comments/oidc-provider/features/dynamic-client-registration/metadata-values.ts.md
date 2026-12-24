## isJsonObject

値が JSON オブジェクトなら true を返す。

配列と `null` は JSON オブジェクトとみなさない。

## defineOwnProperty

`target` に `name` の値を自身のプロパティとして置く。

プロパティは、列挙でき、書き換えられ、定義し直せるデータプロパティにする。
`target[name] = value` と書くと、`name` が `__proto__` のときにプロトタイプを差し替えてしまうので、リクエストから来た名前でオブジェクトを組み立てるときはこの関数を使う。

## invalidMetadata

`invalid_client_metadata` の登録エラーを作って返す。

`description` を `error_description` にした `ClientRegistrationError` を作り、投げずに返す。

## validateDisplayString

表示用の文字列を検証し、そのまま返す。

人が読む文字列のメタデータ（`client_name`、`software_id`、`software_version`、`contacts` の各要素）に使う。
文字列でないとき、長さが `maxLength` を超えるとき、制御文字や見えない文字（表示の向きを変える文字、ゼロ幅の文字）を含むときは、`invalid_client_metadata` を投げる。
確かめるのはこの 3 つだけである。

@throws {ClientRegistrationError} `invalid_client_metadata`: 上のどれかに当たるとき。

## validateHttpUrl

HTTP か HTTPS の絶対 URL を検証し、そのまま返す。

利用者に示す URL のメタデータ（`client_uri`、`logo_uri`、`tos_uri`、`policy_uri`）に使う（RFC 7591 §2）。
文字列でないとき、空文字列のとき、2048 文字を超えるとき、制御文字や見えない文字を含むとき、URL として解析できないとき、スキームが `http` と `https` 以外のときは、`invalid_client_metadata` を投げる。

OP はこれらの URL を取得しに行かず、保持してレスポンスで返すだけなので、検証は絶対 URL であることとスキームに限る。
`javascript:` などのスキームは、将来この値を画面に表示するときに備えて、登録の段階で拒否する。

@spec RFC 7591 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 上のどれかに当たるとき。

## validateRequestUris

`request_uris`（クライアントが `request_uri` に使う URL の一覧）を検証し、同じ値の新しい配列を返す。

各要素は空白と制御文字を含まない絶対 URL で、スキームは `https` でなければならない（`allowInsecure` のときは `http` も通す）。
URL はフラグメントを含んでよい（OIDC Dynamic Client Registration 1.0 §2。フラグメントは中身のハッシュなどを表し、取得のときに除く）。
配列でないとき、空のとき、32 個を超えるとき、要素のどれかが 2048 文字を超えるか上の条件に合わないときは、`invalid_client_metadata` を投げる。
登録の時点では取得しない。

@spec OIDC Dynamic Client Registration 1.0 §2
@spec OIDC Core 1.0 §6.2
@throws {ClientRegistrationError} `invalid_client_metadata`: 上のどれかに当たるとき。

## validateContacts

`contacts` を検証し、文字列の配列を返す。

`contacts` は、クライアントの責任者への連絡先（通常はメールアドレス）の配列である（RFC 7591 §2）。
配列でないとき、空のとき、32 個を超えるときは、`invalid_client_metadata` を投げる。
各要素は {@link validateDisplayString} で、256 文字以下の文字列であることなどを確かめる。

メールアドレスの構文は確かめない。
RFC 7591 は形式を定めておらず、OP はこの連絡先にメールを送らないからである。

@spec RFC 7591 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 上のどれかに当たるとき、または要素のどれかが {@link validateDisplayString} の検証に失敗したとき。

## validateScope

`scope` を検証し、重複を除いた値の配列を返す。

`scope` は、クライアントが要求してよいスコープを空白で区切った文字列である（RFC 7591 §2）。
文字列でないとき、構文（RFC 6749 §3.3）に合わないとき、`supportedScopes` を渡していてそこにない値を含むときは、`invalid_client_metadata` を投げる。
構文では、値の区切りは半角空白 1 つだけで、値に二重引用符、バックスラッシュ、制御文字は使えない。

@spec RFC 7591 §2
@spec RFC 6749 §3.3
@throws {ClientRegistrationError} `invalid_client_metadata`: 上のどれかに当たるとき。

## validateApplicationType

`application_type` を検証し、そのまま返す。

値が `web` か `native` でなければ、`invalid_client_metadata` を投げる（OIDC Dynamic Client Registration 1.0 §2）。

@spec OIDC Dynamic Client Registration 1.0 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: `web` と `native` 以外の値のとき。

## validateRedirectUrisForApplicationType

リダイレクト URI がアプリの種別に合うか確かめる。

OIDC Dynamic Client Registration 1.0 §2 が `application_type` ごとに `redirect_uris` に課す次の制約を確かめ、合わない URI があれば `invalid_client_metadata` を投げる。
- `native`: カスタム URI スキームか、`http` スキームのループバックの URL（`localhost`、`127.0.0.1`、`[::1]`）だけを登録できる。
- `web` でグラントタイプ `implicit` を使う: `https` スキームだけを登録でき、ホスト名に `localhost` を使えない。

`application_type` を省略した登録には、core の規則（`validateRegisteredRedirectUris()`）だけを適用する。

@spec OIDC Dynamic Client Registration 1.0 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: `redirect_uris` のどれかが制約に合わないとき。

## validateDefaultMaxAge

`default_max_age` を検証し、そのまま返す。

値が秒数を表す 0 以上の整数でなければ、`invalid_client_metadata` を投げる（OIDC Dynamic Client Registration 1.0 §2）。
core の `validateDefaultMaxAge()` と同じ規則を、登録の段階で適用する。

@spec OIDC Dynamic Client Registration 1.0 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 0 以上の整数でないとき。

## validateSigningAlg

署名アルゴリズムのメタデータを検証し、そのまま返す。

`id_token_signed_response_alg` と `userinfo_signed_response_alg` に使う。
値が `supported`（OP が署名できるアルゴリズムの一覧で、通常は登録した鍵から求める）にある文字列のときだけ受け付け、それ以外は `invalid_client_metadata` を投げる。
`none` は受け付けない（OIDC Dynamic Client Registration 1.0 §2）。

@spec OIDC Dynamic Client Registration 1.0 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 値が文字列でないとき、`none` のとき、または `supported` にないとき。

## validateJwksUri

`jwks_uri`（クライアントの公開鍵の JWK Set を返す URL）を検証し、そのまま返す。

宛先の検査（`https` であること、フラグメントと userinfo がないこと、ループバック・私設・リンクローカルの IP リテラルと `localhost` でないこと）は core の `validateClientJwksUri()` に任せ、通らなければ固定の文言の `invalid_client_metadata` を投げる。
文言には URI を埋め込まない。
`allowInsecure` が `true` のときは、`http` とそれらのアドレスも受け付ける（開発用）。

登録の時点では取得しない。中身は、生成コードが鍵を使うときに初めて取得する。
オープン登録の受け口を、そのまま外部への取得の引き金にしないためである。

@spec RFC 7591 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 文字列でないとき、見えない文字を含むとき、または宛先の検査を通らないとき。

## validateRequestObjectSigningAlg

`request_object_signing_alg`（このクライアントがリクエストオブジェクトの署名に使う alg）を検証し、そのまま返す。

値が `supported`（OP が受け付ける alg の一覧。ディスカバリーの `request_object_signing_alg_values_supported` と同じもの）にある文字列のときだけ受け付け、それ以外は `invalid_client_metadata` を投げる。
{@link validateSigningAlg} と違い、一覧にあれば `none` も受け付ける（OIDC Dynamic Client Registration 1.0 §2 は `none` を使ってよいとしている）。

@spec OIDC Dynamic Client Registration 1.0 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 値が文字列でないとき、または `supported` にないとき。

## validateJwks

`jwks` を検証し、正規化した JWK Set を返す。

`jwks` は、クライアントの公開鍵の JWK Set である（RFC 7591 §2）。
OP は署名の検証にだけ使うので、core が読める RSA と EC の署名用の公開鍵に限り、秘密鍵のパラメータを持つ鍵は拒否する。
JSON オブジェクトでないとき、`keys` が配列でないとき、鍵が 0 個か 17 個以上のときは、`invalid_client_metadata` を投げる。
鍵ごとの検証は `validateJwk()` で行う。

返す鍵は、理解するメンバーだけを選び取った新しいオブジェクトで、`alg` と `use` がない鍵には既定値（`alg` は RSA なら `RS256`、EC なら曲線に対応する `ES256` などで、`use` は `sig`）を補う。
補った値は、登録したメタデータとしてレスポンスに現れる（RFC 7591 §3.1 が認める置き換え）。

@spec RFC 7591 §2
@spec RFC 7591 §3.1
@throws {ClientRegistrationError} `invalid_client_metadata`: 上のどれかに当たるとき、または鍵のどれかが `validateJwk()` の検証に失敗したとき。

## validateJwk

JWK Set の鍵 1 つを検証し、正規化した JWK を返す。

鍵が RSA か EC の署名用の公開鍵であることを確かめ、理解するメンバーだけを選び取った新しい JWK を返す。
返す鍵の `use` は常に `sig` で、`alg` がなければ RSA には `RS256` を、EC には曲線に対応する `ES256`、`ES384`、`ES512` を補う。
`x5c`（証明書のチェーン、RFC 7517 §4.7）は、空でない base64 の文字列だけの、空でない配列のときに残す（core の `readJwkCertificateChain()`）。
自己署名の証明書で認証するクライアント（`self_signed_tls_client_auth`、RFC 8705 §2.2.2）は、`jwks` の JWK の `x5c` で証明書を登録する。
その形でない `x5c` と、それ以外のメンバー（`x5t` など）は捨てる。捨てたメンバーは、登録したメタデータとしてレスポンスに現れない。
最初の証明書の鍵が JWK のほかのメンバーの鍵と同じかどうかは確かめない。

次のどれかに当たる値には、`invalid_client_metadata` を投げる。
- JSON オブジェクトでない、または `kty` が `RSA` と `EC` 以外である。
- 秘密鍵のパラメータ（`d`、`p`、`q`、`dp`、`dq`、`qi`、`oth`、`k`）を持つ。
- `use` が `sig` 以外である。
- `kid` が 128 文字以下の文字列でないか、制御文字や見えない文字を含む。
- `alg` が文字列でないか、鍵の種類や曲線に合わない（RSA に使えるのは `RS256`、`RS384`、`RS512`）。
- RSA の `n` と `e`、または EC の `crv`、`x`、`y` が文字列でない。
- 曲線が `P-256`、`P-384`、`P-521` 以外である。

@spec RFC 7591 §2
@spec RFC 7518 §6.2 / §6.3
@spec RFC 7517 §4.7
@throws {ClientRegistrationError} `invalid_client_metadata`: 上のどれかに当たるとき。
