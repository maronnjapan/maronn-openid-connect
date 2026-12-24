## parseClientRegistrationBody

登録リクエストのボディを解析し、メタデータを返す。

ボディ（解析前の文字列）の UTF-8 のバイト長が `maxBodyBytes`（既定は 16384）を超えるとき、JSON として解析できないとき、JSON オブジェクトでないときは、`invalid_client_metadata` を投げる。

`software_statement` メンバーは、平文のメタデータから切り離して `softwareStatement` で返す。
RFC 7591 §3.1.1 は値を JWT の文字列と定めているので、文字列でなければ `invalid_software_statement` を投げる。
文字列の中身は見ず、検証は OP の設定に渡した関数に任せる。

返す `metadata` は解析結果そのものではなく、`software_statement` 以外の自身のプロパティを選び取った新しいオブジェクトである。

@spec RFC 7591 §3.1
@spec RFC 7591 §3.1.1
@throws {ClientRegistrationError} `invalid_client_metadata`: ボディが大きすぎるとき、JSON として解析できないとき、または JSON オブジェクトでないとき。
@throws {ClientRegistrationError} `invalid_software_statement`: `software_statement` が文字列でないとき。

## validateClientMetadata

登録メタデータを検証し、既定値を適用して返す。

検証は、`redirect_uris`、`token_endpoint_auth_method`、`grant_types`、`response_types`、`grant_types` と `response_types` の対応、`application_type` ごとの `redirect_uris` の制約、`id_token_signed_response_alg` の順に行う。
続いて、値があるときだけ任意のメタデータ（`client_name`、URL のメタデータ、`contacts`、`scope`、`software_id`、`software_version`、`jwks`、`jwks_uri`、`default_max_age`、`userinfo_signed_response_alg`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`request_uris`、`software_statement`）を検証し、最後にカスタムメタデータを検証する。
`token_endpoint_auth_method` が `private_key_jwt` の登録は、`jwks` か `jwks_uri` を求める（OIDC Core 1.0 §9）。
`token_endpoint_auth_signing_alg` は OP が受け付ける alg（既定は core の `SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS`）に照らして登録し、`request_uris` は `options.acceptRequestUris` の OP でだけ登録し、ほかの OP では理解しないメタデータとして無視する（RFC 7591 §2）。

`jwks_uri` は宛先を検査して登録するが、登録の時点では取得しない。
`options.acceptJwksUri` が `false` の OP（`jwks_uri` を取得しない OP）では、理解しないメタデータとして無視する。
`request_object_signing_alg` は、`options.requestObjectSigningAlgValuesSupported` を渡した OP（リクエストオブジェクトを扱う OP）でだけ検証して登録し、渡さない OP では無視する。
`jwks` も登録するときは、その alg で使える鍵が `jwks` にあることも確かめる。

既定値は、RFC 7591 §2 のもの（`token_endpoint_auth_method`、`grant_types`、`response_types`）と、OIDC Dynamic Client Registration 1.0 §2 のもの（`application_type`、`id_token_signed_response_alg`）である。
認可サーバーが適用した既定値はレスポンスに含めなければならない（OIDC Dynamic Client Registration 1.0 §3.2 の MUST）ので、どれも登録メタデータ（`metadata`）に書き込む。

理解しないフィールドは黙って捨てる（RFC 7591 §2 の MUST）。
実装は理解するフィールドだけを新しいオブジェクトに選び取る方式で、解析結果をスプレッド構文や `Object.assign` でコピーしない。
`__proto__` のようにプロトタイプに関わるキーは読まれないので、登録の内容に影響しない。

`metadata` に `software_statement` があれば、検証済みの JWT（`applySoftwareStatement()` が置いた値）として扱い、そのままレスポンスで返す。
カスタムメタデータの検証関数が `undefined` 以外を返した項目だけを登録する。

