## postLogoutRedirectUrisOf

クライアントが登録した `post_logout_redirect_uris` を返す。

設定やデータベースに登録したクライアントは `RegisteredClient` の `postLogoutRedirectUris`（`config.ts` が足すメンバー）で、動的クライアント登録のクライアントは `registrationMetadata` の `post_logout_redirect_uris` で値を持つ。
両方にあるときは、メンバーの値を使う。
値が配列でなければ空の配列を返し、配列の中の文字列でない要素は返さない。

@spec RP-Initiated Logout 1.0 §3.1
