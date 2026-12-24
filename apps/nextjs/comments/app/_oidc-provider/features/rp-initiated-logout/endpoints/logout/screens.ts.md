## respond

ログアウトの結果を HTTP レスポンスにして返す。

結果の種類ごとに、次のように応答する。
- `invalid_confirmation`: OP のエラーページを 400 で返す。
- `confirmation`: 確認画面を、結果の Cookie を付けて返す。
- `redirect`: 結果の `location` へ、結果の Cookie を付けて 302 でリダイレクトする。
- `completed`: 完了画面を、結果の Cookie を付けて返す。

`redirect` と `completed` の結果にフロントチャネルのログアウトの URI があるときは、代わりに、その URI を iframe で開く画面（`logoutNotificationScreen()`）を、結果の Cookie を付けて 200 で返す。
`redirect` なら、その画面がスクリプトで `location` へ移る。
ただし、`location` のスキームが `javascript:` などの危険なものなら、画面は `location` へ移らず、完了画面と同じ文言を出す（`scriptRedirectTargetOf()`）。

[^1]: 偽造された、リプレイされた、または期限切れの確認であり、何も削除していない。ブラウザに見せる画面なので、OAuth のエラーの JSON ではなくエラーページで応答する。
[^2]: RP のログアウトの URI を iframe で開き、読み終えてから戻す（RP-Initiated Logout 1.0 §3 は、RP に知らせ終えてから戻すとしている）。302 で戻すと、ブラウザは iframe を読み込まないまま RP へ移る。危険なスキームの戻り先は、スクリプトとリンクに置かない（OP のオリジンでスクリプトが動くため）。
[^3]: 登録済みの `post_logout_redirect_uri` へリダイレクトする（RP-Initiated Logout 1.0 §3）。`state` はすでに付いている。

## confirmationScreen

ログアウトの確認画面の HTML を、Cookie を付けて返す。

現在のセッションのエンドユーザーを示す有効な `id_token_hint` がないときに出す画面で、そのときの確認は必須である（RP-Initiated Logout 1.0 §2 の MUST）。
送られた `post_logout_redirect_uri` をクライアントが登録していないときは、ヒントが現在のセッションのエンドユーザーを示していても、この画面を出す（RP-Initiated Logout 1.0 §4 が OP に任せた、ログアウトするかを尋ねる形）。
この経路では、承認の後はリダイレクトせずに完了画面を出す。
OP からログアウトするかを尋ねる決まった文言と、`csrf_token` を `/logout/approve` へ POST するログアウトのボタンを表示する。

文言は、どの経路（ヒントがない、無効なヒントや期限切れのヒント、ほかのユーザーのセッション、セッションがない、送られた `post_logout_redirect_uri` をクライアントが登録していない）でこの画面に来ても同じである。
文言を変えると、画面からセッションの状態や、すぐにログアウトしなかった理由が分かってしまうためである。

## completedScreen

ログアウトの完了画面の HTML を、Cookie を付けて返す。

ログアウトしたことと、ページを閉じてよいことを決まった文言で伝え、エンドユーザーやクライアントの識別子は表示しない。
文言は、実際に何かを削除したかどうかによって変えない。
変えると、画面からセッションがあったかどうかが分かってしまうためである。

## logoutNotificationScreen

RP のログアウトの URI を見えない iframe で開く画面の HTML を、Cookie を付けて返す。

URI ごとに `hidden` の iframe を一つ置く。
`redirectTo` があれば、ウィンドウの `load`（iframe を読み終えた後）か 5 秒後の早いほうで、スクリプトがそこへ移る（`postLogoutRedirectScript()`）。
スクリプトが動かないブラウザのために、`noscript` の中に `redirectTo` へのリンクを置く。
`redirectTo` がなければ、完了画面と同じ文言を出し、iframe を並べる。
URI と `redirectTo` は `escapeHtml()` でエスケープして属性に置くので、URI の文字で HTML が壊れない。
送信のボタンは置かない。
Hono の雛形の `views.tsx` の `defaultLogoutNotificationPage()` と同じ画面である。

レスポンスには `Referrer-Policy: no-referrer` を付ける。
この画面の URL は `/logout?id_token_hint=...` のことがあり、ブラウザの既定のポリシーによっては、iframe で開くほかの RP の URI や戻り先へ、その URL が `Referer` で送られてしまう。
Hono の雛形の `renderLogoutNotificationPage()` も同じヘッダーを付ける。

@spec OIDC Front-Channel Logout 1.0 §3
@spec RP-Initiated Logout 1.0 §3
