---
title: "セッションにログインしたクライアントを記録する"
description: ブラウザのセッションのストアに、グラントを渡したクライアントの一覧を足し、認可エンドポイントと同意の画面で記録して、ログアウトのエンドポイントがセッションを終えるときに、その一覧を機能の session.ended フックに渡すようにした実装。
status: implemented
focus: [ record, endSession ]
prs: [320]
---

## このページを読む目的

ログアウトの機能が使う土台のうち、通知の宛先になるクライアントを、どこで記録し、どこで読むようにしたかを、コードで確かめるためのページです。
記録は、認可エンドポイントと同意の画面で、クライアントにグラントを渡したときに書きます。
読むのは、ログアウトのエンドポイントがセッションを終えるときで、読んだ一覧を `Feature` の `session.ended` フックで機能に渡します。
計画から変えたところは「判断してほしいこと」に挙げ、変えた理由は「実装」の各手順に書きました。
読んだ後は、渡した一覧へ logout token を送る次のページ、[バックチャネルでログアウトを知らせる](../backchannel-logout/) へ進んでください。

## 判断してほしいこと

この実装方針は、人の合意を待たずに実装しました。
人の確認はまだなので、実装した形について次の点を確かめてください。

- クライアントを記録する関数 `recordLoggedInClient()` を base の `logged-in-clients.ts` に置き、認可エンドポイントの `issue-authorization-code` ステップの 2 か所と、同意の画面の `record-consent` ステップから呼ぶ形でよいか。計画では、インプリシットフローとハイブリッドフローのレスポンスタイプのハンドラからも呼ぶとしていました。実装では、ハンドラが結果を返した後に、`issue-authorization-code` ステップで記録します。ハンドラのファイルから `features/enabled.ts` を読むと、モジュールの読み込みが循環し、ハンドラが定義の前に読まれるからです。
- デバイス認可グラントと CIBA で、トークンを渡したクライアントを記録しない形でよいか。この 2 つのグラントは、承認のときにブラウザのセッションを読みますが、そのセッション ID をトークンに引き継いでいません。この点は 2026-12-15 の問いに含めていないので、選ぶ余地があると考えるなら返してください。
- セッションを終える関数 `endBrowserSession()` を、base の `session-end.ts` に置いた形でよいか。計画では、`rp-initiated-logout` の機能に `end-session.ts` として置くとしていました。import の境界の lint は、機能のファイルが `features/enabled.ts` を読むことを許すので、どちらに置いても lint は通ります。
- 機能の `session.ended` が投げたエラーで、ログアウトを止めない形でよいか。`endBrowserSession()` は機能を一つずつ呼び、投げた機能の分を除いて次の機能を呼び、`console.warn` には機能の ID だけを書きます。計画には、この扱いを書いていませんでした。
- 承認の POST（`approveLogout()`）は、ブラウザにセッションがあったときだけ機能を呼びます。そのため、機能が返す Cookie と iframe の URI は、セッションがあったときだけ結果に加わります。結果の種類と、ログアウトのエンドポイント自身が付ける Cookie は、セッションの有無で変わりません。この違いが出てよいか。

記録をどのストアにどう置くかは、ケース [ログインしたクライアントの記録の置き場所](./client-record-store/) で決めました。
2026-12-15 に会話で問い 5 として尋ね、人が選んだ、基本のストア契約にメソッドを足す案 A のとおりに実装しました。
記録したクライアントへどの場面で知らせるかは、ケース [ログアウトを知らせる場面](./notification-trigger/) で決めました。
同じ日に問い 6 として尋ね、人が選んだ、ログアウトのエンドポイントがセッションを終えたときだけ知らせる案 A のとおりに実装しました。
どちらのケースにも、合意したときの案の説明に無く、実装で決めた点が残っているので、そのページで確かめてください。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「セッションにログインしたクライアントを記録する」です。
手前の「認可リクエストを受け、エンドユーザーを認証する」で、OP はブラウザのセッションを作るか、`session_id` の Cookie から読みます。
この箱は、そのセッションで認可レスポンスを返す前に、グラントを渡したクライアントを、セッション ID をキーにして記録します。
後には「認可レスポンスを返す」が続きます。
この箱は、この対応で足しました。

2 つ目は「セッションを終える」です。
手前では、ヒントがいまのセッションのエンドユーザーを示し、`post_logout_redirect_uri` が登録されたものか送られていないことを確かめたか、エンドユーザーが確認画面で承認しています。
この箱は、以前からセッションを削除していました。
この方針で、削除の前に記録したクライアントを読み、削除の後に機能へ渡すようにしました。
後には、機能が受け持つ「logout token を POST する」と「iframe で開く」が続きます。

前後のページとは、次のようにつながります。

