## submitDeviceUserCode

ユーザーコードを照合し、ログインか承認の結果を返す。

`POST /device` の処理である。
ストアは依存（`deps`）から、フォームの `user_code` と `Cookie` ヘッダーの値は `input`（request.ts の `deviceUserCodeSubmissionOf()`）から受け取る。
`input.userCode` が保留中のレコードに一致しなければ、`invalid_user_code` の結果を返す。
一致すれば、バインディングの秘密の値と CSRF トークンを作り直してレコードに保存し、秘密の値をバインディング Cookie にしてこのブラウザに渡す。
`input.cookie` が指す OP のセッションがあれば承認画面（`approval`）の結果を、なければログインフォーム（`login`）の結果を、どちらもバインディング Cookie を付けて返す。

バインディング Cookie を作るのはこのステップだけなので、`csrf_token` を最初に渡すのもこのステップである。
後のステップ（ログインと承認）は、どれもこの Cookie を求める。

@spec RFC 8628 §3.3

[^1]: バインディングの秘密の値と CSRF トークンを、まとめて作り直す。別のブラウザが同じ `user_code` を送信すると、バインディングはそのブラウザに移る（最後に送信したものが勝つ）。識別子を他人と共有できる設計のフローでは、避けられない性質である。
