## createClientResolver

`client_id` でクライアントを取得するリゾルバを返す。

返すリゾルバの `findClient()` は、呼ばれるたびにクライアントのテーブルを読み、`RegisteredClient` に変換して返す。
`clients` に行がないクライアントと、`is_deleted` が真のクライアントには `null` を返す。
認可エンドポイントとトークンエンドポイントは、このリゾルバでクライアントを取得する。
公開鍵は返さない（{@link createClientKeyResolver} のリゾルバが返す）。

テーブルの値は、次のように `RegisteredClient` に移す。
- `clients.client_type` が `public` なら、`tokenEndpointAuthMethods` を `['none']` にする（クライアント認証をしない）。
- コンフィデンシャルクライアントなら、`client_auths` の行の方式（`client_secret_basic`、`client_secret_post`、`private_key_jwt`、`tls_client_auth`、`self_signed_tls_client_auth`）を `tokenEndpointAuthMethods` に、シークレットの方式の行の `client_secrets` のシークレットがあればそれを `clientSecretHash` にする。
- `client_auths` の行がないコンフィデンシャルクライアントは、既定の `client_secret_basic` のままシークレットを持たないので、認証できない。
- `client_redirect_uris` の行は `redirectUris` にする。
- `client_grant_types`、`client_scopes`、`client_response_types`、`client_request_uris` の行は、あればそれぞれ `grantTypes`、`scope`、`responseTypes`、`requestUris` にし、なければ設定せずに既定の扱いに任せる。
- `clients` の `jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` の列は、NULL でなければそれぞれ `jwksUri`、`requestObjectSigningAlg`、`tokenEndpointAuthSigningAlg`、`clientName`、`logoUri`、`policyUri`、`tosUri`、`clientUri` にする。
- `clients.payload` の JSON（列を持たないメタデータ。`defaultMaxAge` や、機能が `RegisteredClient` に足すメンバー）は、NULL でなければ、そのメンバーをそのまま `RegisteredClient` に移す。列から移す値は `payload` より後に移すので、同じ名前のメンバーは、列に値があれば列の値になる。

@throws {Error} 返したリゾルバの `findClient()` が、シークレットの方式の `client_auths` の行どうしでシークレットが違うクライアントを読んだとき
@throws {Error} 返したリゾルバの `findClient()` が、JSON のオブジェクトでない `clients.payload` を読んだとき（`parsePayload()`）

## isSecretClientAuthType

`client_auths` の行の方式が、`client_secret` で認証する方式なら true を返す。

`client_secret_basic` と `client_secret_post` に true を返す。
`private_key_jwt`（OIDC Core 1.0 §9）と、証明書で認証する `tls_client_auth` と `self_signed_tls_client_auth`（RFC 8705 §2）はシークレットを使わないので、false を返す。

@spec RFC 7591 §2

## createClientKeyResolver

クライアントの公開鍵を用途別に取得するリゾルバを返す。

返すリゾルバの `findClientKeys()` は、呼ばれるたびに `client_jwks` から指定された用途の行を読み、各行の JWK を並べた JWK Set を返す。
削除済み（`is_deleted`）のクライアントと、用途の行がないクライアントには、`keys` が空の JWK Set を返す。
OP は、署名付きのリクエストオブジェクトを `request_object` の用途の鍵で検証する。

OP は、ほかのリゾルバを渡されなければこのリゾルバを使う。

@throws {Error} 返したリゾルバの `findClientKeys()` が、JSON のオブジェクトでない `jwk` の行を読んだとき（`parseJwk()`）

## parseJwk

`client_jwks` の行の JWK を解析して返す。

行の `jwk` には、一つの公開鍵の JWK を JSON のオブジェクトで保存する。

@throws {Error} `jwk` が JSON として正しくないか、JSON のオブジェクトでない（配列や `null` など）とき

## parsePayload

`clients.payload` の JSON を解析して返す。

`payload` には、列を持たないメタデータを、`RegisteredClient` のメンバーの名前をキーにした JSON のオブジェクトで保存する。

@throws {Error} `payload` が JSON として正しくないか、JSON のオブジェクトでない（配列や `null` など）とき

## registerClient

クライアントをテーブルに保存し、公開鍵を追加する。

