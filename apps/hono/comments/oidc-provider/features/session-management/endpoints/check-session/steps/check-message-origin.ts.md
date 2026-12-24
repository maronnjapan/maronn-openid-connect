## checkMessageOrigin

check_session_iframe に届いたメッセージの送り主のオリジンが、クライアントの redirect_uri のどれかのオリジンと一致すれば `true` を返す。

`session_state` は、応答を受け取った redirect_uri のオリジンで計算するので、ほかのオリジンから届いたメッセージには iframe が計算せずに `error` を返す。
オリジンは、redirect_uri ごとに `originOf()` で求め、文字列として比べる。
`client_id` か `origin` が無いか空のとき、登録されていないクライアントのときは `false` を返す。

@spec OpenID Connect Session Management 1.0 §3.2