- 前のページは、ブラウザのセッション ID から `sid` を作り、ID Token に入れます。このページは、同じセッション ID をキーにしてクライアントを記録します。ID Token に入れる `sid` を決める `idTokenSidOf()` は、このページの `recordLoggedInClient()` と同じ `logged-in-clients.ts` にあり、同じ条件で動きます：[ID Token に sid を入れる](../session-id/)
- `Feature` の `session` フックと、`ended` が受け取る依存と入力の型（`SessionEndedDependencies`、`SessionEndedInput`）は、機能の分け方のページが示します。このページは、`ended` を読む関数と、`ended` を呼ぶ場所を示します：[CLI で選べるログアウトの機能を分ける](../cli-features/)
- 同じ `processEndSessionRequest()` の、リダイレクト先を決める部分は、確認画面のページが変えました。このページが変えたのは、セッションを削除する部分です：[登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/)
- 次のページは、`session.ended` で受け取ったクライアントへ logout token を送ります：[バックチャネルでログアウトを知らせる](../backchannel-logout/)
- フロントチャネルのページは、`session.ended` でクライアントのログアウトの URI を返し、ログアウトの画面に iframe で並べます：[フロントチャネルでログアウトを知らせる](../frontchannel-logout/)
- セッション管理のページは、`session.ended` で、ブラウザ状態の Cookie を新しい乱数の値で上書きする Cookie を返します：[check_session_iframe と session_state を出す](../session-management/)

## 実装

ストアの契約と 3 つのストアは、ケース [ログインしたクライアントの記録の置き場所](./client-record-store/) で人が選んだ案 A の形です。
`endBrowserSession()` をログアウトのエンドポイントの 2 つのステップからだけ呼ぶ形は、ケース [ログアウトを知らせる場面](./notification-trigger/) で人が選んだ案 A の形です。

Next.js の雛形（`apps/nextjs/src/app/_oidc-provider/`）の同じファイルにも、同じ変更を加えました。
下に引くコードは、Next.js の同じファイルでも、import の拡張子（`.js`）のほかは同じです。

### ストアの契約に、クライアントの追加と一覧を足した

ブラウザのセッションのストアの契約 `BrowserSessionStorage` に 2 つのメソッドを足し、`delete()` の意味を広げました。

```diff lang="ts" title="apps/hono/src/oidc-provider/store.ts（BrowserSessionStorage）"
   get(sessionId: string): Awaitable<BrowserSessionInfo | undefined>;
+  /**
+   * セッションに、ログインしたクライアントを記録する。
+   *
+   * 同じクライアントを二度記録しても、一つとして扱う。
+   * ログアウトのエンドポイントは、セッションを終えるときに、記録したクライアントへのログアウトの通知を機能に任せる。
+   * OP がこのメソッドを呼ぶのは、機能のどれかがブラウザのセッションをクライアントに示すとき（`identifiesSessionsOf()`）だけである。
+   */
+  addClient(sessionId: string, clientId: string): Awaitable<void>;
+  /**
+   * セッションに記録したクライアントの ID を、重複なく返す。
+   *
+   * 順序は決めない（`db/sql` はクライアント ID の順、`db/memory` と `db/kv` は記録した順に返す）。
+   * 記録がないとき（セッションがないときを含む）は、空の配列を返す。
+   */
+  listClients(sessionId: string): Awaitable<string[]>;
+  /**
+   * セッションと、そのセッションに記録したクライアントを削除する。
+   *
+   * 記録したクライアントが要るときは、削除する前に `listClients()` で読む。
+   */
   delete(sessionId: string): Awaitable<void>;
 }
```

記録は、セッション ID ごとに持ちます。
エンドユーザーごとに持たないのは、ログアウトで終わるのが一つのブラウザのセッションで、同じエンドユーザーのほかのセッションは OP に残るからです。
`delete()` で記録も消すのは、ログアウトや `prompt=login` で消したセッションの記録を残さないためです。
そのため、ログアウトのエンドポイントは、記録を `delete()` の前に読みます（下の「セッションを終えるときに、記録したクライアントを機能に渡した」）。

`listClients()` が返す順は、契約では決めていません。
記録した順を使うコードは無く、バックチャネルの機能は RP へ並列に送り、フロントチャネルの機能は iframe を並べるだけだからです。
機能に渡す入力の型 `SessionEndedInput` の `clientIds` の JSDoc は、「in the order they did」（ログインした順）と書いていて、この契約と食い違っていました。
コミット c5dd1a6 で、重複が無く、順が決まっていないと書くように直しました（型は [CLI で選べるログアウトの機能を分ける](../cli-features/) が示しています）。

### 3 つのストアで、セッションごとの一覧を持った

memory のストアは、メモリのデータベースに、セッション ID をキーにした `Map` を足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/db/memory/database.ts（MemoryDatabase と createEmptyDatabase）"
   /** By session id. */
   browserSessions: Map<string, BrowserSessionInfo>;
+  /** The client_ids each browser session logged into, in the order it did, by session id. */
+  browserSessionClients: Map<string, Set<string>>;
@@
     browserSessions: new Map(),
+    browserSessionClients: new Map(),
```

```ts title="apps/hono/src/oidc-provider/db/memory/stores.ts（browserSessionStore の抜粋）"
    // `Set` は加えた順を保ち、同じクライアントを二度加えても一つだけ持つ。
    addClient(sessionId, clientId) {
      const clients = db.browserSessionClients.get(sessionId) ?? new Set<string>();
      clients.add(clientId);
      db.browserSessionClients.set(sessionId, clients);
    },
    listClients(sessionId) {
      return [...(db.browserSessionClients.get(sessionId) ?? [])];
    },
    delete(sessionId) {
      db.browserSessions.delete(sessionId);
      db.browserSessionClients.delete(sessionId);
    },
