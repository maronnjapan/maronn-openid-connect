## buildDeviceBindingCookie

バインディング Cookie の `Set-Cookie` の値を返す。

この Cookie で、デバイスの検証（ユーザーコードの照合から承認か拒否まで）をこのブラウザに結び付ける。
名前は `oidc_device_<userCode>`（`userCode` は正規化したユーザーコード）で、値には `bindingSecret` をそのまま入れる。
属性はセッションの Cookie と同じ `HttpOnly`（JavaScript から読めない）、`Secure`（HTTPS でだけ送られる）、`SameSite=Lax` である。
ブラウザは `http://localhost` も安全な接続として扱うので、そこでは HTTP でも送られる。
`Max-Age` には `ttlSeconds` を入れる。
呼び出し側はレコードの残りの有効期間を渡すので、検証を途中でやめても Cookie がいつまでも残ることはない。

## buildClearedDeviceBindingCookie

バインディング Cookie を消す `Set-Cookie` の値を返す。

名前と属性は {@link buildDeviceBindingCookie} と同じにし、値を空に、`Max-Age` を 0 にする。
エンドユーザーが承認か拒否をした後に使い、デバイスのフローのたびに Cookie がブラウザにたまっていくのを防ぐ。

## parseDeviceBindingSecret

バインディング Cookie の値を取り出して返す。

`cookieHeader`（`Cookie` ヘッダーの値）から、名前が `oidc_device_<userCode>` の Cookie を探して、その値を返す。
ヘッダーがないときと、その Cookie がないときは `null` を返す。
`validateVerificationBinding()` は、`null` を受け取ると 403 で拒否する。
