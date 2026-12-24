## registerDpopClientMetadata

登録するクライアントのメタデータに `dpop_bound_access_tokens` を入れて返す。

`dpop_bound_access_tokens` は、クライアントが常に DPoP を使うかを示す真偽値のクライアントメタデータで、省略したときは `false` である（RFC 9449 §5.2）。
リクエストのメタデータ（`metadata`。ソフトウェアステートメントを適用したもの）の値を検証し、省略していれば `false` にして、`client.metadata` に `dpop_bound_access_tokens` の名前で入れたクライアントを `dpopClient` に入れて返す。
登録エンドポイントは、このクライアントを保存し、201 のレスポンスで登録したメタデータとして返す（RFC 7591 §3.2.1）。
保存したクライアントは `registrationMetadata` にこの値を持つので、トークンエンドポイントの `dpopBoundAccessTokensOf()` が読む。

前のステップ（メタデータの検証）が `dpop_bound_access_tokens` を登録していれば、リクエストの値の代わりにその値を検証する。
そうなるのは、動的クライアント登録の設定の `customClientMetadata` にこの名前の検証関数を置き、その関数が `undefined` でない値を返したときだけで、その関数で既定値を決めたり、値を必須にしたりできる。
`client` も `metadata` も書き換えない。

真偽値でない値（文字列の `"true"`、`null` など）は登録せず、動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）の 400 の `invalid_client_metadata`（キャッシュを禁止した JSON）のレスポンスの記述を `dpopRejection` に入れて返す。
動的クライアント登録の機能のエラーの型を使わないのは、DPoP の機能がその機能なしでも生成されるためである（そのときもこのファイルは生成されるが、登録エンドポイントがないので、どこからも呼ばれない）。

@spec RFC 9449 §5.2
@spec RFC 7591 §2
@spec RFC 7591 §3.2.2
