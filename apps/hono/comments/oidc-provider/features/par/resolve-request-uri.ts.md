## resolvePushedRequestUri

`request_uri` を保存済みのパラメータに展開して返す。

`request_uri` がないか、URN の接頭辞（`urn:ietf:params:oauth:request_uri:`）で始まらないときは、`null` を返す。
このとき呼び出し側は、これまでどおりの処理を続ける。
URL 形式の `request_uri`（OIDC Core 1.0 §6.2）は、core が `request_uri_not_supported` で拒否する。

接頭辞で始まるときは、既定ではストアから取り出すと同時に削除する（`store.consume()`）。
認可完了まで消費を遅らせる場合は、`store.read()` で読み出す。
そのうえで有効期限と `client_id` の結び付きを検証し、保存されたパラメータから `request_uri` を除いて返す。

レコードがないとき、期限切れのとき、`client_id` が一致しないときは、同じ説明の `PushedRequestUriError`（`invalid_request_uri`）を投げる。
失敗の種類を区別しないのは、レスポンスの違いから `request_uri` が存在したかを推測させないためである。

返したパラメータは、ほかの認可リクエストと同じく core の既存の検証に通す（RFC 9126 §4 の MUST）。

@throws {PushedRequestUriError} `invalid_request_uri`: レコードがない、期限切れ、`client_id` が一致しないとき（リダイレクトしないエラー）
@spec RFC 9126 §4
@spec RFC 9126 §2.2
@spec RFC 9126 §7.3

[^1]: 再表示を許可する場合に read が未実装なら、参照を解決できないものとして拒否する。
[^2]: 期限切れの `request_uri` は無効として拒否する（RFC 9126 §4 の MUST）。
[^3]: リクエストの `client_id` が、PAR でリクエストを送ったクライアントと一致しなければ拒否する。`request_uri` は、送ったクライアントに結び付いていなければならない（RFC 9126 §2.2 の MUST）。
[^4]: 展開したパラメータから `request_uri` を取り除く。残すと、core の `rejectUnsupportedRequestParams()` が `request_uri_not_supported` で拒否する。

## assertPushedRequestUsed

URN 形式の `request_uri` がなければ例外を投げる。

PAR を必須にする設定（`require_pushed_authorization_requests`）のときに、生成されたコードが認可エンドポイントで呼ぶ。
PAR を経由していない認可リクエストを、これで拒否する（RFC 9126 §5）。

@throws {PushedRequestUriError} `invalid_request`: `request_uri` がないか、URN の接頭辞で始まらないとき（リダイレクトしないエラー）
@spec RFC 9126 §5
