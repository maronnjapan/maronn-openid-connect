---
'@maronn-openid-connect/cli': patch
---

生成コードの共有ファイル（`client-display.ts`、`config.ts`、`db/` の `clients.ts`・`schema.ts`・`schema.sql`・メモリのデータベース、`features/` の `client-credentials`・`refresh-token`・`request-object` の `config.ts`）の説明を、Hono、Express、Fastify と Next.js で同じ文にそろえる。片方のフレームワークにしかない場所は、両方の縁を並べて書く（`app.ts` の `createApp()` / `applyOidc()` と、Next.js の `provider.ts`）。

- Next.js の生成コード（`--db` を付けないとき）の `_oidc-provider/db/database.ts` の `createDatabase()` は、Hono と同じく、使わない引数を一つ受け取れるようになる。呼び方は変わらない。
- `registerClient()` の例から、Hono の出力だけに当てはまる説明（`createDatabase(c)` で呼ぶ場合）を消し、Hono、Express、Fastify の `db/index.ts`（`--db sql` と `--db kv`）の `createDatabase()` の説明に移す。Next.js の `db/index.ts` の冒頭には、クライアントと利用者を登録するのは `instrumentation.ts` の `register()` であること（`instrumentation.ts` は CLI が生成しないので、自分で書く）を書く。
