## createAuthorizationCode

乱数の認可コードを生成し、保存用のデータを返す。

認可コードとグラント ID には、それぞれ 32 バイトの乱数を base64url で符号化した文字列（`generateRandomString(32)`）を使う。
有効期限（`expiresAt`）は、現在時刻に `ttlSeconds`（既定値は 300 秒）を足した値である。
ほかの項目には `authorizationResponse` の値をそのまま入れる（`buildAuthorizationCodeData()`）。
ストアには保存しないので、返したデータは呼び出し側がストアに保存する。

## buildAuthorizationCodeData

認可レスポンスから認可コードのデータを作って返す。

認可コードとグラント ID は、呼び出し側が生成した値をそのまま使う。
推測できない値にするのは、生成する側の責任である（OIDC Core 1.0 §3.1.3.1）。
`expiresAt` は `now`（エポック秒）に `ttlSeconds` を足した値にし、`used` は `false` にする。
`authorizationResponse` にない省略可能な項目（`codeChallenge`、`nonce`、`audience` など）と、渡されなかった `sessionId` は、データに含めない。
ストアへの保存はしない。

@spec OIDC Core 1.0 §3.1.3.1
