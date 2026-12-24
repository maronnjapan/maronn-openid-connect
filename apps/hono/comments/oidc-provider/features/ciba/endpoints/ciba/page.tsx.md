## renderCibaLoginPage

認証デバイスのログインフォームを HTML で返す。

ビューは `cibaViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。

## renderCibaPendingRequestsPage

保留中のリクエストの承認画面を HTML で返す。

ビューは `cibaViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
ビューには、リクエストごとの `binding_message` も渡す（CIBA Core 1.0 §7.1）。

@spec CIBA Core 1.0 §7.1

## renderCibaCompletedPage

承認か拒否を記録した後の完了画面を HTML で返す。

ビューは `cibaViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。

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

## showCibaDevice

保留中の一覧か、ログインフォームを返す（`GET /ciba`）。

OP のセッションがあれば、そのユーザー宛ての保留中のリクエストの一覧を返す。
セッションがなければ、ログインフォームを、このブラウザに結び付けるバインディング Cookie を付けて返す。

## signInCiba

送られたログインフォームで認証し、保留中の一覧で応答する（`POST /ciba/login`）。

## decideCiba

送られた承認か拒否を記録し、完了画面で応答する（`POST /ciba/approve`）。
