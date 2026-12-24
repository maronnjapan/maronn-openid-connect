## buildLogoutRequestBody

Back-Channel Logout Request の本文を返す。

`application/x-www-form-urlencoded` で送る本文で、`logout_token` パラメーターにログアウトトークンを入れる（Back-Channel Logout 1.0 §2.5）。

@spec OIDC Back-Channel Logout 1.0 §2.5

## isSuccessfulLogoutResponse

RP の応答の状態コードが、ログアウトの成功を示すかを返す。

Back-Channel Logout 1.0 §2.8 は、成功した RP に 200 を求め、本文のない 200 の代わりに 204 を返すフレームワークがあるので、OP は 204 も成功として扱うべきだとしている。

@spec OIDC Back-Channel Logout 1.0 §2.8
