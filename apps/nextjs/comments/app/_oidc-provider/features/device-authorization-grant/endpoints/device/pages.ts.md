## showDeviceVerification

ユーザーコードの入力フォームを HTML で返す（`GET /device`）。

ログインを求めず、何も書き込まない。
クエリの `user_code`（`verification_uri_complete` に付いている）は入力欄に入れるだけで、照合はフォームを送信するまで行わない。
そのため、`verification_uri_complete` を開いただけでは、コードが使われることも、コードがあるかどうかがわかることもない。

@spec RFC 8628 §3.3
@spec RFC 8628 §3.3.1

## submitUserCode

ユーザーコードを照合し、ログインか承認の画面を返す（`POST /device`）。

`submitDeviceUserCode()` が、送られた `user_code` を保留中のレコードと照合し、`respond()` がその結果を画面にする。
一致しなければ、照合に失敗した旨を添えた入力フォームを 400 で返す。
一致すれば、OP のセッションがあれば承認画面を、なければログインフォームを、どちらもこのブラウザに結び付けるバインディング Cookie を付けて返す。

@spec RFC 8628 §3.3

## signInDevice

エンドユーザーをログインさせ、承認画面を返す（`POST /device/login`）。

`submitDeviceLogin()` が、`user_code`、バインディング Cookie、`csrf_token`、認証情報（ユーザー名とパスワード）の順に確かめ、`respond()` がその結果を画面にする。
`user_code` が未知、期限切れ、使用済みのどれかなら、ユーザーコードの入力フォームを 400 で返す。
バインディング Cookie か `csrf_token` がないか一致しなければ、403 の OP のエラーページを返す。
認証情報が誤っていれば残りの試行回数を添えたログインフォームを、上限に達すると 429 のエラーページを返す。
成功すると、デバイスの承認画面を、セッションの Cookie を付けて返す。

@spec RFC 8628 §3.3

## decideDevice

承認か拒否をレコードに記録し、完了画面を返す（`POST /device/approve`）。

`submitDeviceDecision()` が、送られた `user_code` のデバイスについてエンドユーザーの決定（`decision`）を記録し、`respond()` がその結果を画面にする。
承認でも拒否でも、バインディング Cookie を消す Cookie を付けて、デバイスに戻るよう伝える完了画面を返す。
`user_code` が未知、期限切れ、使用済みのどれかなら、ユーザーコードの入力フォームを 400 で返す。
OP のセッションがなければ 401、バインディング Cookie か `csrf_token` がないか一致しなければ 403、承認か拒否の前にレコードが決定済みになっていたときは 400 の OP のエラーページを返す。

@spec RFC 8628 §3.3