```

`packages/live-op` は変えていません。
live-op の `watchDatabase()` は、メモリのデータベースの `Map` を名前で選ばずにすべて包むので、足した `browserSessionClients` も、リクエストが読んだレコードを記録する対象に入ります。
live-op の画面でどう見えるかは、確かめていません。

KV のストアは、キーを一つ足し、クライアント ID の配列を JSON で置きました。

```ts title="apps/hono/src/oidc-provider/db/kv/keys.ts（keys と BrowserSessionClientsRecord の抜粋）"
  /**
   * Not in the ER model: the clients a browser session logged into, which the
   * logout endpoint tells when it ends the session (BrowserSessionClientsRecord).
   */
  browserSessionClients: (sessionId: string) => key('browser_session_clients', sessionId),

// …

/** Not in the ER model: the client_ids a browser session logged into, each once, in the order it did. */
export type BrowserSessionClientsRecord = string[];
```

```ts title="apps/hono/src/oidc-provider/db/kv/stores.ts（browserSessionStore の抜粋）"
    // 記録を読み、なければ加えて書き戻す（同意の `recordGrant()` と同じ）。
    // 同じセッションに二つのクライアントが同じ瞬間に記録されると、一方の記録が失われることがある。
    async addClient(sessionId, clientId) {
      const clients = (await read<BrowserSessionClientsRecord>(keys.browserSessionClients(sessionId))) ?? [];
      if (clients.includes(clientId)) return;
      await write(keys.browserSessionClients(sessionId), [...clients, clientId]);
    },
    async listClients(sessionId) {
      return (await read<BrowserSessionClientsRecord>(keys.browserSessionClients(sessionId))) ?? [];
    },
    // セッションを先に消す。
    // 二つ目の削除だけが失敗したときは、セッションはもう消えているが、エラーは呼び出し元へ投げられ、リクエストは失敗する。
    async delete(sessionId) {
      await db.delete(keys.browserSession(sessionId));
      await db.delete(keys.browserSessionClients(sessionId));
    },
```

キーは `oidc:browser_session_clients:<セッション ID>` です。
読んでから書き戻す形は、同意の記録の `recordGrant()`（`ConsentRecord` の `grant_ids`）と同じです。
同時に記録すると一方が失われることは、`db/kv/stores.ts` の先頭のコメントにも、同意の記録と並べて書きました。
有効期間は付けていません。
セッションのレコード（`keys.browserSession`）も、有効期間なしで書いているからです。
このキーの無い、以前の CLI で書いたデータは、記録の無いセッションとして読まれるので、移行は要りません。

SQL のストアは、テーブルを一つ足しました。

```sql title="apps/hono/src/oidc-provider/db/sql/schema.sql（browser_session_clients）"
-- Not in the ER model: the clients a browser session logged into, so the
-- logout endpoint knows whom to tell when it ends the session (OpenID Connect
-- Back-Channel Logout 1.0 §2.3). The store deletes these rows together with
-- the browser_sessions row, without a foreign key, so they go also where
-- SQLite checks no foreign keys.
CREATE TABLE IF NOT EXISTS browser_session_clients (
  session_id TEXT NOT NULL,
  client_id  TEXT NOT NULL,
  PRIMARY KEY (session_id, client_id)
);
```

```ts title="apps/hono/src/oidc-provider/db/sql/stores.ts（browserSessionStore の抜粋）"
    // 記録済みのクライアントは `ON CONFLICT DO NOTHING` で飛ばす（同意のスコープと同じ）。
    async addClient(sessionId, clientId) {
      await db.run({
        sql: 'INSERT INTO browser_session_clients (session_id, client_id) VALUES (?, ?) ON CONFLICT DO NOTHING',
        params: [sessionId, clientId],
      });
    },
    // 記録した順は持たないので、クライアント ID の順に返す。
    async listClients(sessionId) {
      const rows = await db.all<{ client_id: string }>({
        sql: 'SELECT client_id FROM browser_session_clients WHERE session_id = ? ORDER BY client_id',
        params: [sessionId],
      });
      return rows.map((row) => row.client_id);
    },
    // セッションを先に消す。
    // 二つ目の文だけが失敗したときは、セッションはもう消えているが、エラーは呼び出し元へ投げられ、リクエストは失敗する。
    // `browser_session_clients` が無い古いデータベースでは、この文が失敗する。`schema.sql` を実行し直すと作られる。
    async delete(sessionId) {
      await db.run({ sql: 'DELETE FROM browser_sessions WHERE session_id = ?', params: [sessionId] });
      await db.run({ sql: 'DELETE FROM browser_session_clients WHERE session_id = ?', params: [sessionId] });
    },
