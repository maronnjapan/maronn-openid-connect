## handleCheckSessionPage

check_session_iframe のページを、保存を禁じるヘッダーを付けて返す。

どのサイトのページにも埋め込めるように、`X-Frame-Options` も CSP の `frame-ancestors` も付けない。

@spec OpenID Connect Session Management 1.0 §3.2

## handleOriginCheck

メッセージの送り主のオリジンがクライアントの redirect_uri のオリジンなら 204 を、そうでなければ 403 を返す。

クライアントの redirect_uri が変わったときに古い答えを使わせないように、保存を禁じるヘッダーを付ける。

@spec OpenID Connect Session Management 1.0 §3.2
