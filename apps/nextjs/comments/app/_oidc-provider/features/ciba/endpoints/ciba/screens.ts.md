## respond

ステップの結果に応じた画面で応答する。

結果の種類（`kind`）ごとに、次の画面を返す。
- `error`: 結果のステータスコードの OP のエラーページ
- `session_required`: ログインし直すよう求める 401 のエラーページ
- `invalid_decision`: `invalid_request` を示す 400 のエラーページ
- `locked_out`: 試行回数が多すぎることを示す 429 のエラーページ
- `login`: ログインフォーム（結果の Cookie を設定する）
- `invalid_credentials`: エラーと残りの試行回数を添えたログインフォーム
- `pending_requests`: 保留中のリクエストの一覧（結果の Cookie を設定する）
- `completed`: 完了画面

[^1]: ログイントランザクションは削除されているので、このフォームからは再試行できない。

## loginScreen

認証デバイスのログインフォームを HTML で返す。

フォームは、ユーザー名とパスワードを `/ciba/login` に送り、隠しフィールドの `login_transaction_id` と `csrf_token` も一緒に送る。
`params.error` があれば、フォームの上にエラーと、`remainingAttempts` があれば残りの試行回数を表示する。
`cookies`（ログイントランザクションのバインディング Cookie など）は、`Set-Cookie` ヘッダーとして付ける。

## pendingRequestsScreen

保留中のリクエストの一覧を HTML で返す。

`requests` は、ステップが取得した、エンドユーザー宛ての保留中のリクエストである。
スコープは、このエンドユーザーに許可できるものだけに絞られている。
リクエストがなければ、保留中のリクエストがないことだけを表示する。
`cookies` は、`Set-Cookie` ヘッダーとして付ける。

`binding_message` は、承認する前にリクエストを始めたデバイスの表示と見比べられるよう、もう一度表示する（CIBA Core 1.0 §7.1）。
クライアントが送った文字列なので、ほかの値と同じくエスケープする。
拒否のボタンは、承認のボタンと同じ目立ち方で表示する。

@spec CIBA Core 1.0 §7.1

## completedScreen

承認か拒否を記録した後の完了画面を HTML で返す。

エンドユーザーがクライアントを承認したか拒否したかと、このページを閉じてデバイスに戻ってよいことを表示する。
