## AuthorizationResponseTypeHandler.respond

Finish the transaction and answer the request with what the response type
returns, in place of the authorization code. It throws when it cannot
(an AuthorizationError goes back to the client as an error response), so
an outcome it returns has handed a grant to the client:
issue-authorization-code then records the client in the browser session.

## supportedResponseTypes

OP が応答するレスポンスタイプの一覧を返す。

一覧は、`code` と、有効な機能が応答するレスポンスタイプからなる。
設定の `requireSenderConstrainedAccessTokens` が `true` のときは、認可エンドポイントからアクセストークンを返すレスポンスタイプ（`token` を含むもの）を除く。
認可エンドポイントから返すアクセストークンは、DPoP の鍵にもクライアント証明書にも束縛できないためである。
認可リクエストの検証、動的クライアント登録のメタデータの検証、ディスカバリーの `response_types_supported` に使う。
除いたレスポンスタイプの認可リクエストは、認可リクエストの検証が `unsupported_response_type` で拒否する。

@spec FAPI 2.0 Security Profile §5.3.2.1
@spec RFC 6749 §4.2.2.1

## responseTypeHandlerOf

レスポンスタイプに応答する機能のハンドラを返す。

引数は、検証済みのリクエストの `response_type` である。
`code` など、どの機能も応答しないレスポンスタイプには `undefined` を返す（`code` には OP 自身が認可コードで応答する）。
