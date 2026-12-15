---
'@maronn-openid-connect/cli': minor
---

生成する OP が、ブラウザセッションでログインしたクライアントを記録し、ID トークンに `sid` を入れられるようにした。
ログアウトを RP に知らせる機能（OpenID Connect Front-Channel Logout 1.0、Back-Channel Logout 1.0）が、この 2 つを使う。

- **`storage` に渡す `ProviderStores`**：`store.ts` の `BrowserSessionStorage` に `addClient(sessionId, clientId)` と `listClients(sessionId)` が加わり、機能を有効にしなくても必須になった。`delete(sessionId)` は、`addClient()` で記録したクライアントも一緒に消す。`createApp()` / `applyOidc()` の `storage` に自前のストアを渡している場合（Next.js では `_oidc-provider/provider.ts` の `stores` を書き換えている場合）は、この 2 つを実装する。
- **`--db sql`**：テーブル `browser_session_clients`（`session_id` と `client_id`。主キーはその組）が加わった。ブラウザセッションの `delete()` がこのテーブルの行も消すので、以前の CLI で作ったデータベースでは、新しい生成コードをデプロイする前に `schema.sql` を実行し直す。実行し直さないと、RP-Initiated Logout のログアウトと、`prompt` に `login` か `select_account` を含む認可リクエストのログインがエラーになる。ログアウトを RP に知らせる機能を有効にしていなくても同じである。
- **`--db kv`**：キー `browser_session_clients:<session_id>`（client_id の JSON 配列）が加わった。無いキーは記録の無いセッションとして読まれるので、移行は要らない。
- **ID トークンの `sid`**：ブラウザセッションをクライアントに示す機能（`features/feature.ts` の `session.identifiesSessions`）が有効なときだけ、ID トークンに `sid` が入り、ログインしたクライアントが記録される。`sid` は、`sid:` を前に付けたセッション ID の SHA-256 を base64url で表した値で、セッション ID そのものではない。`offline_access` のリフレッシュトークンで発行し直す ID トークンには入らない。その機能の無い OP では、ID トークンも書き込まれるデータも、これまでと同じである。
- **生成コードの形**：`logged-in-clients.ts` が加わった。`features/feature.ts` に `session` のフック（`identifiesSessions`、`ended`）が加わった。インプリシットフローとハイブリッドフローのトークンを発行する関数（`issueImplicitTokens()`、`issueHybridTokens()`、`issueHybridIdToken()`）の入力と、レスポンスタイプのハンドラの入力（`AuthorizationResponseInput`）に、ID トークンに入れる `sid` が加わった。画面の要らない認可リクエストで、レスポンスタイプのハンドラが応答したときにクライアントを記録するのは、ハンドラではなく `[issue-authorization-code]` のステップである。
