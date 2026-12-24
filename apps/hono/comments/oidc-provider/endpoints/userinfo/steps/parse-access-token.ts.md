## parseUserInfoRequest

リクエストからアクセストークンを読み取って返す。

次の二つの方法に対応する。
- `Authorization: Bearer` ヘッダー（RFC 6750 §2.1、REQUIRED）
- POST のフォームのボディの `access_token` パラメータ（RFC 6750 §2.2、OPTIONAL）

クライアントは、1 つのリクエストで複数の方法を使ってはならない（MUST NOT、RFC 6750 §2）。
URL のクエリパラメータ（RFC 6750 §2.3）は OAuth 2.1 が禁止しているので、意図して対応していない。

@throws {UserInfoEndpointError} トークンがないとき（401 の `invalid_token` で、どのチャレンジもエラーを伝えない、RFC 6750 §3.1）。
@throws {UserInfoEndpointError} 二つの方法を同時に使ったとき（400 の `invalid_request` で、`Bearer` のチャレンジがそのエラーを伝える、RFC 9449 §7.2）。
@throws {UserInfoEndpointError} ヘッダーやボディを読めないとき（チャレンジの付かない 400 の `invalid_request`）。

[^1]: ボディを読めなかったリクエストは、チャレンジを付けずに拒否する。
[^2]: メディアタイプを正規化したうえで、フォームのボディをここで解析する。`Content-Type` の書き方（大文字と小文字、パラメータ）によらず、同じボディを同じように読むためである。
[^3]: クライアントは、1 つのリクエストで複数の方法を使ってはならない（MUST NOT、RFC 6750 §2）。ヘッダーもフォームのボディも Bearer の方法（RFC 6750 §2.1 / §2.2）で、認証しようとしたスキームは決まるので、`Bearer` のチャレンジだけにエラーを入れる（RFC 9449 §7.2）。
[^4]: 認証情報のないリクエストへのチャレンジには `error` と `error_description` を付けない（RFC 6750 §3.1、RFC 9449 §7.2）。

## readBearerToken

`Authorization` ヘッダの値から Bearer のトークンを返す。

スキームは大文字と小文字を区別せずに照合し（RFC 7235 §2.1）、スキームの後ろの空白はいくつあってもすべて飛ばす（`"Bearer" 1*SP b64token`）。
トークンの値は変えずにそのまま返す。
Bearer 以外のスキームや、トークンの無い値には空文字を返す。

@spec RFC 6750 §2.1
