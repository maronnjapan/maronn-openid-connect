## buildLogoutConfirmationCookie

ログアウトの確認の `Set-Cookie` の値を組み立てて返す。

Cookie の値は、フォームの CSRF 用のシークレットと、確認画面を出すときに決めたリダイレクト先の URL を base64url にしたものを、`.` でつないだものである。
リダイレクト先がなければ、`.` のあとを空にする。
属性には `HttpOnly`、`Secure`、`SameSite=Lax`、`Path=/`、`Max-Age=600` を付ける。

## buildClearedLogoutConfirmationCookie

確認の Cookie を消す `Set-Cookie` の値を返す。

`POST /logout/approve` で確認を使い終えたときに付ける。
値を空にし、`Max-Age=0` で期限切れにする。

## parseLogoutConfirmation

確認の Cookie からシークレットとリダイレクト先を返す。

Cookie がないとき、または形式が少しでも崩れているときは `null` を返す。
`POST /logout/approve` は `null` を受け取ると、何も削除せずに 400 で応答する。
Cookie のリダイレクト先の部分が空なら、`redirectTo` を `null` にして返す。
