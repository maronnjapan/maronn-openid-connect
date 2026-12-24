## createClientResolver

`client_id` でクライアントを取得するリゾルバを返す。

返すリゾルバの `findClient()` は、呼ばれるたびにデータベースの `clients` から登録内容を読み、公開鍵（`keys`）を除いた写しを返す。
登録されていないクライアントには `null` を返す。
認可エンドポイントとトークンエンドポイントは、このリゾルバでクライアントを取得する。
公開鍵は返さない（{@link createClientKeyResolver} のリゾルバが返す）。

## createClientKeyResolver

クライアントの公開鍵を用途別に取得するリゾルバを返す。

返すリゾルバの `findClientKeys()` は、呼ばれるたびにデータベースの `clients` から登録内容の `keys`（`ClientRegistration.keys`）を読み、指定された用途の鍵を JWK Set で返す。
登録されていないクライアントと、その用途の鍵がないクライアントには、`keys` が空の JWK Set を返す。
OP は、署名付きのリクエストオブジェクトを `request_object` の用途の鍵で検証する。

## registerClient

クライアントをデータベースに保存する。

登録内容を公開鍵（`keys`）ごと `clients` に入れ、同じ `client_id` で登録済みのクライアントを置き換える。
`clientSecret` はハッシュ（`hashClientSecret()`）にして `clientSecretHash` に保存し、`clientSecret` そのものは保存しない。
クライアントは、`tokenEndpointAuthMethods` のどの方式でも認証できる。

公開鍵を `jwks_uri` で公開するクライアントは、`keys` の代わりに `jwksUri` を登録する（RFC 7591 §2）。
`jwksUri` と `keys` を両方持つクライアントや、`http` か `https` の絶対 URL でない `jwksUri` は、何も保存せずに拒否する。

@throws {Error} `jwksUri` が `http` か `https` の絶対 URL でないとき、または `jwksUri` と `keys` を両方持つとき（何も書き込まずに投げる）