`clients` の行を書き、同じ `client_id` で登録済みのクライアントの行を置き換える。
削除済み（`is_deleted`）のクライアントも、登録し直すと削除済みでなくなる。
`clientSecretHash` が渡されればそのまま、`clientSecret` が渡されればハッシュ（`hashClientSecret()`）にして保存する。
`tokenEndpointAuthMethods` のシークレットの方式（`client_secret_basic` と `client_secret_post`）は、それぞれ同じシークレットを持つ `client_auths` と `client_secrets` の行になる。
シークレットのないクライアントには、シークレットの方式の行を作らない。
`private_key_jwt` は、シークレットを持たない `client_auths` の行になる（OIDC Core 1.0 §9）。
証明書で認証する方式（`tls_client_auth` と `self_signed_tls_client_auth`、RFC 8705 §2）も、シークレットを持たない `client_auths` の行になる。
この二つの方式が加わる前の CLI で作ったデータベースでは、`client_auths` の CHECK がこの二つを受け付けないので、その行の INSERT が失敗する（テーブルを作り直す。CLI の README を参照）。
パブリッククライアントには、`client_auths` の行を作らない。
`clientType` がなければ、`tokenEndpointAuthMethods` が `none` のクライアントをパブリッククライアントとして保存する。

同じ値で登録し直しても、行は変わらない。
各行の ID はその行が持つ値から作る（`childRowId()`）ので、二回の登録は複製を足さずに同じ行を書く。
そのため、OP の複数のインスタンスが起動時に同時にクライアントを登録してもよい。
値が変わったときは、新しいリダイレクト URI、グラントタイプ、スコープ、レスポンスタイプを入れてから古い行を消すので、そのあいだのリクエストもクライアントを見つけられる。

SQL 文は一つずつ実行する（`SqlDatabase` にはトランザクションがない）。
途中で止まったときは、もう一度呼べばよい。

`client.keys` の公開鍵は、用途ごとに `client_jwks` の行として追加する。
この関数は `client_jwks` の行を消さないので、OP の動作中にデータベースで鍵を管理でき、次の起動時にクライアントを登録し直しても、その鍵は残る（ファイルの冒頭を参照）。
鍵を取り除くには、データベースの行を消し、ここに渡すクライアントからも外す。
外さなければ、次の登録で鍵が戻る。

`requestUris` は `client_request_uris` の行になる。
`clientName`、`jwksUri`、`requestObjectSigningAlg`、`tokenEndpointAuthSigningAlg`、`logoUri`、`policyUri`、`tosUri`、`clientUri` は、`clients` のそれぞれ `name`、`jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` の列になり、渡されなければ NULL になる。
列もテーブルも持たないメタデータ（`defaultMaxAge`、`idTokenSignedResponseAlg`、`userinfoSignedResponseAlg` や、機能が `RegisteredClient` に足すメンバー）は、`clients.payload` に JSON で保存し（{@link otherMetadataOf}）、なければ NULL にする。
クライアントは `jwksUri` と `keys` のどちらか一方だけを登録する（RFC 7591 §2）。

セットアップ用のスクリプトや起動時の処理から、`db/` のデータベース（`db/index.ts` の `createDatabase()` が返すもの）と `ClientRegistration`（`config.ts`）を渡して呼ぶ。

@throws {Error} `jwksUri` が `http` か `https` の絶対 URL でないとき、または `jwksUri` と `keys` を両方持つとき（何も書き込まずに投げる）
@throws {Error} `clientType` が `public` でなく、`tokenEndpointAuthMethods` に `none` とほかの方式を並べたとき

[^1]: シークレットの方式の行はシークレットを持ち、`private_key_jwt` の行（OIDC Core 1.0 §9）と、証明書で認証する方式の行（RFC 8705 §2）はシークレットを持たない。
[^2]: まず、クライアントが挙げなくなった方式の行を消す。シークレットの行は `client_auths` の行を参照しており、SQLite は外部キーを有効にしたときしか連鎖して消さないので、シークレットの行を先に消す。

## otherMetadataOf

クライアントのメタデータのうち、`clients` の列にもクライアントのテーブルの行にもならないものを返す。

`defaultMaxAge`、`idTokenSignedResponseAlg`、`userinfoSignedResponseAlg` や、機能が `RegisteredClient` に足すメンバーのように、列を持たないメンバーを、値が `undefined` のものを除いて返す。
そのようなメンバーがなければ `undefined` を返す。
列やテーブルの行になるメンバーと、`clientSecret`（保存しない）、`clientSecretHash`（`client_secrets` の行になる）、`keys`（`client_jwks` の行になる）は含めない。

## childRowId

クライアントに属する行の ID を返す。

ID は、`client_id`、テーブル名、行が持つ値を並べた JSON の SHA-256 ハッシュを、16 進数で表した文字列である。
同じ値はいつも同じ行の ID になる。

## exceptIds

`keep` の行を対象から外した `DELETE` 文を返す。

`sql` の末尾に `AND id NOT IN (?, ...)` を足し、ID が `keep` にない行だけを消す文にする。
`keep` が空なら、`sql` をそのまま返す。
足したプレースホルダーには、呼び出し側が `keep` の ID を順に渡す。
