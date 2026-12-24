## browserStateOf

ブラウザのセッション ID から、OP のブラウザ状態の値を計算して返す。

値は、`browser-state:` とセッション ID をつないだ文字列の SHA-256 を、パディングなしの base64url で表した 43 文字である。
セッション ID は `session_id` の Cookie の値そのもので、持っていればそのエンドユーザーとして SSO を受けられるので、スクリプトから読める Cookie にはそのまま入れない。
`sid`（`sid:` を前に付けて計算する）とも違う値になるので、Cookie を読んだスクリプトが、クライアントに渡った `sid` と突き合わせられない。
同じセッション ID からは同じ値が返るので、ストアに保存しない。

@spec OpenID Connect Session Management 1.0 §3.2

## buildBrowserStateCookie

ブラウザ状態の Cookie の `Set-Cookie` の値を返す。

check_session_iframe のスクリプトが `document.cookie` で読むので、`HttpOnly` を付けない。
ほかのサイトのページに埋め込まれた iframe にも渡るように、`SameSite=None` と `Secure` を付ける。
`Max-Age` は付けず、セッションの Cookie（`cookies.ts` の `buildSessionCookie()`）と同じく、ブラウザを閉じるまで残す。

@spec OpenID Connect Session Management 1.0 §3.2

## sessionStateResponseOf

成功の認可レスポンスに足す `session_state` と、ブラウザ状態の Cookie を返す。

機能の `session.authorizationResponse` として、base の `authorizationResponseExtrasOf()` から呼ばれる。
`session_state` は、`client_id`、redirect_uri のオリジン（`originOf()`）、ブラウザ状態（`browserStateOf()`）、ソルトから `computeSessionState()` で計算する。
ソルトは、応答ごとに 16 バイトの乱数を base64url で表した値である。
オリジンを持たない redirect_uri（`originOf()` が `null` を返す、`http` と `https` 以外のスキーム）では、文字列 `null` をオリジンとして計算する。
同じ応答に、ブラウザ状態の Cookie（`buildBrowserStateCookie()`）を付ける。

@spec OpenID Connect Session Management 1.0 §2
@spec OpenID Connect Session Management 1.0 §3.2

## overwriteBrowserState

ログアウトのエンドポイントがセッションを終えた後に、ブラウザ状態を新しい乱数の値で上書きする Cookie を返す。

機能の `session.ended` として呼ばれる。
Cookie を消さずに上書きするので、終えたセッションの `session_state` に、check_session_iframe は `changed` を返す。
iframe に Cookie が見えないのは、iframe が Cookie を読めないとき（サードパーティの Cookie を拒むブラウザなど）だけになり、そのとき iframe は `error` を返す。
値は 32 バイトの乱数を base64url で表した値で、`browserStateOf()` の値と同じ長さである。

@spec OpenID Connect Session Management 1.0 §3.2
@spec OpenID Connect Session Management 1.0 §5.1
