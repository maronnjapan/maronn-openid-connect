---
'@maronn-openid-connect/cli': minor
---

生成する OP のステップの間に、利用者の関数を差し込めるようにした。

`generate` と `setup` は、`steps.config.ts` と `step-values.ts`（Next.js は `_oidc-provider/` の下）も書く。
`steps.config.ts` のステップの名前の配列に関数を書き、`--update` を付けて生成し直すと、その関数はそのステップの直後に動く。
関数が受け取る値の型は、書いた位置で決まる。関数が応答を返すと、リクエストの処理はそこで終わる。
`routes` にはルートを足せる。

書き換えた `steps.config.ts` は、`--update` でも `--force` でも上書きしない。書き換えたファイルを読むには Node.js 22.13 以上が要る。

- **生成コードの変更**：`AuthorizationOutcome` に種類 `response` を足した。この型を `switch` などで網羅しているコードは、この種類も扱うように直す。
- **生成コードの変更**：ディスカバリーと認可サーバーのメタデータの処理を非同期にした。応答は変わらない。