```

`schema.ts` の `SCHEMA_SQL` にも同じ文を足し、`schema.test.ts` のテーブルの一覧に `browser_session_clients` を足しました。
同じクライアントの二度目の記録は、同意のスコープ（`consent_scopes`）と同じく `ON CONFLICT DO NOTHING` で飛ばします。

`delete()` は、ログアウトの機能を有効にしない OP でも、2 つ目の文で `browser_session_clients` の行を消します。
そのため、このテーブルが加わる前の CLI で作ったデータベースでは、新しい生成コードをデプロイする前に、`schema.sql` を実行し直す必要があります。
実行し直さないと、RP-Initiated Logout のログアウトと、`prompt` に `login` か `select_account` を含む認可リクエストのログインがエラーになります。
このことは、CLI のドキュメント（`docs/library-document/src/content/docs/guides/cli.md` と `packages/cli/README.md`）と、changeset（`.changeset/cli-logout-profiles.md`）に書きました。

3 つのストアとも、`delete()` は先にセッションを消し、後で記録を消します。
SQL のデータベースの契約（`db/sql/database.ts`）にはトランザクションが無いので、KV と SQL では、2 つ目の削除だけが失敗することがあります。
その順なら、失敗したときもセッションはもう消えています。
ただし、エラーは呼び出し元へ投げられるので、そのリクエストは失敗します。

採らなかった形は、次の 2 つです。

- 記録した順を残す列 `seq` を足す形です。この PR の最初のコミットでは、`seq` に、そのセッションの最大の値に 1 を足した値を入れ、`ORDER BY seq` で返していました。レビューで、記録した順を使うコードが無いこと、同時に記録すると同じ値が入りうること、その `INSERT ... SELECT` の文を PostgreSQL で実行して確かめていないことが挙がり、外しました。いまは、ケースに載せた提案と同じ、`session_id` と `client_id` の 2 列のテーブルです。
- `browser_session_clients` から `browser_sessions` へ、外部キーと `ON DELETE CASCADE` で記録を消す形です。スキーマの先頭のコメントのとおり、SQLite は `PRAGMA foreign_keys = ON` のときだけ外部キーを確かめるので、その設定を切ったデータベースでは記録が残ります。2 つの `DELETE` を並べる形なら、どのデータベースでも同じに消えます。

### 認可エンドポイントと同意の画面で、クライアントを記録した

記録するかどうかの判断を一か所にまとめるため、base に新しいファイル `logged-in-clients.ts` を置き、記録する関数を足しました。

```ts title="apps/hono/src/oidc-provider/logged-in-clients.ts（recordLoggedInClient）"
/**
 * ブラウザのセッションに、グラントを渡したクライアントを記録する。
 *
 * 機能のどれかがブラウザのセッションをクライアントに示すとき（`identifiesSessionsOf(features)`）だけ記録する。
 * セッション ID がないとき（`sessionResolver` を差し替え、`sessionId` を返さないときなど）も記録しない。
 * 記録したクライアントには、ログアウトのエンドポイントがセッションを終えたときに、機能がログアウトを知らせる。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.3
 * @spec OIDC Front-Channel Logout 1.0 §3
 */
export async function recordLoggedInClient(
  deps: Pick<ProviderDependencies, 'browserSessionStore'>,
  sessionId: string | undefined,
  clientId: string,
): Promise<void> {
  if (sessionId === undefined || !identifiesSessionsOf(features)) return;
  await deps.browserSessionStore.addClient(sessionId, clientId);
}
```

`session.identifiesSessions` を `true` にする機能は、`backchannel-logout` と `frontchannel-logout` の 2 つです。
`session-management` は、`sid` もクライアントの記録も読まないので、`true` にしていません（[CLI で選べるログアウトの機能を分ける](../cli-features/)）。
そのため、記録が書かれるのは、`backchannel-logout` か `frontchannel-logout` を有効にした OP だけです。
core の `SessionInfo` の `sessionId` は任意のメンバーで、セッション ID を外に出したくない実装は省いてよいと、core の JSDoc に書かれています。
そのため、セッション ID が無いときは、何もせずに戻ります。

認可エンドポイントでは、`issue-authorization-code` ステップの 2 か所から呼びます。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts（issueAuthorizationCodeResponse の抜粋）"
   const responseType = responseTypeHandlerOf(transaction.responseType);
-  if (responseType) return responseType.respond(deps, input);
+  if (responseType) {
+    const outcome = await responseType.respond(deps, {
+      ...input,
+      sid: await idTokenSidOf(session.sessionId),
+      extras: await sessionResponseExtrasOf(session.sessionId, {
+        clientId: transaction.clientId,
+        redirectUri: transaction.redirectUri,
+      }),
+    });
+    await recordLoggedInClient(deps, session.sessionId, transaction.clientId);
+    return outcome;
+  }
@@
     transaction.clientId,
     authCodeData.grantId,
   );
+  // ログアウトのエンドポイントがこのセッションを終えるときに知らせるため、セッションにクライアントを記録する（Back-Channel Logout 1.0 §2.3）。
+  await recordLoggedInClient(deps, session.sessionId, transaction.clientId);
```

1 か所目は、インプリシットフローとハイブリッドフローのレスポンスタイプのハンドラが、画面の要らないリクエスト（`prompt=none`、または以前に同意したエンドユーザーの SSO）にトークンを返したときです。
ハンドラは、発行できないときに投げるので、結果が返ればクライアントにグラントを渡しています。
そこで、ハンドラが結果を返した後に記録します。
2 か所目は、認可コードを発行し、`consentResolver.recordGrant()` でグラントを同意に記録した後です。
ハンドラに渡す `sid` と `extras` は、[ID Token に sid を入れる](../session-id/) と [check_session_iframe と session_state を出す](../session-management/) が示します。

同意の画面では、`record-consent` ステップから呼びます。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/consent/steps/record-consent.ts（recordConsentDecision の抜粋）"
 export async function recordConsentDecision(
-  deps: Pick<ProviderDependencies, 'authSessionStore' | 'consentResolver'>,
+  deps: Pick<ProviderDependencies, 'authSessionStore' | 'consentResolver' | 'browserSessionStore'>,
@@
     transaction.clientId,
     grant.grantId,
   );
+  // ログアウトのエンドポイントがこのセッションを終えるときに知らせるため、セッションにクライアントを記録する（Back-Channel Logout 1.0 §2.3）。
+  await recordLoggedInClient(deps, session.sessionId, transaction.clientId);
   await authSessionStore.delete(transactionId);
 }
