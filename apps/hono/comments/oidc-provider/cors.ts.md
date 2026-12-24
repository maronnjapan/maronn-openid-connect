## corsPolicyOf

ルートの `cors` から、CORS の方針を作って返す。

- `protected`: クライアントが直接呼ぶエンドポイント（トークンエンドポイント、UserInfo エンドポイントなど）の方針で、`corsOrigins` のオリジンを許可する（OAuth 2.1 §4.2）。
  有効な機能が `cors` のフックで挙げたリクエストヘッダーとレスポンスヘッダーも加える。
- `public`: 公開の文書（ディスカバリー、JWKS、RFC 8414 の認可サーバーのメタデータ）の方針で、すべてのオリジンに GET を許可する。

## corsHeaders

リクエストに返す CORS のヘッダーを作って返す。

`Vary: Origin` と、`policy` の許可するメソッド、許可するヘッダー、キャッシュしてよい秒数を必ず入れる。
`policy` の `exposeHeaders` に名前があれば、クライアントに読ませるレスポンスヘッダー（`Access-Control-Expose-Headers`）も入れる。
`resolveCorsOrigin()` がリクエストの `Origin` を許可すれば、`Access-Control-Allow-Origin` も入れる。

## resolveCorsOrigin

`Access-Control-Allow-Origin` に入れる値を返す。

`allowed` が一つの文字列（`*` か一つのオリジン）なら、リクエストの `Origin` にかかわらずその文字列を返す。
配列なら、リクエストの `Origin` が含まれるときだけその値を返し、それ以外は `undefined` を返す（ヘッダーを付けない）。
