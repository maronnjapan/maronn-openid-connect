## endSessionByQuery

クエリのログアウトの要求を処理し、その結果で応答する（`GET /logout`）。

`processEndSessionRequest()` が、すぐにログアウトするか確認を求めるかを決め、`respond()` がその結果を、リダイレクト、完了画面、確認画面のどれかにする。

@spec RP-Initiated Logout 1.0 §2

## endSessionByForm

ボディのログアウトの要求を処理し、その結果で応答する（`POST /logout`）。

GET のクエリと同じパラメータが `application/x-www-form-urlencoded` のボディで届く（RP-Initiated Logout 1.0 §2）。
`processEndSessionRequest()` が、すぐにログアウトするか確認を求めるかを決め、`respond()` がその結果を、リダイレクト、完了画面、確認画面のどれかにする。

@spec RP-Initiated Logout 1.0 §2

## approve

確認画面の承認を検証し、セッションを削除する（`POST /logout/approve`）。

`approveLogout()` が、確認の Cookie（`HttpOnly`）のシークレットとフォームの `csrf_token` が一致することを確かめ、`respond()` がその結果で応答する。
一致しなければ、何も削除せずに OP のエラーページを 400 で返す。
一致すれば、セッションの Cookie と確認の Cookie を消し、リダイレクト先があればそこへ 302 でリダイレクトし、なければログアウトの完了画面を返す。
リダイレクト先は、確認画面を表示したときに決めて Cookie に入れたもので、フォームからは受け取らない。

@spec RP-Initiated Logout 1.0 §2
@spec RP-Initiated Logout 1.0 §3
