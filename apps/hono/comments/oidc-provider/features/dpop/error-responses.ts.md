## tokenEndpointErrorOf

トークンエンドポイントでの DPoP の検査の失敗を、400 の OAuth のエラーレスポンスにして返す。

`invalid_dpop_proof`（DPoP proof の不備）と `invalid_grant`（鍵に束縛した認可コードかリフレッシュトークンに、その鍵の DPoP proof が無い）は、どちらも 400 で応答する（RFC 9449 §5、RFC 6749 §5.2）。
`use_dpop_nonce`（DPoP proof に、認可サーバーが最近発行した nonce が無い）も 400 で応答する（RFC 9449 §8）。
RFC 6749 §5.2 のコードでもある `invalid_request` も 400 で応答する。
`invalid_token` は保護されたリソースだけが返すコード（RFC 6750 §3.1）なので、トークンエンドポイントのエラーにしない。
それと DPoP の失敗でないエラーは、そのまま返す。

@spec RFC 9449 §5
@spec RFC 9449 §8
@spec RFC 6749 §5.2

## parEndpointRejectionOf

PAR エンドポイントでの DPoP の検査の失敗を、キャッシュさせない 400 の JSON のエラーレスポンスの記述にして返す。

`invalid_dpop_proof`（DPoP proof の不備と、プッシュした `dpop_jkt` が DPoP proof の鍵と違うこと）、`invalid_request`（`dpop_jkt` が JWK Thumbprint の形でない）、`use_dpop_nonce`（DPoP proof に、認可サーバーが最近発行した nonce が無い）を、PAR のエラーと同じ形（RFC 9126 §2.3）の 400 の JSON（`no-cache, no-store`）にする。
それ以外のコード（トークンエンドポイントだけの `invalid_grant`、保護されたリソースだけの `invalid_token`）と、DPoP の失敗でないエラーには `undefined` を返し、呼び出し側がそのまま投げ直す（PAR エンドポイントは 500 の `server_error` で応答する）。
返すのはレスポンスの記述で、ハンドラがレスポンスにするときに、先に `responseHeaders` に書いた `DPoP-Nonce` ヘッダーも付く。
CORS のヘッダーは、そのあとで `serveRoute()` が付ける。

@spec RFC 9449 §8
@spec RFC 9449 §10.1
@spec RFC 9126 §2.3

## userInfoEndpointErrorOf

保護されたリソース（UserInfo エンドポイント）での DPoP の検査の失敗を、UserInfo エンドポイントのエラーにして返す。

`invalid_dpop_proof`（DPoP proof の不備）と `invalid_token`（提示の仕方に合った鍵に束縛されていないアクセストークン）は 401 で、`invalid_request`（`Authorization: DPoP` の形の誤り）は 400 で応答する（RFC 9449 §7.1、RFC 6750 §3.1）。
`use_dpop_nonce`（DPoP proof に、保護されたリソースが最近発行した nonce が無い）も 401 で応答する（RFC 9449 §9）。
エラーの情報は、レスポンスの JSON と、リクエストがトークンを提示したスキームのチャレンジ（`WWW-Authenticate`）に入れる（RFC 9449 §7.2）。
`invalid_grant` はトークンエンドポイントだけが返すコード（RFC 6749 §5.2）なので、UserInfo エンドポイントのエラーにしない。
それと DPoP の失敗でないエラーは、そのまま返す。

@spec RFC 9449 §7.1
@spec RFC 9449 §7.2
@spec RFC 9449 §9
@spec RFC 6750 §3.1

## ambiguousUserInfoRequestError

Bearer と DPoP の両方の認証スキームでアクセストークンを送った UserInfo のリクエストへの、400 の `invalid_request` のエラーを返す。

両方とは、`Authorization` に二つのスキームを並べた（二つのフィールドを送った）リクエストと、`Authorization: DPoP` とフォームのボディの `access_token`（Bearer の方法、RFC 6750 §2.2）の両方でトークンを送ったリクエストである。
どちらのスキームで認証しようとしたのか決まらないので、受け付けるどのスキームのチャレンジにも、エラーの情報を入れる（`everyScheme`、RFC 9449 §7.2 Figure 19）。

@spec RFC 9449 §7.2
@spec RFC 6750 §2
