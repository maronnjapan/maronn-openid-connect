---
'@maronn-openid-connect/cli': minor
---

生成する OP のステップの間に、利用者の関数を差し込めるようにした。

`generate` と `setup` は、`steps.config.ts` と `step-values.ts`（Next.js は `_oidc-provider/` の下）も書く。
`steps.config.ts` のステップの名前の配列に関数を書き、`--update` を付けて生成し直すと、その関数はそのステップの直後に動く。
`/token` などのエンドポイントだけでなく、`/login`、`/consent`、`/logout`、`/device`、`/ciba`、`/session/check` の画面にも差し込める。
関数が受け取る値の型は、書いた位置で決まる。
関数が返した値は、同じリクエストで後に動く関数が `results` として受け取る。
応答を返せるのは `{ run, canRespond: true }` と書いた関数だけで、`status` を持つオブジェクトを返すと、リクエストの処理はそこで終わる。
`routes` にはルートを足せる。
関数は条件なしで並べ、条件は関数の中で調べる。`条件 ? [denyClosed] : []` のように条件で選ぶ配列やルートは、生成のときに条件が成り立たないと呼び出しが入らないので、何も書き込まずにエラーで止まる。

書き換えた `steps.config.ts` は、`--update` でも `--force` でも上書きしない。書き換えたファイルを読むには Node.js 22.13 以上が要る。

- **生成コードの変更**：`AuthorizationOutcome`、`LoginOutcome`、`ConsentOutcome`、`GoogleLoginOutcome` に種類 `response` を足し、`prepareLogin()` と `prepareConsent()` もこの種類を返せるようにした。これらの結果を `switch` などで網羅しているコードは、この種類も扱うように直す。
- **生成コードの変更**：ディスカバリー、認可サーバーのメタデータ、`check_session_iframe` のページの処理を非同期にした。応答は変わらない。
- **生成コードの変更（Next.js）**：`login/answer/route.ts` と `consent/answer/route.ts` を足した。関数が画面の代わりに返した応答を送るためのルートである。`ProviderPage` の `render` は、画面のほかに、移す先（`PageRedirect`）も返す。`handlePage()` は、そのとき `status` を 307 にし、`screen` の代わりに `redirectTo` を返す。`nextjs.ts` をほかのフレームワークのために書き直しているコードは、307 も扱うように直す。
- **生成コードの変更**：`toResponse()` は、`headers` の `Set-Cookie` を `cookies` に移す。`GET /device` の処理をステップ `prepare-user-code-form` にした。応答は変わらない。
