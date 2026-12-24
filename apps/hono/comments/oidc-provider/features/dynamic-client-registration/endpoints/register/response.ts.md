## registrationResponseOf

登録エンドポイントのレスポンスを、キャッシュを禁じたレスポンスの記述にして返す。

`Cache-Control: no-store` と `Pragma: no-cache` に加えて、レスポンスのヘッダーを付ける。
`body` が `null` のレスポンス（初期アクセストークンを拒否した 401）は、ボディのない記述にする。

@spec RFC 7591 §3.2.1
@spec RFC 7591 §3.2.2
