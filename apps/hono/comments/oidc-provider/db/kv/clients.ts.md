## createClientResolver

`client_id` でクライアントを取得するリゾルバを返す。

返すリゾルバの `findClient()` は、呼ばれるたびに `keys.client()` のレコードを読み、`RegisteredClient` に変換して返す。
レコードがないクライアントと、`is_deleted` が `true` のクライアントには `null` を返す。
認可エンドポイントとトークンエンドポイントは、このリゾルバでクライアントを取得する。
公開鍵は返さない（{@link createClientKeyResolver} のリゾルバが返す）。

レコードの値は、次のように `RegisteredClient` に移す。
- `client_type` が `public` なら、`tokenEndpointAuthMethods` を `['none']` にする（クライアント認証をしない）。
- コンフィデンシャルクライアントなら、`client_auths` の各エントリーの方式（`client_secret_basic`、`client_secret_post`、`private_key_jwt`、`tls_client_auth`、`self_signed_tls_client_auth`）を登録した順に `tokenEndpointAuthMethods` に、シークレットの方式のエントリーのシークレットを `clientSecretHash` にする。
- `client_auths` が空のコンフィデンシャルクライアントは、既定の `client_secret_basic` のままシークレットを持たないので、認証できない。
- `grant_types`、`scopes`、`response_types`、`request_uris` は、空でなければそれぞれ `grantTypes`、`scope`、`responseTypes`、`requestUris` にし、空なら設定せずに既定の扱いに任せる。
- `jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` は、`null` でなければそれぞれ `jwksUri`、`requestObjectSigningAlg`、`tokenEndpointAuthSigningAlg`、`clientName`、`logoUri`、`policyUri`、`tosUri`、`clientUri` にする。
- `payload`（項目を持たないメタデータ。`defaultMaxAge` や、機能が `RegisteredClient` に足すメンバー）は、あれば、そのメンバーをそのまま `RegisteredClient` に移す。項目から移す値は `payload` より後に移すので、同じ名前のメンバーは、項目に値があれば項目の値になる。

@throws {Error} 返したリゾルバの `findClient()` が、シークレットの方式のエントリーどうしでシークレットが違うクライアントを読んだとき

## createClientKeyResolver

クライアントの公開鍵を用途別に取得するリゾルバを返す。

返すリゾルバの `findClientKeys()` は、呼ばれるたびに用途の `keys.clientJwks()` のレコードを読み、その鍵を JWK Set で返す。
クライアントのレコードがないとき、クライアントが削除済み（`is_deleted`）のとき、用途のレコードがないときは、`keys` が空の JWK Set を返す。
OP は、署名付きのリクエストオブジェクトを `request_object` の用途の鍵で検証する。

OP は、ほかのリゾルバを渡されなければこのリゾルバを使う。

## registerClient

クライアントをストアに保存し、公開鍵を追加する。

クライアントのレコード（`keys.client()`）を書き、同じ `client_id` で登録済みのレコードを置き換える。
`clientSecretHash` が渡されればそのまま、`clientSecret` が渡されればハッシュ（`hashClientSecret()`）にして保存する。
`tokenEndpointAuthMethods` のシークレットの方式（`client_secret_basic` と `client_secret_post`）は、それぞれ同じシークレットを持つ `client_auths` のエントリーになる。
シークレットのないクライアントには、シークレットの方式のエントリーを作らない。
`private_key_jwt` は、シークレットを持たない `client_auths` のエントリーになる（OIDC Core 1.0 §9）。
証明書で認証する方式（`tls_client_auth` と `self_signed_tls_client_auth`、RFC 8705 §2）も、シークレットを持たないエントリーになる。
エントリーは `tokenEndpointAuthMethods` の順に並ぶ。
パブリッククライアントには、`client_auths` のエントリーを作らない。
`clientType` がなければ、`tokenEndpointAuthMethods` が `none` のクライアントをパブリッククライアントとして保存する。

クライアント全体を一つのレコードとして一度の `set` で書くので、OP の複数のインスタンスが起動時に同時にクライアントを登録してもよい。

`client.keys` の公開鍵は、用途ごとの `keys.clientJwks()` のレコードに追加する。
レコードにない鍵だけを末尾に足し、鍵を取り除くことはない。
そのため、OP の動作中にストアで鍵を管理でき、次の起動時にクライアントを登録し直しても、その鍵は残る（ファイルの冒頭を参照）。
鍵を取り除くには、ストアのレコードから消し、ここに渡すクライアントからも外す。
外さなければ、次の登録で鍵が戻る。

`requestUris` は `request_uris` に書き、渡されなければ空の配列にする。
`clientName`、`jwksUri`、`requestObjectSigningAlg`、`tokenEndpointAuthSigningAlg`、`logoUri`、`policyUri`、`tosUri`、`clientUri` は、クライアントのレコードのそれぞれ `name`、`jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` に書き、渡されなければ `null` にする。
レコードに項目を持たないメタデータ（`defaultMaxAge`、`idTokenSignedResponseAlg`、`userinfoSignedResponseAlg` や、機能が `RegisteredClient` に足すメンバー）は、レコードの `payload` に書き（{@link otherMetadataOf}）、なければ `payload` を書かない。
クライアントは `jwksUri` と `keys` のどちらか一方だけを登録する（RFC 7591 §2）。

セットアップ用のスクリプトや起動時の処理から、`db/` のデータベース（`db/index.ts` の `createDatabase()` が返すもの）と `ClientRegistration`（`config.ts`）を渡して呼ぶ。

@throws {Error} `jwksUri` が `http` か `https` の絶対 URL でないとき、または `jwksUri` と `keys` を両方持つとき（何も書き込まずに投げる）
@throws {Error} `clientType` が `public` でなく、`tokenEndpointAuthMethods` に `none` とほかの方式を並べたとき

[^1]: シークレットの方式のエントリーはシークレットを持ち、`private_key_jwt` のエントリー（OIDC Core 1.0 §9）と、証明書で認証する方式のエントリー（RFC 8705 §2）はシークレットを持たない。

## otherMetadataOf

クライアントのメタデータのうち、クライアントのレコードの項目にならないものを返す。

`defaultMaxAge`、`idTokenSignedResponseAlg`、`userinfoSignedResponseAlg` や、機能が `RegisteredClient` に足すメンバーのように、項目を持たないメンバーを、値が `undefined` のものを除いて返す。
そのようなメンバーがなければ `undefined` を返す。
項目になるメンバーと、`clientSecret`（保存しない）、`clientSecretHash`（`client_auths` のシークレットになる）、`keys`（`keys.clientJwks()` のレコードになる）は含めない。
