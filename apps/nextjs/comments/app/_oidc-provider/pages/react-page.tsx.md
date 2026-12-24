## ProviderPage.render

Renders the page for one request. It returns undefined when this browser
is not in the middle of an authorization request, and a PageRedirect when
a function of steps.config.ts answered in place of the screen.

## redirectFromPage

画面の代わりに、同じクエリを付けた `path` へ移すことを表す値を返す。

`steps.config.ts` の関数が、画面の代わりに応答を返したときに使う。
ページは画面を描くだけで、ステータスもヘッダーも本文も決められないので、応答を送るのは `path` のルートである。

## pageUrl

リクエストのクエリを付けた、`path` の URL を返す。

URL は `issuer`（設定の `issuer`）の上に組み立て、リクエストの URL は使わない（OIDC Discovery 1.0 §3）。

## renderPage

画面を描画し、ステータスコードと一緒に返す。

このブラウザに見せる画面がなければ、画面のない 404 を返す。
署名鍵を使えないとき（`input` が `undefined` のとき）は、OP のほかのエンドポイントも処理を止めるので、ページを描画せずに、`server_error` のエラー画面を 503 で返す。

## isPageRedirect

ページの結果が、画面ではなく移す先かを返す。
