## resolvePushedAuthorizationRequest

`request_uri` が指す、プッシュされたパラメータを返す。

`request_uri` が `urn:ietf:params:oauth:request_uri:` で始まる URN なら、`/par` がその参照値で保存したパラメータをストアから取り出し、`request_uri` を除いて返す。
既定ではすぐ消費する。`allowPendingRequestReuse` のときは認可の完了時に消費する。
`request_uri` がないときと、URN でない `request_uri`（OIDC Core 1.0 §6.2 の URL）のときは、`params` をそのまま返す。
URL の `request_uri` は、この後の認可エンドポイントの処理が `request_uri_not_supported` で拒否する。

`parConfig.requirePushedAuthorizationRequests` が true なら、URN の `request_uri` を持たないリクエストを `invalid_request` で拒否する（RFC 9126 §5）。

展開できなければ OP でエラーを表示する。`redirectErrorsToRegisteredUri` を有効にした場合だけ、
登録情報から確定できた HTTPS の戻り先にもエラーを返す。

@spec RFC 9126 §4
@spec RFC 9126 §5
@throws {AuthorizationError} `invalid_request_uri`: `request_uri` が存在しないか、使用済みか、期限切れか、別のクライアントのものであるとき
@throws {AuthorizationError} `invalid_request`: PAR を必須にしていて、URN の `request_uri` がないとき

[^1]: `requirePushedAuthorizationRequests` が true なら、`/par` を通っていない認可リクエストをすぐに拒否する（RFC 9126 §5）。
[^2]: 取り出したパラメータに `client_id` がなければ、`invalid_request_uri` を投げる。`client_id` はプッシュされたときに検証済みなので、念のための確認である。
[^3]: 戻り先が一つに決まるときだけ、登録済みの HTTPS URI にエラーを返す。
