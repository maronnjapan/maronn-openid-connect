## tokenEndpointErrorOf

mTLS の検査の失敗を、トークンエンドポイントが 400 で答えるエラーにして返す。

`invalid_request` と `invalid_grant` の失敗を、そのエラーコードと説明を持つ `TokenEndpointError` にする（RFC 6749 §5.2）。
mTLS の検査の失敗でない値と、保護されたリソースだけが返す `invalid_token` の失敗は、そのまま返す。

@spec RFC 6749 §5.2

## userInfoEndpointErrorOf

mTLS の検査の失敗を、UserInfo エンドポイントが 401 で答えるエラーにして返す。

`invalid_token` の失敗を、そのエラーコードと説明を持つ `UserInfoEndpointError` にする。
エラーの情報は、リクエストがトークンを提示した認証スキームのチャレンジ（`WWW-Authenticate`）にも入る（RFC 6750 §3）。
mTLS の検査の失敗でない値と、トークンエンドポイントだけが返す `invalid_request` と `invalid_grant` の失敗は、そのまま返す。

@spec RFC 8705 §3
@spec RFC 6750 §3.1