@spec RFC 7591 §2
@spec OIDC Dynamic Client Registration 1.0 §2
@spec OIDC Dynamic Client Registration 1.0 §3.2
@throws {ClientRegistrationError} `invalid_redirect_uri`: `redirect_uris` がないか、規則に反する URI を含むとき。
@spec OIDC Core 1.0 §9
@throws {ClientRegistrationError} `invalid_client_metadata`: ほかのメタデータの値が正しくないとき、`grant_types` と `response_types` が対応しないとき、`jwks` と `jwks_uri` を両方含むとき、`jwks` に `request_object_signing_alg` か `token_endpoint_auth_signing_alg` で使える鍵がないとき、または `private_key_jwt` の登録が `jwks` も `jwks_uri` も持たないとき。
@throws {ClientRegistrationError} `invalid_software_statement`: `software_statement` が文字列でないとき。
@throws {TypeError} `customMetadata` に標準のメタデータと同じ名前があるとき（設定の誤り）。

[^1]: `application_type` を省略したときも、既定値の `web` として検証する（OIDC Dynamic Client Registration 1.0 §2）。認可サーバーは、登録するすべての `redirect_uris` がその種別の制約（`web` でグラントタイプ `implicit` を使うなら `https` で `localhost` 以外、`native` ならカスタムスキームかループバックの `http`）に従うことを確かめなければならない（MUST）からである。
[^2]: `id_token_signed_response_alg` を省略したときは `RS256` として扱い（OIDC Dynamic Client Registration 1.0 §2）、既定値も OP が署名できるアルゴリズムの一覧と照らし合わせる。
[^3]: 画面に表示する URL（OIDC Dynamic Client Registration 1.0 §2 の SHOULD）は、`ValidatedClientRegistration` の名前でも持つ。
[^4]: `jwks` と `jwks_uri` を両方含む登録は、`acceptJwksUri` の値によらず拒否する（RFC 7591 §2 は同時に使うことを禁じている）。
[^5]: `acceptJwksUri` が `false` の OP では、`jwks_uri` を理解しないメタデータとして無視する。登録の時点では取得せず、宛先を検査するだけにする。
[^6]: `requestObjectSigningAlgValuesSupported` を渡さない OP（リクエストオブジェクトを扱わない OP）では、`request_object_signing_alg` を理解しないメタデータとして無視する。
[^7]: 登録した鍵で検証できない登録に、リクエストオブジェクトを送る前に気づかせる。`jwks_uri` の鍵は登録の時点では取得しないので、照らし合わせない。
[^8]: `private_key_jwt` のクライアントは、アサーションを検証する公開鍵（`jwks` か `jwks_uri`）を登録しなければならない（OIDC Core 1.0 §9）。鍵の無い登録は、どのリクエストでも認証できないクライアントになるので、登録の時点で拒否する。
[^9]: `none` は署名の無いアサーションなので、一覧にあっても受け付けない（OIDC Dynamic Client Registration 1.0 §2）。
[^10]: 登録した鍵で検証できない登録に、アサーションを送る前に気づかせる。`jwks_uri` の鍵は登録の時点では取得しないので、照らし合わせない。
[^11]: `acceptRequestUris` の OP（`request_uri` を扱う OP）でだけ、`request_uris` を登録する。
[^12]: 登録に使った `software_statement` は、そのままレスポンスで返す（RFC 7591 §3.2.1）。

## validateClientRegistrationRequest

登録リクエストのボディを検証し、既定値を適用して返す。

{@link parseClientRegistrationBody} と {@link validateClientMetadata} を続けて呼ぶだけの関数である。
`software_statement` は、文字列でなければ `parseClientRegistrationBody` が `invalid_software_statement` を投げるが、文字列なら中身を検証せずに無視する（RFC 7591 §3.1.1 は、対応しない認可サーバーが無視することを認めている）。
ソフトウェアステートメントを受け付ける OP は、この関数を使わずに、2 つの関数のあいだで設定の検証関数と `applySoftwareStatement()`（`software-statement.ts`）を呼ぶ。