```

`session` は、ログインのステップが渡した `AuthSessionInfo` で、そのログインで確立したか再利用したセッションの ID を持ちます。
このステップは、同意の画面で認可コードを発行した後に通るほか、インプリシットフローとハイブリッドフローの同意のステップ（`issue-implicit-response.ts`、`issue-hybrid-response.ts`）も、トークンを発行した後に呼びます。
拒否されたときと、同意のステップがトークンを発行できずにエラーを返したときは、このステップを通らないので、記録しません。

この 3 か所で、ブラウザのフローでクライアントにグラントを渡す 4 つの道（認可エンドポイントの認可コードとトークン、同意の画面の認可コードとトークン）のすべてを覆います。
記録するかどうかは、ID Token を渡したかではなく、そのセッションでグラントを渡したかで決まります。
ログアウトの URI を登録していないクライアントは、記録されても、機能から何も送られません。

計画では、レスポンスタイプのハンドラ（`features/implicit-flow/response-type.ts`、`features/hybrid-flow/response-type.ts`）の中で記録するとしていました。
実装の最初のコミットはその形でしたが、レビューで、モジュールの読み込みが循環することが分かりました。
ハンドラから `logged-in-clients.ts` を経て `features/enabled.ts` を読むと、`enabled.ts` がその機能の `feature.ts` を読み、`feature.ts` がまだ定義されていないハンドラを読みます。
新しいプロセスでハンドラのモジュールを最初に読むと、「Cannot access 'implicitResponseTypeHandler' before initialization」で落ちました。
そこで、ハンドラは記録も `sid` の判断もせず、`issue-authorization-code` ステップが、ハンドラの結果が返った後に記録する形にしました。
ハンドラのモジュールを最初に読んでも、機能の `authorize.responseTypes` にハンドラが入ることは、2 つの `response-type.test.ts` の `Loading` のテストで確かめています。

デバイス認可グラントと CIBA の承認のステップ（`submit-decision.ts`）も `recordGrant()` を呼びますが、記録しません。
どちらも承認のときにブラウザのセッションを読みますが、承認のレコードに入れるのはエンドユーザーと認証の時刻だけで、セッション ID は入れません。
そのため、この 2 つのグラントのクライアントは ID Token で `sid` を受け取らず（[ID Token に sid を入れる](../session-id/)）、知らせても、どのセッションの通知かを照らし合わせられません。

採らなかった形は、ほかに 2 つあります。

- 呼ぶ場所のそれぞれに、`identifiesSessionsOf(features)` と `addClient()` を直接書く形です。機能のフックを読む判断が散り、条件を変えるときに呼ぶ場所をすべて直すことになります。
- トークンエンドポイントで、ID Token を発行するときに記録する形です。インプリシットフローはトークンエンドポイントを通らないので、記録する場所が、トークンエンドポイントと認可エンドポイントに分かれます。

### セッションを終えるときに、記録したクライアントを機能に渡した

ログアウトのエンドポイントは、2 つのステップでセッションを削除しています。
確認なしでログアウトする `processEndSessionRequest()` と、確認画面の承認を受ける `approveLogout()` です。
この 2 か所で同じ手順（記録を読み、セッションを削除し、機能を呼ぶ）を踏むので、関数を一つ置きました。

まず、base の `features/feature.ts` に、機能の `session.ended` を読む関数を足しました。

```ts title="apps/hono/src/oidc-provider/features/feature.ts（sessionEndedOf）"
/**
 * ログアウトのエンドポイントがブラウザのセッションを削除した後に、機能の `session.ended` を呼び、返った値をつないで返す。
 *
 * 機能の順に一つずつ呼び、前の機能が終わってから次の機能を呼ぶ。
 * 返すのは、応答に付ける `Set-Cookie` の値（`cookies`）と、ログアウトの画面が iframe で開く URI（`frontchannelLogoutUris`）で、どちらも機能の順に並べる。
 * どの機能も `ended` を持たなければ、どちらも空の配列を返す。
 * 機能の `ended` が投げたエラーは、そのまま呼び出し側へ投げる。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.3
 * @spec OIDC Front-Channel Logout 1.0 §3
 */
