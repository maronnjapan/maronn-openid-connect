## redeemIdJag

提示された ID-JAG を、アクセストークンに引き換える。

`grant_type` が `jwt-bearer` グラントの URN（RFC 7523 §2.1）のときだけ応答し、それ以外のグラントタイプには `undefined` を返す。
`undefined` のときは、パイプラインは次のブロックに移る。

アサーションは ID-JAG（`typ` が `oauth-id-jag+jwt`）で、`idJagConfig.trustedIdentityProviders` のどれかが、この OP の発行者と認証したクライアントに宛てて発行したものでなければならない。
検証を通れば、この OP が自分のアクセストークンを発行してストアに保存し、200 で返す。
ID プロバイダがこの OP のアクセストークンを発行することはない。
信頼する ID プロバイダの JWKS を取得できないときは、その例外をそのまま投げる（トークンエンドポイントが 500 の `server_error` で応答する）。
機能（dpop）がトークンを鍵に束縛するとき（`binding`）は、発行するアクセストークンをその鍵に束縛する（RFC 9449 §5）。

ID トークンは発行しない。
OIDC の認証のフローではなく、`openid` スコープは UserInfo を使えるようにするだけだからである。
リフレッシュトークンも発行しない（ID-JAG draft §4.4.3 の SHOULD NOT）。
有効期間内の ID-JAG をもう一度提示すれば、リフレッシュトークンの代わりになる。

実験的な機能である `@maronn-openid-connect/experimental` を使う。
その API は安定しておらず、リリースの間で互換性のない変更がありうるので、本番のコードで使うときはバージョンを固定する。

@spec ID-JAG draft §4.4
@spec RFC 7523 §2.1
@spec RFC 9449 §5
@throws {TokenEndpointError} 400 の `invalid_grant`、`invalid_request`、`invalid_scope`、`unauthorized_client`: ID-JAG やリクエストが検証を通らないとき

[^1]: 登録した最初の鍵で、新しいトークンに署名する（`SigningKeyProvider` の約束）。
[^2]: 標準のグラントと同じ規則で `aud` を決める。UserInfo エンドポイントを常に含め（RFC 9068 §3）、ID-JAG の `resource` クレーム（RFC 8707）が示すリソースを加える。
[^3]: `IdJagError` を、RFC 6749 §5.2 の形の 400 のエラーにして投げる。ID-JAG のエラーは常に 400 である。401 になるのはクライアントの認証の失敗だけで、その認証は発行と受領のどちらの分岐よりも前に実行され、core の `TokenError` を投げる。発行の失敗は `invalid_request`、`invalid_target`、`invalid_scope`、`unauthorized_client` のどれか（RFC 8693 §2.2.2）に、受領でのアサーションの失敗は `invalid_grant`（RFC 7521 §4.1）になる。
