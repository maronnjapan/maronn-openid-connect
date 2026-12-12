---
'@maronn-openid-connect/cli': minor
---

実験的な機能 `wag-draft-02` を追加した。
Workload Authorization Grant（draft-carleton-workload-authz-grant-02、IETF の個人ドラフトの第 2 版）の、認可サーバーの役割である。
`--enable wag-draft-02` で生成すると、トークンエンドポイントが `jwt-bearer` グラントで、登録した Workload Identity Provider が署名したアサーション（`typ: oauth-wag+jwt`）を、その Agent のアクセストークンに引き換える。

- 既定では無効で、`--enable wag-draft-02` を付けない生成物のコードは変わらない。`.maronn-openid-connect.json` の `features` に `"wagDraft02": false` が加わる。
- 生成されるのは `features/wag-draft-02/`（Next.js は `_oidc-provider/features/wag-draft-02/`）の `feature.ts`、`config.ts`、`redemption.ts`、`steps/dispatch-wag-draft-02.ts`、`steps/dispatch-authenticated-wag-draft-02.ts` と、トークンエンドポイントのパイプラインの二つのブロックである。`[dispatch-wag-draft-02]` は `[parse-request]` の直後、クライアントの認証より前にあり、クライアントの資格情報を送らないリクエストに応答する。`[dispatch-authenticated-wag-draft-02]` はクライアントの認証のすぐ後にあり、資格情報を送って認証を通ったリクエストに応答する。
- `@maronn-openid-connect/experimental` の `wag-draft-02` の subpath を持つ版が要る。
- 信頼する Workload Identity Provider は `wagDraft02Config.registrations` に足す。既定は空で、足すまではどのアサーションも `invalid_grant` で拒否する。
- `id-jag` と併用できる。どちらも `jwt-bearer` グラントを使うので、アサーションの `typ` で振り分ける。
- 版を取り違えないよう、feature-id、設定、関数の名前はすべて `wag-draft-02`（`wagDraft02`）で始まる。ドラフトが改版されたら、別の名前の機能として追加する。

feature-id を設定のキーに直す変換（`featureKeyOf`）が、ハイフンの後ろの数字も読むようになった（`wag-draft-02` は `wagDraft02`）。これまでの feature-id の変換結果は変わらない。
