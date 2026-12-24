## verificationFailure

検証の失敗を、エラーページに出す結果に変えて返す。

`CibaVerificationError`（ログイントランザクションか認証リクエストの検証の失敗）なら、そのメッセージとステータスコード（403）を持つ `error` の結果を返す。
それ以外のエラーは、そのまま投げ直す。

## remainingSeconds

有効期限（`expiresAt`）までの残りの秒数を返す。

1 秒未満の端数は切り上げ、期限を過ぎていれば 0 を返す。
保留中のリクエストの残り時間の表示と、バインディング Cookie の `Max-Age` に使う。

## listPendingRequests

保留中のリクエストを、新しい CSRF トークン付きで返す。

`subject` 宛ての保留中のリクエストをストアから取得し、レコードごとに CSRF トークンを作り直して保存したうえで、承認画面に出す形（`CibaPendingRequest`）にして返す。
スコープは、`resolveGrantableScopes()`（`scopes.ts`）でこのエンドユーザーに許可できるものだけに絞る。
CSRF トークンを渡すのはこの一覧だけで、一覧を返すのは OP のセッションがあるとき（ログインした直後を含む）だけである。
