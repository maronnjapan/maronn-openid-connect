## buildUserInfoResponse

UserInfo のレスポンスを、登録された形式で作る。

クライアントが `userinfo_signed_response_alg` を登録していれば、そのアルゴリズムで署名した JWT（`Content-Type: application/jwt`）を、登録していなければ JSON を返す。
JWT の `iss` は設定の `issuer`、`aud` はクライアント ID である。

@throws {UserInfoEndpointError} 登録されたアルゴリズムの UserInfo の署名鍵がないとき（500 の `server_error`）。
@spec OIDC Core 1.0 §5.3.2

[^1]: 登録した UserInfo の署名鍵から、クライアントが登録したアルゴリズムに一致するものを選ぶ（ID トークンの鍵の選び方と同じ）。クライアントが `userinfo_signed_response_alg` を登録していれば、UserInfo のレスポンスは、常に RS256 で署名するのではなく、登録したアルゴリズム（RS256、ES256 など）で署名した JWS でなければならない（MUST、OIDC Core 1.0 §5.3.2）。一致する鍵がないのはサーバーの設定の誤りなので、別のアルゴリズムで署名せずに 500 のエラーにする。
