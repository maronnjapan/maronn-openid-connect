## respond

ステップの結果に応じた画面で応答する。

結果の種類（`kind`）ごとに、次の画面を返す。
- `code_entry`: ユーザーコードの入力フォーム
- `invalid_user_code`: 照合に失敗した旨を添えた 400 の入力フォーム
- `error`: 結果のステータスコードの OP のエラーページ
- `session_required`: ログインし直すよう求める 401 のエラーページ
- `locked_out`: 試行回数が多すぎることを示す 429 のエラーページ
- `login`: ログインフォーム（結果の Cookie を設定する）
- `invalid_credentials`: エラーと残りの試行回数を添えたログインフォーム
- `approval`: 承認と拒否の画面（結果の Cookie を設定する）
- `completed`: 完了画面（結果の Cookie を設定する）

[^1]: レコードは拒否の状態になったので、デバイスは次のポーリングで `access_denied` を受け取る。

## verificationScreen

ユーザーコードの入力フォームを HTML で返す。

フォームは、入力された `user_code` を `/device` に送る。
`userCode` は入力欄に入れておく。
`userCode` はクエリか前の送信から来る信頼できない値なので、エスケープしてから埋め込む。
`error` があればフォームの上に表示し、ステータスを 400 にする（なければ 200）。

@spec RFC 8628 §3.3

## invalidUserCodeScreen

入力フォームを、照合に失敗した旨を添えて 400 で返す。

入力欄には `userCode` を残し、失敗の文言には `INVALID_USER_CODE_MESSAGE` を使う。
文言は、未知のコード、期限切れのコード、使用済みのコードのどれでも同じで、理由を示さない。
区別できると、応答そのものからどのコードが存在するかがわかってしまうためである（RFC 8628 §5.1）。

@spec RFC 8628 §5.1

## loginScreen

デバイスフローのログインフォームを HTML で返す。

承認しようとしているデバイスのユーザーコードを表示し、ユーザー名とパスワードを `/device/login` に送るフォームを置く。
フォームは、隠しフィールドの `user_code` と `csrf_token` も一緒に送る。
`params.error` があれば、フォームの上にエラーと、`remainingAttempts` があれば残りの試行回数を表示する。
`cookies`（バインディング Cookie など）は、`Set-Cookie` ヘッダーとして付ける。

## approvalScreen

承認と拒否の画面を HTML で返す。

ユーザーコード、クライアント、要求されたスコープを表示し、承認と拒否のボタンで `decision`、`user_code`、`csrf_token` を `/device/approve` に送る。
`cookies`（バインディング Cookie や OP のセッションの Cookie）は、`Set-Cookie` ヘッダーとして付ける。

ユーザーコードをもう一度表示するのは、エンドユーザーが手元のデバイスの表示と見比べられるようにするためである（RFC 8628 §5.4）。
他人のデバイスを承認するよう誘導される攻撃に対しては、この見比べが唯一の防御になる。

@spec RFC 8628 §5.4

## completedScreen

デバイスに戻るよう伝える完了画面を HTML で返す。

エンドユーザーがクライアントを承認したか拒否したかと、このページを閉じてデバイスに戻ってよいことを表示する。
`cookies`（バインディング Cookie を消す Cookie）は、`Set-Cookie` ヘッダーとして付ける。