export async function sessionEndedOf(
  features: readonly Feature[],
  deps: SessionEndedDependencies,
  input: SessionEndedInput,
): Promise<{ cookies: string[]; frontchannelLogoutUris: string[] }> {
  const cookies: string[] = [];
  const frontchannelLogoutUris: string[] = [];
  for (const feature of features) {
    const ended = feature.session?.ended;
    if (ended === undefined) continue;
    const result = await ended(deps, input);
    cookies.push(...(result.cookies ?? []));
    frontchannelLogoutUris.push(...(result.frontchannelLogoutUris ?? []));
  }
  return { cookies, frontchannelLogoutUris };
}
```

機能は、機能の順に一つずつ呼びます。
`discoveryOf()` や `responseTypesOf()` と同じく、機能の順に値を並べるためです。
ネットワークを待つのはバックチャネルの機能だけで、その中で RP へ並列に送る形は、[バックチャネルでログアウトを知らせる](../backchannel-logout/) が示します。

`ended` に渡す依存は、計画では `ProviderDependencies` のすべてとしていました。
実装では、フックが読む 4 つの値（設定、登録済みのクライアント、ID Token の署名鍵、外へ送る `fetch`）だけの `SessionEndedDependencies` にし、入力に、ID Token と同じ `sid` を足しました。
この 2 つの型と、変えた理由は、[CLI で選べるログアウトの機能を分ける](../cli-features/) が示します。

次に、セッションを終える関数を、base の新しいファイル `session-end.ts` に置きました。

```ts title="apps/hono/src/oidc-provider/session-end.ts（endBrowserSession）"
/**
 * ブラウザのセッションを削除し、終えたセッションを機能の `session.ended` に渡して、機能が応答に足すものを返す。
 *
 * 削除する前に、セッションのエンドユーザー（`subject`）と、セッションにログインしたクライアント（`listClients()`）を読む。
 * 削除した後に、機能の順に `sessionEndedOf()` を一つずつ呼び、セッション ID、`sid`（`sessionIdClaimOf()`）、エンドユーザー、クライアントを渡す。
 * 返すのは、機能が返した `Set-Cookie` の値と、ログアウトの画面が iframe で開く URI で、どちらも機能の順に並べる。
 *
 * セッション ID がないか空のときは、何も削除せず、機能も呼ばない。
 * ストアにセッションがないとき（期限が切れた、すでにログアウトした）は、セッションの記録を削除するだけで、機能は呼ばない。
 * 終えたセッションのエンドユーザーが分からなければ、機能はログアウトを知らせられないからである。
 *
 * 機能の `session.ended` が投げたエラーは、ログアウトを止めない。
 * セッションはもう削除したので、エラーを投げるとエンドユーザーにはログアウトが失敗したように見えるが、実際にはログアウトしている。
 * そのため、機能の ID だけを `console.warn` に書き、その機能の分を除いて、次の機能を呼ぶ。
 * エラーの内容は、クライアントの URI やトークンを含みうるので書かない。
 *
 * @spec RP-Initiated Logout 1.0 §2
 * @spec OIDC Front-Channel Logout 1.0 §3
 * @spec OIDC Back-Channel Logout 1.0 §2.3
 */
export async function endBrowserSession(
  deps: Pick<ProviderDependencies, 'browserSessionStore'> & SessionEndedDependencies,
  sessionId: string | undefined,
): Promise<EndedBrowserSession> {
  const ended: EndedBrowserSession = { cookies: [], frontchannelLogoutUris: [] };
  if (!sessionId) return ended;
  const session = await deps.browserSessionStore.get(sessionId);
  const clientIds = session === undefined ? [] : await deps.browserSessionStore.listClients(sessionId);
  await deps.browserSessionStore.delete(sessionId);
  if (session === undefined) return ended;

  const input: SessionEndedInput = {
    sessionId,
    sid: await sessionIdClaimOf(sessionId),
    subject: session.subject,
    clientIds,
  };
  // 一つの機能の失敗で、ほかの機能の通知や Cookie を落とさないように、機能ごとに呼ぶ。
  for (const feature of features) {
    try {
      const result = await sessionEndedOf([feature], deps, input);
      ended.cookies.push(...result.cookies);
      ended.frontchannelLogoutUris.push(...result.frontchannelLogoutUris);
    } catch {
      console.warn(`[oidc-provider] the session.ended hook of the feature ${feature.id} failed; the logout went on without it`);
    }
  }
  return ended;
}
```

この関数は、セッションのエンドユーザーと記録したクライアントを、`delete()` の前に読みます。
`delete()` は記録も一緒に消すからです。
ストアにセッションが無いときも `delete()` を呼ぶので、残っていた記録は消えますが、機能は呼びません。
logout token の `sub` に入れるエンドユーザーが分からないからです。
セッション ID が空の文字列のときも、無いときと同じに扱います。

機能を、削除の前ではなく後に呼ぶのは、RP が通知を受けてすぐ OP に `prompt=none` の認可リクエストを送っても、セッションがもう無いようにするためです。

`sessionEndedOf()` は、機能の `ended` が投げたエラーをそのまま投げます。
`endBrowserSession()` は、機能を一つずつ渡してこの関数を呼び、投げた機能の分だけを除きます。
セッションはもう削除しているので、エラーを投げてログアウトのエンドポイントが失敗すると、エンドユーザーには、実際にはログアウトしているのに失敗したように見え、セッションの Cookie も消えません。
バックチャネルの機能は、RP ごとの送信の失敗を自分で捕まえるので、ここで捕まえるのは、それ以外の失敗です。
`console.warn` に機能の ID だけを書くのは、エラーの内容に、クライアントの URI やトークンが入りうるからです。

`session-end.ts` の先頭のコメントは、base に置いた理由を、ログアウトのエンドポイントのステップが `rp-initiated-logout` の機能のコードで、ほかの機能を import できないからだと書いています。
ステップは、`features/enabled.ts` を読む base のこのモジュールを通して、機能に届きます。
計画では、`rp-initiated-logout` の機能に `end-session.ts` として置くとしていました。
import の境界の lint は `features/enabled.ts` を base のファイルとして扱い、機能のファイルがそれを読むことを許します。
CIBA の `create-request.ts` や動的クライアント登録の `validate-metadata.ts` も、`features/enabled.ts` を読んでいます。
そのため、機能に置いても lint は通ります。
どちらに置くかを、「判断してほしいこと」で尋ねています。

2 つのステップは、セッションを削除していた部分を、この関数の呼び出しに置き換えました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（processEndSessionRequest の抜粋）"
 export async function processEndSessionRequest(
-  deps: Pick<ProviderDependencies, 'config' | 'browserSessionStore' | 'jwksProvider' | 'idTokenSigningKeys'>,
+  deps: Pick<
+    ProviderDependencies,
+    'config' | 'browserSessionStore' | 'jwksProvider' | 'idTokenSigningKeys' | 'clientResolver' | 'outboundFetch'
+  >,
   input: EndSessionRequestInput,
 ): Promise<LogoutOutcome> {
@@
   // ストアのセッションを削除し、同時に Cookie も期限切れにする。
-  if (sessionId) {
-    await browserSessionStore.delete(sessionId);
-  }
-  const cookies = [buildClearedSessionCookie()];
+  // 終えたセッションは機能に渡し、機能が返した Cookie とフロントチャネルのログアウトの URI を結果に入れる。
+  const ended = await endBrowserSession(deps, sessionId);
+  const cookies = [buildClearedSessionCookie(), ...ended.cookies];
   if (redirectTo !== null) {
-    return { kind: 'redirect', location: redirectTo, cookies };
+    return { kind: 'redirect', location: redirectTo, cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
   }
-  return { kind: 'completed', cookies };
+  return { kind: 'completed', cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
 }
```

