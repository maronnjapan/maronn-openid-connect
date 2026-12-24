## exchangeToken

トークン交換なら、アクセストークンを発行して応答する。

`grant_type` がトークン交換の URN（`TOKEN_EXCHANGE_GRANT_TYPE`）のときだけ応答し、それ以外のグラントタイプには `undefined` を返す。
トークン交換のリクエストにはこのステップが最後まで応答し、標準のグラントの処理には回さない。
このステップは、クライアントの認証の直後、`grant_type` の検証より前に実行する。
`grant_type` の検証は、`authorization_code` と `refresh_token` 以外の値を `unsupported_grant_type` で拒否するためである。

`subject_token` を検証し、発行する内容（サブジェクト、スコープ、オーディエンス、有効期間、`act` クレーム）を求めるのは `processTokenExchangeRequest()` である。
発行したアクセストークンはストアに保存し、200 でトークン交換のレスポンスを返す。
機能（dpop）がトークンを鍵に束縛するとき（`binding`）は、交換したアクセストークンをその鍵に束縛する（RFC 9449 §5）。

既知の制限として、RFC 8693 §2.1 は `resource` と `audience` の繰り返しを許すが、このエンドポイントは繰り返されたパラメータをすべて拒否するので（RFC 6749 §3.2）、どちらも 1 つの値しか使えない。

実験的な機能である `@maronn-openid-connect/experimental` を使う。
その API は安定しておらず、リリースの間で互換性のない変更がありうるので、本番のコードで使うときはバージョンを固定する。

@spec RFC 8693 §2.1
@spec RFC 9449 §5
@throws {TokenEndpointError} 400 の `invalid_request`、`invalid_target`、`invalid_scope`、`unauthorized_client`: トークン交換のリクエストが検証を通らないとき

[^1]: 登録した最初の鍵で、新しいトークンに署名する（`SigningKeyProvider` の約束）。
[^2]: リクエストを検証し、発行に使う値を導く。中の検証はそれぞれ独立したステップの関数としても公開されているので、代わりに 1 つずつ呼べば、個々の規則を外したり差し替えたりできる。
[^3]: 標準のグラントと同じ規則で `aud` を決める。UserInfo エンドポイントを常に含める（RFC 9068 §3）ので、交換したトークンも UserInfo エンドポイントのオーディエンスの確認を通る。
[^4]: 200 でトークン交換のレスポンスを返す。`access_token`、`issued_token_type`、`token_type` は必須で（RFC 8693 §2.2.1）、ここでは `expires_in` と `scope` も必ず含める。
[^5]: `TokenExchangeError` を、RFC 6749 §5.2 の形の 400 のエラーにして投げる（RFC 8693 §2.2.2）。交換のエラーは常に 400 である。401 になるのはクライアントの認証の失敗だけで、その認証はこの分岐より前に実行され、core の `TokenError` を投げる。
