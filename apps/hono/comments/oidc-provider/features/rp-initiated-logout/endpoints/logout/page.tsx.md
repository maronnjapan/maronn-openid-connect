## renderLogoutConfirmationPage

ログアウトの確認画面の HTML を返す。

現在のセッションのエンドユーザーを示す有効な `id_token_hint` がないときに出す画面で、そのときの確認は必須である（RP-Initiated Logout 1.0 §2 の MUST）。
送られた `post_logout_redirect_uri` をクライアントが登録していないときは、ヒントが現在のセッションのエンドユーザーを示していても、この画面を出す（RP-Initiated Logout 1.0 §4 が OP に任せた、ログアウトするかを尋ねる形）。
この経路では、承認の後はリダイレクトせずに完了画面を出す。
ビューは `logoutViews()` で選ぶので、アプリが差し替えたビューがあればそれを使う。

## renderLogoutCompletedPage

ログアウトの完了画面の HTML を返す。

ビューは `logoutViews()` で選ぶので、アプリが差し替えたビューがあればそれを使う。

## renderLogoutNotificationPage

RP のログアウトの URI を iframe で開く画面の HTML を返す。

終えたセッションのクライアントが、フロントチャネルのログアウトの URI を登録していたときに、リダイレクトや完了画面の代わりに出す画面である（OIDC Front-Channel Logout 1.0 §3）。
ビューは `logoutViews()` で選ぶので、アプリが差し替えたビューがあればそれを使う。

レスポンスには `Referrer-Policy: no-referrer` を付ける。
この画面の URL は `/logout?id_token_hint=...` のことがあり、ブラウザの既定のポリシーによっては、iframe で開くほかの RP の URI や戻り先へ、その URL が `Referer` で送られてしまう。
ヘッダーで付けるので、アプリが差し替えたビューでも送られない。

@spec OIDC Front-Channel Logout 1.0 §3

## respond

ログアウトの結果を HTTP レスポンスにして返す。

結果の種類ごとに、次のように応答する。
- `invalid_confirmation`: OP のエラーページを 400 で返す。
- `confirmation`: 確認画面を、結果の Cookie を付けて返す。
- `redirect`: 結果の `location` へ、結果の Cookie を付けて 302 でリダイレクトする。
- `completed`: 完了画面を、結果の Cookie を付けて返す。

`redirect` と `completed` の結果にフロントチャネルのログアウトの URI があるときは、代わりに、その URI を iframe で開く画面を、結果の Cookie を付けて 200 で返す。
`redirect` なら、その画面がスクリプトで `location` へ移る。
ただし、`location` のスキームが `javascript:` などの危険なものなら、画面は `location` へ移らず、完了画面と同じ文言を出す（`scriptRedirectTargetOf()`）。

[^1]: 偽造された、リプレイされた、または期限切れの確認であり、何も削除していない。ブラウザに見せる画面なので、OAuth のエラーの JSON ではなくエラーページで応答する。
[^2]: RP のログアウトの URI を iframe で開き、読み終えてから戻す（RP-Initiated Logout 1.0 §3 は、RP に知らせ終えてから戻すとしている）。302 で戻すと、ブラウザは iframe を読み込まないまま RP へ移る。危険なスキームの戻り先は、スクリプトとリンクに置かない（OP のオリジンでスクリプトが動くため）。
[^3]: 登録済みの `post_logout_redirect_uri` へリダイレクトする（RP-Initiated Logout 1.0 §3）。`state` はすでに付いている。

## endSessionByQuery

クエリのログアウトリクエストを処理し、次の画面で応答する（`GET /logout`）。

## endSessionByForm

フォームのログアウトリクエストを処理し、次の画面で応答する（`POST /logout`）。

## approve

確認画面で承認されたログアウトを行い、次の画面で応答する（`POST /logout/approve`）。