依存の型に足した `clientResolver` は、[登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/) が登録された `post_logout_redirect_uris` を読むためにも使います。
`outboundFetch` は、機能の `ended` に渡すためだけに足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts（approveLogout の抜粋）"
 export async function approveLogout(
-  deps: Pick<ProviderDependencies, 'browserSessionStore'>,
+  deps: Pick<
+    ProviderDependencies,
+    'browserSessionStore' | 'config' | 'clientResolver' | 'idTokenSigningKeys' | 'outboundFetch'
+  >,
   input: LogoutApprovalInput,
 ): Promise<LogoutOutcome> {
-  const browserSessionStore = deps.browserSessionStore;
   const csrfToken = input.csrfToken;
@@
-  // エンドユーザーが明示的に承認した（RP-Initiated Logout 1.0 §2）。
-  // セッションがすでにないときは削除するものがないが、結果はセッションがあるときと変えない。
+  // エンドユーザーが明示的に承認したので、OP はログアウトしなければならない（RP-Initiated Logout 1.0 §2 の MUST）。
+  // セッションがすでにないときは削除するものがないが、結果の種類と Cookie はセッションがあるときと変えない。
   // 結果を変えると、確認の手順からセッションがあったかどうかが分かってしまうためである。
-  const sessionId = parseSessionId(input.cookie);
-  if (sessionId) {
-    await browserSessionStore.delete(sessionId);
-  }
-  const cookies = [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()];
+  // 機能が足すもの（フロントチャネルのログアウトの URI など）は、セッションがあったときだけ入る。
+  // 確認の Cookie とフォームの組を持てるのはこのブラウザだけなので、その違いを見られるのは、そのセッションを持っていたブラウザだけである。
+  const ended = await endBrowserSession(deps, parseSessionId(input.cookie));
+  const cookies = [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie(), ...ended.cookies];
   if (confirmation.redirectTo !== null) {
-    return { kind: 'redirect', location: confirmation.redirectTo, cookies };
+    return { kind: 'redirect', location: confirmation.redirectTo, cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
   }
-  return { kind: 'completed', cookies };
+  return { kind: 'completed', cookies, frontchannelLogoutUris: ended.frontchannelLogoutUris };
 }
```

2 つのステップの依存の型は、計画では `ProviderDependencies` に広げるとしていましたが、`endBrowserSession()` が読む値を足した `Pick` にとどめました。
Hono の `page.tsx` と Next.js の `route.ts` は、依存をまとめて渡しているので、呼び出しは変えていません。

2 つのステップが返す結果には、iframe で開く URI を足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/outcome.ts（LogoutOutcome の抜粋）"
-  /** Logged out; §3: return to the registered post_logout_redirect_uri (state appended). */
-  | { kind: 'redirect'; location: string; cookies: string[] }
-  /** Logged out; no registered redirect applied, so show the completed screen. */
-  | { kind: 'completed'; cookies: string[] };
+  /**
+   * Logged out; §3: return to the registered post_logout_redirect_uri (state
+   * appended). frontchannelLogoutUris: the logout URIs of the clients of the
+   * ended session (OIDC Front-Channel Logout 1.0 §3), to open in iframes
+   * before returning; empty when there is none.
+   */
+  | { kind: 'redirect'; location: string; cookies: string[]; frontchannelLogoutUris: string[] }
+  /**
+   * Logged out; no registered redirect applied, so show the completed screen,
+   * with an iframe for each of frontchannelLogoutUris (as for redirect).
+   */
+  | { kind: 'completed'; cookies: string[]; frontchannelLogoutUris: string[] };
```

`frontchannelLogoutUris` を任意のメンバーにしなかったのは、セッションを終える結果を作る場所が、機能の返した URI を渡し忘れないようにするためです。
フロントチャネルの機能を有効にしない OP では、いつも空の配列です。
URI があるときに、ログアウトの画面に iframe を並べ、開き終えてから戻す形は、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/) が示します。

ステップは、機能の `ended` が終わるのを待ってから結果を返します。
仕様は、`post_logout_redirect_uri` へ戻すのを、RP に知らせ終えた後にすると書いています。

> The post-logout redirection is performed after the OP has finished
> notifying the RPs that logged in with the OP for that End-User that
> they are to log out the End-User.
>
> — OIDC RP-Initiated Logout 1.0 §3

