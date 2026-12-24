## generateNonce

nonce を作る。

Web Crypto API の `crypto.getRandomValues()`（暗号論的に安全な乱数生成器）で {@link NONCE_BYTE_LENGTH} バイトの乱数を作り、`btoa()` で base64url に符号化して返す。
どちらも Web 標準の API なので、Node.js が無い実行環境でも動く。
google-login は core を import しないので、core の `generateRandomString()` と同じ形の値を、ここで作る。

## GoogleLoginNonceStore.get

`key` のレコードを返し、なければ `null` を返す。

## GoogleLoginNonceStore.put

レコードを `key` に `ttlSeconds` 秒の期限で保存する。

## issueGoogleLoginNonce

トランザクションに対応付けた `nonce` を発行する。

ログイン画面を描画するときに呼ぶ。
32 バイトの乱数から `nonce` を作り、`google_login_nonce:` に `nonce` を続けたキーで、トランザクション ID と有効期限（`expiresAt`）のレコードを `options.store` に保存する。
ストアに渡す有効期間は、`expiresAt` までの残り時間を秒に切り上げた値で、短くても 1 秒にする。

返した `nonce` は、ログイン画面の設定（`./sign-in` の `buildGoogleSignInAttributes`）の `nonce` に渡す。
Google がその値を ID トークンの `nonce` クレームに入れて返すので、`login_uri` の処理でトランザクションを特定できる。

## consumeGoogleLoginNonce

`nonce` のレコードを取り出して削除し、返す。

レコードは 1 回しか使えず、2 回目の呼び出しは `login_nonce_not_found` になる。
期限を判定する前に削除するので、期限切れのレコードもストアに残らない。

ID トークンの署名を検証したあとに呼ぶ必要がある。
検証の前に呼ぶと、`nonce` を知っているだけの第三者が偽のトークンでレコードを消費し、ログインを妨害できてしまう。

@throws {GoogleLoginError} `login_nonce_not_found`: レコードがないとき（この OP が発行していないか、使用済みの `nonce`）
@throws {GoogleLoginError} `login_nonce_expired`: レコードの有効期限が `now` 以前のとき

[^1]: `nonce` を 1 回しか使えないように、レコードを削除する。期限を判定する前に削除するので、期限切れのレコードもストアに残らない。