@spec RFC 7591 §3.1.1
@throws {ClientRegistrationError} `invalid_redirect_uri`、`invalid_client_metadata`、`invalid_software_statement`: 中で呼ぶ 2 つの関数のどちらかが投げたとき。
@throws {TypeError} `customMetadata` に標準のメタデータと同じ名前があるとき。

## validateRedirectUris

`redirect_uris` を検証し、同じ値の新しい配列を返す。

`redirect_uris` は必須（REQUIRED）である（OIDC Dynamic Client Registration 1.0 §2）。
空でない文字列の配列でなければ、`invalid_redirect_uri` を投げる。

URI の規則そのもの（スキームがあること、フラグメントがないこと、危険なスキームでないこと、ループバック以外の `http` でないこと）は core の `validateRegisteredRedirectUris()` に任せ、静的なクライアントと同じ登録の基準を適用する。
ネイティブアプリ向けのカスタムスキームは通る。
core の例外は違反した URI をメッセージに含む `server_error` なので、コードを `invalid_redirect_uri`（RFC 7591 §3.2.2）に、文言を URI を含まない固定の ASCII の文に差し替えて投げ直す。

@spec OIDC Dynamic Client Registration 1.0 §2
@spec RFC 7591 §3.2.2
@throws {ClientRegistrationError} `invalid_redirect_uri`: 空でない文字列の配列でないとき、または core の規則に反する URI を含むとき。

## validateTokenEndpointAuthMethod

`token_endpoint_auth_method` を検証して返す。

省略できる（OPTIONAL）メタデータで、省略したときは既定値の `client_secret_basic` を返す（RFC 7591 §2）。
文字列でないか、`supported` にない値なら、`invalid_client_metadata` を投げる。

@spec RFC 7591 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 登録できない認証方式のとき。

## validateGrantTypes

`grant_types` を検証し、重複を除いた配列を返す。

省略できる（OPTIONAL）メタデータで、省略したときは既定値の `["authorization_code"]` を返す（RFC 7591 §2）。
配列でないか、`supported` にない値を含むときは、`invalid_client_metadata` を投げる。
重複は 1 つにまとめ、最初に現れた順を保つ。

@spec RFC 7591 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 配列でないとき、または登録できないグラントタイプを含むとき。

## validateResponseTypes

`response_types` を検証し、正規化した配列を返す。

省略できる（OPTIONAL）メタデータで、省略したときは既定値の `["code"]` を返す（RFC 7591 §2）。
値は空白で区切った語の並びで、語の順序は意味を持たない（OAuth 2.0 Multiple Response Type Encoding Practices §1.2）。
そのため、core の `normalizeResponseType()` で語を並べ直してから `supported` と照らし合わせ、重複を 1 つにまとめる。
空でない配列でないとき、または `supported` にない値を含むときは、`invalid_client_metadata` を投げる。

@spec RFC 7591 §2
@spec OAuth 2.0 Multiple Response Type Encoding Practices §1.2
@throws {ClientRegistrationError} `invalid_client_metadata`: 空でない配列でないとき、または登録できないレスポンスタイプを含むとき。

## validateGrantAndResponseTypeConsistency

`grant_types` と `response_types` の対応を確かめる。

`code` を含むレスポンスタイプはグラントタイプ `authorization_code` を、`token` か `id_token` を含むレスポンスタイプはグラントタイプ `implicit` を必要とする。
逆に、これらのグラントタイプを登録したときは、対応するレスポンスタイプが必要である。
対応しない登録は、使えない組み合わせを登録させないために `invalid_client_metadata` で拒否する（RFC 7591 §2.1 の SHOULD）。

@spec RFC 7591 §2.1
@spec OIDC Dynamic Client Registration 1.0 §2
@throws {ClientRegistrationError} `invalid_client_metadata`: 対応しないとき。
