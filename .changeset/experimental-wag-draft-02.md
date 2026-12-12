---
'@maronn-openid-connect/experimental': patch
---

`@maronn-openid-connect/experimental/wag-draft-02` を追加した。
Workload Authorization Grant（draft-carleton-workload-authz-grant-02、IETF の個人ドラフトの第 2 版）の、認可サーバーの役割の検証である。
CLI の `--enable wag-draft-02` が生成するトークンエンドポイントのステップが使う。

- アサーションの検証を、一つずつ呼べる関数に分けて公開する。リクエストの解析（`parseWagDraft02Params`）、アサーションの復号と `typ` の確認（`decodeWagDraft02Assertion`）、登録の一覧の検査と照合（`validateWagDraft02Registrations`、`matchWagDraft02Registration`）、署名の検証（`verifyWagDraft02Signature`）、クレームの検証（`validateWagDraft02Claims`）、リソース・スコープ・有効期間の決定（`resolveWagDraft02Resource`、`resolveWagDraft02Scope`、`resolveWagDraft02ExpiresIn`）、Agent を表す値（`wagDraft02AgentSubject`）である。
- エラーは `WagDraft02Error` で、エラーコードと、対処すべき側（認可サーバーの管理者か、プラットフォームか）を持つ。`errorDescription` は対処すべき側で始まる。
- 持つのは認可サーバーの役割だけである。Workload Authorization Grant の発行（Workload Identity Provider の役割）と、リソースサーバーの役割は持たない。
- 版を取り違えないよう、公開する名前はすべて `wag-draft-02`（`WagDraft02` / `WAG_DRAFT_02`）を含む。ドラフトが改版されたら、別の入口として追加する。