承認の POST は、以前は、ブラウザにセッションがあってもなくても同じ結果を返していました。
いまも、結果の種類と、ログアウトのエンドポイント自身が付ける 2 つの Cookie は、セッションの有無で変わりません。
機能はセッションがあったときだけ呼ぶので、機能が返す Cookie と iframe の URI は、セッションがあったときだけ結果に加わります。
iframe の URI は、記録したクライアントがいるときにしか返せないので、フロントチャネルのログアウトを有効にした OP では、この違いは避けられません。
`approveLogout()` のコメントには、確認の Cookie とフォームの組を持てるのはそのブラウザだけなので、違いを見られるのは、そのセッションを持っていたブラウザだけだと書きました。
セッションが無いときにも機能を呼ぶ形は、logout token の `sub` に入れる値が無いので、採りませんでした。
この違いでよいかを、「判断してほしいこと」で尋ねています。

採らなかった形は、ほかに 1 つあります。

- 2 つのステップに、記録を読み、削除し、機能を呼ぶ手順をそれぞれ書く形です。手順の順（読んでから消す）を、2 か所で守り続けることになります。

### Next.js、地図の変更メモ、テスト

Next.js の雛形には、上のどのファイルにも、`apps/nextjs/src/app/_oidc-provider/` の同じ場所に同じ変更を加えました。
足したファイルは、`_oidc-provider/logged-in-clients.ts` と `_oidc-provider/session-end.ts` です。
ログアウトのルート（`(rp-initiated-logout)/logout/route.ts` と `approve/route.ts`）は、依存をまとめて渡しているので変えていません。

地図の変更メモ `apps/map/changes/logout-profiles.md` には、足した関数と変えた関数ごとに節を書きました。
このページの分は、3 つのストアの `createProviderStores`、`recordLoggedInClient`、`sessionEndedOf`、`endBrowserSession`、`issueAuthorizationCodeResponse`、`recordConsentDecision`、`processEndSessionRequest`、`approveLogout` です。

テストは、次のファイルに足しました。
何を確かめるかは、2 つのケースの「確かめ方」に書きました。

- 3 つのストアの `stores.test.ts` と `schema.test.ts`：Hono と Next.js の両方に足しました。
- `logged-in-clients.test.ts`、`endpoints/authorize/steps/issue-authorization-code.test.ts`、`endpoints/consent/steps/record-consent.test.ts`、インプリシットフローとハイブリッドフローの同意のステップのテスト：記録するときと、記録しないときを確かめます。
- `session-end.test.ts`、`features/feature.test.ts`（Next.js にも）、ログアウトのエンドポイントの 2 つのステップのテスト：機能に渡す値と、機能のエラーでログアウトが止まらないことを確かめます。2 つのステップのテストは、`vi.hoisted` と `vi.mock` で `features/enabled.ts` を差し替え、テストごとに機能を置きます。
- `endpoints/login/pipeline.test.ts`：`prompt=login` と `select_account` で前のセッションを捨てるログインが、機能の `session.ended` を呼ばず、記録したクライアントへ知らせないことを確かめます。計画でログインのテストに足すとしていたもので、実装の後に足しました。

Next.js には、`logged-in-clients.test.ts` と `session-end.test.ts` を置いていません。
2 つのファイルは Hono のファイルと同じ内容なので、変更メモの Next.js の節に、Hono のテストが確かめると書きました。

## 検討事項

この方針の下にあるケースは 2 つです。
1 つ目が記録する側、2 つ目が記録を読んで知らせる側です。

1. [ログインしたクライアントの記録の置き場所](./client-record-store/)：上の「ストアの契約に、クライアントの追加と一覧を足した」と「3 つのストアで、セッションごとの一覧を持った」から出てきた検討です。仕様は、ログインした RP を OP が覚える必要があると書きますが、覚え方は決めていません。ストアの必須のメソッドが増えるかどうかは、ストアを自分で実装している利用者に響きます。5 つの案を比べ、2026-12-15 に会話で問い 5 として尋ね、人が、基本のストア契約に 2 つのメソッドを足す案 A を選びました。そのとおりに実装しました。
2. [ログアウトを知らせる場面](./notification-trigger/)：上の「セッションを終えるときに、記録したクライアントを機能に渡した」で、`endBrowserSession()` をどこから呼ぶかから出てきた検討です。仕様は、OP がエンドユーザーをログアウトさせるときに RP へ知らせると書きますが、`prompt=login` で前のセッションを捨てることがそれにあたるかは書いていません。3 つの案を比べ、2026-12-15 に会話で問い 6 として尋ね、人が、ログアウトのエンドポイントがセッションを終えたときだけ知らせる案 A を選びました。そのとおりに実装しました。

関数の置き場所（`logged-in-clients.ts`、`session-end.ts`）、`ended` に渡す依存、記録を削除の前に読み機能を削除の後に呼ぶ順は、OP の振る舞いを変えないので、ケースにしていません。
理由は、上の「実装」の各手順に書きました。
デバイス認可グラントと CIBA のクライアントを記録しないこと、機能のエラーでログアウトを止めないこと、承認の POST の結果がセッションの有無で変わることは、OP の振る舞いを変えますが、問いに含めていないので、まだケースにしていません。
「判断してほしいこと」で返してもらえれば、ケースにして案を並べます。

## 合意

人の確認はまだです。

## 経緯

- PR #320 で、記録を足し、実装した。
