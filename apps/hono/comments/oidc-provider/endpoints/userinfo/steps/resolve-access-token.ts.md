## resolveUserInfoToken

アクセストークンの情報を取得し、検証して返す。

トークンが登録されていること、期限切れでないこと、`openid` スコープを含むこと、オーディエンスにこの UserInfo エンドポイントを含むことを確かめる。
どの確認も core の独立した関数で、失敗すると `UserInfoError` を投げ、`respondUserInfoError()` が、トークンを提示したスキームのチャレンジにエラーを入れて応答する（RFC 6750 §3）。

@throws {UserInfoError} `invalid_token`: トークンが登録されていない、期限切れ、オーディエンスにこのエンドポイントを含まないとき（401）。
@throws {UserInfoError} `insufficient_scope`: トークンが `openid` スコープを含まないとき（403）。
@spec OIDC Core 1.0 §5.3.1
@spec RFC 6750 §3.1
@spec RFC 9068 §4

[^1]: 提示されたアクセストークンの情報を取得し、登録されていなければ `invalid_token` のエラーを投げる（OIDC Core 1.0 §5.3.1）。
[^2]: 期限切れのアクセストークンは `invalid_token` にする（RFC 6750 §3.1）。
[^3]: トークンが `openid` スコープを含むことを確かめ、含まなければ `insufficient_scope` にする（OIDC Core 1.0 §5.3.1）。
[^4]: アクセストークンの `aud` に、この UserInfo エンドポイントが含まれることを確かめる（RFC 9068 §4）。トークンエンドポイントは常に `aud` に UserInfo エンドポイントの URL を入れる（`buildAccessTokenAudience`）ので、JWT のトークンでも中身を読めない不透明なトークンでも、既定でこの確認をする。確認をやめるときは、第 2 引数に `undefined` を渡す。
