## buildLogoutTokenClaims

ログアウトトークンの claim の集合を返す。

`iss`、`aud`、`iat`、`exp`、`jti`、`events` を必ず入れ、`sub` と `sid` は渡されたものだけを入れる。
Back-Channel Logout 1.0 §2.4 は `sub` と `sid` の少なくとも一方を求める（MUST）ので、どちらもなければ `TypeError` を投げる。
`nonce` は入れない（同じ節で PROHIBITED）。
`events` のメンバーの値は、同じ節が SHOULD とする空のオブジェクトにする。

@spec OIDC Back-Channel Logout 1.0 §2.4
