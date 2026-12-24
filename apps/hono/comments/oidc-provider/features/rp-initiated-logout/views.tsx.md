## defaultLogoutConfirmationPage

ログアウトの確認画面を描画する。

OP からログアウトするかを尋ねる決まった文言と、`csrf_token` を `/logout/approve` へ POST するログアウトのボタンを表示する。
文言は、どの経路（ヒントがない、無効なヒントや期限切れのヒント、ほかのユーザーのセッション、セッションがない、送られた `post_logout_redirect_uri` をクライアントが登録していない）でこの画面に来ても同じである。
登録していない `post_logout_redirect_uri` の経路では、ヒントが現在のセッションのエンドユーザーを示していても、この画面を出し（RP-Initiated Logout 1.0 §4 が OP に任せた、ログアウトするかを尋ねる形）、承認の後はリダイレクトせずに完了画面を出す。

@spec RP-Initiated Logout 1.0 §2
@spec RP-Initiated Logout 1.0 §4

## defaultLogoutCompletedPage

ログアウトの完了画面を描画する。

ログアウトしたことと、ページを閉じてよいことを決まった文言で伝え、エンドユーザーもクライアントも示さない。

## defaultLogoutNotificationPage

RP のログアウトの URI を見えない iframe で開く画面を描画する。

URI ごとに `hidden` の iframe を一つ置く。
`redirectTo` があれば、ウィンドウの `load`（iframe を読み終えた後）か 5 秒後の早いほうで、スクリプトがそこへ移る（`postLogoutRedirectScript()`）。
スクリプトが動かないブラウザのために、`noscript` の中に `redirectTo` へのリンクを置く。
`redirectTo` がなければ、完了画面と同じ文言を出し、iframe を並べる。
URI と `redirectTo` は hono/jsx が属性の値としてエスケープするので、URI の文字で HTML が壊れない。
送信のボタンは置かない。

@spec OIDC Front-Channel Logout 1.0 §3
@spec RP-Initiated Logout 1.0 §3

## logoutViews

このリクエストで使うログアウトの画面のビューを返す。

確認画面（`logoutConfirmationPage`）、完了画面（`logoutCompletedPage`）、RP のログアウトの URI を開く画面（`logoutNotificationPage`）のそれぞれについて、アプリが `views` オプションで差し替えたビューがあればそれを、なければ既定のビューを返す。
