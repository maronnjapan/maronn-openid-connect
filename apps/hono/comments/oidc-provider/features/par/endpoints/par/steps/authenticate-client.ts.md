## authenticatePushingClient

クライアントを認証し、その ID とパラメータを返す。

既定では `request_uri` と `request` を拒否する。署名が必須のときは認証後に `request` を検証する。
クライアントの認証は、トークンエンドポイントとまったく同じ規則で行う（パブリッククライアントは `client_id` だけを送る）。
`resolveParClient()` がクライアントと認証方式を決め、提示された認証情報は、ほかのエンドポイントと同じ `verifyPresentedClientCredential()`（client-auth.ts）で確かめる。
`private_key_jwt` のクライアントアサーションの `aud` には、このエンドポイントの URL か issuer を求める。
認証の失敗（core の `TokenError`）は、`toParError()` で `ParError` にする。
`mutualTls` は、機能のブロックがリクエストのクライアント証明書でクライアントを認証した結果である（mTLS の機能、RFC 8705 §2）。
`resolveParClient()` を通して core の `extractClientCredentials()` へ渡すと、ほかの認証情報を送っていないリクエストでは、その結果の方式（`self_signed_tls_client_auth` など）が使われた方式になる。
結果が無ければ、証明書で認証する方式だけを登録したクライアントのリクエストは `invalid_client` で拒否される。
認証に使ったクライアントアサーション（`client_assertion_type` と `client_assertion`）は、プッシュするパラメータに残さない。

`client_id` は認可リクエストの必須のパラメータなので、検証の前に、返すパラメータの `client_id` を認証したクライアントの ID に置き換える。

@spec RFC 9126 §2.1
@spec RFC 8705 §2
@throws {ParError} `invalid_request`: 要求形式または認証情報の送り方が正しくないとき
@throws {ParError} `invalid_client`: クライアントの認証に失敗したとき

[^1]: クライアントアサーションは認証に使い終えた認証情報なので、保存するパラメータから除く。
