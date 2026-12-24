## errorPagePath

エラーをクエリに入れたエラー画面のパスを返す。

返すのは OP のエラー画面（`app/oidc-error`）の `/oidc-error?error=…` の形のパスで、`errorDescription` があれば `error_description` も入れる。

## redirectToErrorPage

OP のエラー画面へ 303 でリダイレクトする。

クライアントへ返さずに OP にとどめるエラーに使う。
303 なので、POST のあとでもブラウザはエラー画面を GET で取得する。
URL は `issuer`（設定の `issuer`）の上に組み立て、リクエストの URL は使わない（OIDC Discovery 1.0 §3）。
`cookies` の値は、それぞれ別の `Set-Cookie` ヘッダーになる。
