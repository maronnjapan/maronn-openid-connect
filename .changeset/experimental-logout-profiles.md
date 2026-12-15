---
'@maronn-openid-connect/experimental': patch
---

ログアウトを RP に知らせる 3 つの仕様の入口を追加した。
CLI の `--enable backchannel-logout`、`--enable frontchannel-logout`、`--enable session-management` が生成するコードが使う。
どれも純関数だけを持ち、署名、送信、画面、Cookie、ログインしたクライアントの記録は生成コードが受け持つ。

- `@maronn-openid-connect/experimental/backchannel-logout`（OpenID Connect Back-Channel Logout 1.0 incorporating errata set 1）：ログアウトトークンの claim を組み立てる `buildLogoutTokenClaims()`（`iss`、`aud`、`iat`、`exp`、`jti`、`events`、`sub`、`sid`。`nonce` は入れない）、ログアウトリクエストの本文を作る `buildLogoutRequestBody()`（`logout_token=<JWT>` の `application/x-www-form-urlencoded`）、RP の応答を成功とみなすかを決める `isSuccessfulLogoutResponse()`（200 と 204）と、`typ` の値 `LOGOUT_TOKEN_TYPE`（`logout+jwt`）、イベントの名前 `BACKCHANNEL_LOGOUT_EVENT` を公開する。
- `@maronn-openid-connect/experimental/frontchannel-logout`（OpenID Connect Front-Channel Logout 1.0）：登録されたクエリを残して `iss` と `sid` を足した URI を作る `buildFrontChannelLogoutUri()` と、`frontchannel_logout_uri` に登録できる URI か（フラグメントの無い絶対 URI で、スキーム・ホスト・ポートが `redirect_uris` のどれかと同じか）を判定する `isRegistrableFrontChannelLogoutUri()` を公開する。スキームは `https` で、`http` は呼び出し側が `allowHttp` で許したときだけ通る。
- `@maronn-openid-connect/experimental/session-management`（OpenID Connect Session Management 1.0）：`client_id`、redirect_uri のオリジン、ブラウザ状態、salt から `session_state` を計算する `computeSessionState()` と、redirect_uri のオリジンを求める `originOf()`（解析できない URI と、`http` と `https` のほかのスキームでは `null`）を公開する。
- `@maronn-openid-connect/experimental/rp-initiated-logout` は、関数の説明だけを変えた。`resolvePostLogoutRedirect()` の `registeredUris` は、生成コードが戻り先を設定ではなくクライアントのメタデータから渡すと書いた。`resolvePostLogoutRedirect()` が `null` を返したときと、`decideLogoutFlow()` の `requiresConfirmation` が `false` のときは、送られた `post_logout_redirect_uri` が登録値と一致しなければ、生成コードが確認画面を出すと書いた。関数の振る舞いは変わらない。
