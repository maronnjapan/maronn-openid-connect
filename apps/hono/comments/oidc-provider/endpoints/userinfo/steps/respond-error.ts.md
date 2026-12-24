## respondUserInfoError

ステップの失敗に、種類に応じたエラーで応答する。

エラーの種類ごとに、次のように応答する。
- `UserInfoEndpointError`: ステップが決めたレスポンスを返す。ステップがチャレンジを求めたときは、受け付ける認証スキームのチャレンジ（`WWW-Authenticate` ヘッダー）を付ける。
- `UserInfoError`: パイプラインが拒否したトークンに、受け付ける認証スキームのチャレンジとエラーの JSON で応答する（`invalid_token` なら 401、`insufficient_scope` なら 403）。
  エラーの情報は、リクエストがトークンを提示したスキーム（`challenges.scheme`）のチャレンジが伝える（RFC 6750 §3、RFC 9449 §7.2）。
- それ以外: 500 の `server_error` で応答する。

チャレンジは `challenges` のスキームごとに一つで、機能を有効にしなければ `Bearer realm="UserInfo"` だけである。
どのレスポンスにも、キャッシュを禁じるヘッダーを付ける（`respondUserInfo()`）。

@spec RFC 6750 §3
@spec RFC 9449 §7.2
