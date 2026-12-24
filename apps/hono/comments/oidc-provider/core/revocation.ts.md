## RevocationTokenResolvers.revokeAccessTokensByGrantId

RFC 7009 Section 2.1 SHOULD: refresh token 失効時に
同 grantId のアクセストークンも全て失効する。

## requireRevocationToken

`token` パラメータの値を確かめて返す。

`token` パラメータがないか空文字列なら、`RevocationError`（`invalid_request`）を投げる。
`token` は必須のパラメータである（RFC 7009 §2.1）。

@spec RFC 7009 §2.1
@throws {RevocationError} `invalid_request`: `token` パラメータがないか空のとき

## requireRevocationClient

認証したクライアントの ID を確かめて返す。

呼び出し側は、クライアント認証で確かめた（または `client_id` で特定した）クライアントの ID を渡す。
`authenticatedClientId` が空文字列なら、`RevocationError`（`invalid_client`）を投げる。
失効エンドポイントは、リクエストしたクライアントを特定しなければならない（RFC 7009 §2.1）。

@spec RFC 7009 §2.1
@throws {RevocationError} `invalid_client`: `authenticatedClientId` が空のとき

## resolveRevocationTarget

失効させるトークンをストアから探して返す。

アクセストークンとリフレッシュトークンのストアを探し、見つかったトークンの種別と保存済みの情報を返す。
どちらにもなければ `null` を返し、呼び出し側は成功として応答する（RFC 7009 §2.2）。

探す順序は `token_type_hint` で決める。
`refresh_token` ならリフレッシュトークン、アクセストークンの順に、それ以外（`access_token`、未知の値、指定なし）ならアクセストークン、リフレッシュトークンの順に探す。
`token_type_hint` は探す順序のヒントにすぎず、外れても、もう一方の種別を探さなければならない（RFC 7009 §2.1）。

リフレッシュトークンは、リゾルバに `findRefreshToken` と `revokeRefreshToken` の両方があるときだけ探す。
失効させられない種別のトークンを見つけても、使い道がないためである。

@spec RFC 7009 §2.1
@spec RFC 7009 §2.2

## validateRevocationTokenClient

別のクライアントに発行されたトークンなら拒否する。

見つかったトークンの `clientId` が `authenticatedClientId` と一致しなければ、`RevocationError`（`invalid_grant`）を投げる。
認可サーバーは、トークンがリクエストしたクライアントに発行されたものかを確かめ、そうでなければリクエストを拒否して、クライアントにエラーを知らせる（RFC 7009 §2.1）。

@spec RFC 7009 §2.1
@throws {RevocationError} `invalid_grant`: トークンが別のクライアントに発行されていたとき

## revokeResolvedToken

提示されたトークンを失効させる。

見つかったのがアクセストークンなら `revokeAccessToken()` で、リフレッシュトークンなら `revokeRefreshToken()` で失効させる。
リゾルバに `revokeRefreshToken` がなければ何もしない（その場合、{@link resolveRevocationTarget} はリフレッシュトークンを返さない）。
同じグラントのアクセストークンは、ここでは失効させない（{@link revokeGrantAccessTokens} が失効させる）。

## revokeGrantAccessTokens

同じグラントのアクセストークンをすべて失効させる。

`resolved` がリフレッシュトークンのときだけ、そのグラント ID を渡して `revokeAccessTokensByGrantId()` を呼ぶ。
アクセストークンのときと、リゾルバに `revokeAccessTokensByGrantId` がないときは何もしない。

認可サーバーは、リフレッシュトークンを失効させたら、同じグラントで発行したアクセストークンも失効させるべきである（SHOULD、RFC 7009 §2.1）。
逆に、アクセストークンを失効させたときに関連するリフレッシュトークンも失効させてよい（MAY）が、この実装ではそうしない。

@spec RFC 7009 §2.1
