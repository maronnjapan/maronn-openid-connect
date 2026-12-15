---
title: "セッションにログインしたクライアントを記録する"
description: ブラウザのセッションごとに、トークンを渡したクライアントをストアに記録し、ログアウトのエンドポイントがセッションを終えるときに、その一覧を機能の session.ended フックに渡して通知を任せる計画。
status: proposed
focus: [record, endSession]
---

## このページを読む目的

3 つの機能が共通して使う土台のうち、通知の宛先になるクライアントを、どこで記録し、どこで読むかをコードで確かめるためのページです。
記録は、認可エンドポイントと同意の画面で、クライアントにトークンを渡すときに書きます。
読むのは、ログアウトのエンドポイントがセッションを終えるときで、読んだ一覧を `Feature` の `session.ended` フックで機能に渡します。
読んだ後は、渡した一覧へ logout token を送る次のページ、[バックチャネルでログアウトを知らせる](../backchannel-logout/) へ進んでください。

## 判断してほしいこと

- クライアントを記録する関数 `recordLoggedInClient()` を base の新しいファイル `logged-in-clients.ts` に置き、いま `recordGrant()` を呼んでいる 4 か所から呼ぶ形でよいか。
- デバイス認可グラントと CIBA で、トークンを渡したクライアントを記録しない計画でよいか。この 2 つのグラントは、承認のときにブラウザのセッションを読みますが、そのセッション ID をトークンに引き継いでいません。この点は 2026-12-15 の問いに含めていないので、選ぶ余地があると考えるなら返してください。
- セッションを終える処理を `rp-initiated-logout` の機能の関数 `endBrowserSession()` にまとめ、記録をセッションの削除の前に読み、機能の `session.ended` を削除の後に呼ぶ形でよいか。
- `session.ended` に渡す依存を、`ProviderDependencies` の一部に絞らず、すべて渡す形でよいか。
- 承認の POST（`approveLogout()`）は、いま、ブラウザにセッションがあってもなくても同じ結果を返します。この計画では、セッションがあり、機能が Cookie や iframe の URI を返したときだけ、それが結果に加わります。この違いが出てよいか。

記録をどのストアにどう置くかは、ケース [ログインしたクライアントの記録の置き場所](./client-record-store/) で選んでください（問い 5）。
記録したクライアントへどの場面で知らせるかは、ケース [ログアウトを知らせる場面](./notification-trigger/) で選んでください（問い 6）。
どちらも 2026-12-15 に会話で尋ね、答えはまだです。
このページの「実装」は、どちらのケースも推す案 A の形で書いています。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「セッションにログインしたクライアントを記録する」です。
手前の「認可リクエストを受け、エンドユーザーを認証する」で、OP はブラウザのセッションを作るか、`session_id` の Cookie から読みます。
この箱は、そのセッションで認可レスポンスを返す前に、トークンを渡すクライアントを、セッション ID をキーにして記録します。
後には「認可レスポンスを返す」が続きます。
この箱は、この対応で足します。

2 つ目は「セッションを終える」です。
手前では、ヒントがいまのセッションのエンドユーザーを示し、`post_logout_redirect_uri` が登録されたものか送られていないことを確かめたか、エンドユーザーが確認画面で承認しています。
この箱は、いまもセッションを削除しています。
この計画では、削除の前に記録したクライアントを読み、削除の後に機能へ渡します。
後には、機能が受け持つ「logout token を POST する」と「iframe で開く」が続きます。

前後のページとは、次のようにつながります。

- 前のページは、ブラウザのセッション ID から `sid` を作り、ID Token に入れる方法を決めます。このページは、同じセッション ID をキーにしてクライアントを記録します。機能は、`session.ended` で受け取ったセッション ID から、そのページの `sessionIdClaimOf()` で通知の `sid` を作ります：[ID Token に sid を入れる](../session-id/)
- `session` フックと、記録するかどうかを決める `identifiesSessionsOf()` は、`features/feature.ts` に足すものとして、機能の分け方のページが決めます。このページは、そのフックの `ended` を読む関数と、`ended` の呼び方を決めます：[CLI で選べるログアウトの機能を分ける](../cli-features/)
- 同じ `processEndSessionRequest()` の、リダイレクト先を決める部分は、確認画面のページが変えます。このページが変えるのは、セッションを削除する部分です：[登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/)
- 次のページは、`session.ended` で受け取ったクライアントへ logout token を送ります：[バックチャネルでログアウトを知らせる](../backchannel-logout/)
- フロントチャネルのページは、`session.ended` でクライアントのログアウトの URI を返し、ログアウトの画面に iframe で並べます：[フロントチャネルでログアウトを知らせる](../frontchannel-logout/)
- セッション管理のページは、`session.ended` で、ブラウザ状態の Cookie を消す Cookie を返します：[check_session_iframe と session_state を出す](../session-management/)

## 実装

まだ実装していません。
以下は、実装の前の計画です。

ストアの契約とストアの実装は、ケース [ログインしたクライアントの記録の置き場所](./client-record-store/) で推す案 A の形です。
ほかの案が選ばれたら、最初の 2 つの手順が変わります。
たとえば、別のストアを足す案 D では、ストアの名前と `ProviderStores` が変わり、Cookie に置く案 E では、ストアの代わりに Cookie を読み書きする関数を足します。
`endBrowserSession()` をログアウトのエンドポイントからだけ呼ぶ形は、ケース [ログアウトを知らせる場面](./notification-trigger/) で推す案 A の形です。
`prompt=login` でも知らせる案 B が選ばれたら、ログインのステップ `discardSessionForFreshLogin()` からも、セッションを終えて機能を呼ぶことになります。

Next.js の雛形（`apps/nextjs/src/app/_oidc-provider/`）の同じファイルにも、同じ変更を加えます。
`store.ts` は、いま、import の拡張子（`.js`）のほかは Hono のファイルと同じです。

### ストアの契約に、クライアントの追加と一覧を足す

ブラウザのセッションのストアの契約 `BrowserSessionStorage` に、2 つのメソッドを足し、`delete()` の意味を広げます。

```diff lang="ts" title="apps/hono/src/oidc-provider/store.ts（BrowserSessionStorage の計画）"
 export interface BrowserSessionStorage {
@@
   get(sessionId: string): Awaitable<BrowserSessionInfo | undefined>;
+  /**
+   * セッションに、ログインしたクライアントを記録する。
+   *
+   * 同じクライアントを二度記録しても、一つとして扱う。
+   * ログアウトのエンドポイントがセッションを終えるときに、記録したクライアントへログアウトを知らせるために使う。
+   */
+  addClient(sessionId: string, clientId: string): Awaitable<void>;
+  /**
+   * セッションに記録したクライアントの ID を返す。
+   *
+   * 記録がないとき、またはセッションがないときは空の配列を返す。
+   */
+  listClients(sessionId: string): Awaitable<string[]>;
+  /** セッションと、そのセッションに記録したクライアントを削除する。 */
   delete(sessionId: string): Awaitable<void>;
 }
```

記録は、セッション ID ごとに持ちます。
エンドユーザーごとに持たないのは、ログアウトで終わるのが一つのブラウザのセッションで、同じエンドユーザーのほかのセッションは OP に残るからです。
`delete()` で記録も消すのは、ログアウトや `prompt=login` で消したセッションの記録を残さないためです。
ログアウトのエンドポイントは、このため、記録を `delete()` の前に読みます（下の「セッションを終えるときに、記録したクライアントを機能に渡す」）。

### 3 つのストアで、セッションごとの一覧を持つ

memory のストアは、メモリのデータベース（`db/memory/database.ts` の `MemoryDatabase`）に、セッション ID をキーにした `browserSessionClients: Map<string, Set<string>>` を足し、`createEmptyDatabase()` で空の `Map` を作ります。

```ts title="apps/hono/src/oidc-provider/db/memory/stores.ts（browserSessionStore に足すメソッドの計画）"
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

`packages/live-op` は、メモリのデータベースの `Map` を見て、リクエストが読み書きしたレコードを示します。
足した `Map` がそこにどう出るかは、まだ確かめていません。

KV のストアは、キーを一つ足し、クライアント ID の配列を JSON で置きます。

```ts title="apps/hono/src/oidc-provider/db/kv/keys.ts（keys に足すキーの計画）"
  /** Not in the ER model: the client_ids a browser session logged into, as a JSON array, for the logout notifications. */
  browserSessionClients: (sessionId: string) => key('browser_session_clients', sessionId),
```

```ts title="apps/hono/src/oidc-provider/db/kv/stores.ts（browserSessionStore に足すメソッドの計画）"
    async addClient(sessionId, clientId) {
      const clients = (await read<string[]>(keys.browserSessionClients(sessionId))) ?? [];
      if (clients.includes(clientId)) return;
      await write(keys.browserSessionClients(sessionId), [...clients, clientId]);
    },
    async listClients(sessionId) {
      return (await read<string[]>(keys.browserSessionClients(sessionId))) ?? [];
    },
    async delete(sessionId) {
      await db.delete(keys.browserSession(sessionId));
      await db.delete(keys.browserSessionClients(sessionId));
    },
```

キーは `oidc:browser_session_clients:<セッション ID>` になります。
読んでから書き戻す形は、同意の記録の `recordGrant()`（`ConsentRecord` の `grant_ids`）と同じです。
有効期間は付けません。
セッションのレコード（`keys.browserSession`）も、いまは有効期間なしで書いているからです。

SQL のストアは、テーブルを一つ足します。

```sql title="apps/hono/src/oidc-provider/db/sql/schema.sql（足すテーブルの計画）"
-- Not in the ER model: the clients a browser session logged into, so the
-- logout endpoint knows which clients to notify when it ends the session.
CREATE TABLE IF NOT EXISTS browser_session_clients (
  session_id TEXT NOT NULL,
  client_id  TEXT NOT NULL,
  PRIMARY KEY (session_id, client_id)
);
```

```ts title="apps/hono/src/oidc-provider/db/sql/stores.ts（browserSessionStore に足すメソッドの計画）"
    async addClient(sessionId, clientId) {
      await db.run({
        sql: 'INSERT INTO browser_session_clients (session_id, client_id) VALUES (?, ?) ON CONFLICT DO NOTHING',
        params: [sessionId, clientId],
      });
    },
    async listClients(sessionId) {
      const rows = await db.all<{ client_id: string }>({
        sql: 'SELECT client_id FROM browser_session_clients WHERE session_id = ?',
        params: [sessionId],
      });
      return rows.map((row) => row.client_id);
    },
    async delete(sessionId) {
      await db.run({ sql: 'DELETE FROM browser_sessions WHERE session_id = ?', params: [sessionId] });
      await db.run({ sql: 'DELETE FROM browser_session_clients WHERE session_id = ?', params: [sessionId] });
    },
```

`schema.ts` の `SCHEMA_SQL` にも同じ文を足し、`schema.test.ts` のテーブルの一覧に `browser_session_clients` を足します。
同じクライアントの二度目の記録は、同意のスコープ（`consent_scopes`）と同じく `ON CONFLICT DO NOTHING` で飛ばします。

3 つのストアとも、`delete()` は先にセッションを消し、後で記録を消します。
SQL のデータベースの契約（`db/sql/database.ts`）にはトランザクションが無いので、2 つ目の文だけが失敗することがあります。
その順なら、失敗してもセッションは消えていて、ログアウトは効き、使われない記録が残るだけです。

`browser_session_clients` から `browser_sessions` へ、外部キーと `ON DELETE CASCADE` で記録を消す形も考えられました。
スキーマの先頭のコメントのとおり、SQLite は `PRAGMA foreign_keys = ON` のときだけ外部キーを確かめるので、その設定を切ったデータベースでは記録が残ります。
2 つの `DELETE` を並べる形なら、どのデータベースでも同じに消えます。

### 4 つの発行の場所で、クライアントを記録する

記録するかどうかの判断を一か所にまとめるため、base に新しいファイルを置きます。

```ts title="apps/hono/src/oidc-provider/logged-in-clients.ts（足す関数の計画）"
import type { ProviderDependencies } from './dependencies.js';
import { features } from './features/enabled.js';
import { identifiesSessionsOf } from './features/feature.js';

/**
 * ブラウザのセッションに、トークンを渡したクライアントを記録する。
 *
 * ログアウトの機能のどれかがセッションを RP に示すとき（`identifiesSessionsOf(features)`）だけ記録する。
 * セッション ID が分からないとき（`sessionResolver` を差し替え、`sessionId` を返さないときなど）は記録しない。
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

core の `SessionInfo` の `sessionId` は任意のメンバーで、セッション ID を外に出したくない実装は省いてよいと、core の JSDoc に書かれています。
そのため、セッション ID が無いときは、何もせずに戻ります。

この関数を、いま `consentResolver.recordGrant()` を呼んでいる 4 か所から、`recordGrant()` の後に呼びます。
認可エンドポイントでは、次のようになります。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts（issueAuthorizationCodeResponse の計画）"
   await consentResolver?.recordGrant?.(
     session.subject,
     transaction.clientId,
     authCodeData.grantId,
   );
+  // ログアウトのエンドポイントがこのセッションを終えるときに知らせるため、セッションにクライアントを記録する（Back-Channel Logout 1.0 §2.3）。
+  await recordLoggedInClient(deps, session.sessionId, transaction.clientId);
```

ほかの 3 か所も、同じ 1 行を足します。

- `features/implicit-flow/response-type.ts` と `features/hybrid-flow/response-type.ts`：画面の要らないリクエスト（`prompt=none`、または以前に同意したエンドユーザーの SSO）に、インプリシットフローとハイブリッドフローのトークンを返すハンドラです。`session` は core の `SessionInfo` で、既定の `sessionResolver`（`resolvers.ts`）が返すセッション ID を持ちます。
- `endpoints/consent/steps/record-consent.ts`：同意の画面で承認されたときのステップで、認可コード、インプリシットフロー、ハイブリッドフローのどれからも呼ばれます。`session` は、ログインのステップが渡した `AuthSessionInfo` で、そのログインで確立したか再利用したセッションの ID を持ちます。依存の型に `browserSessionStore` を足します。拒否されたときは、このステップを通らないので、記録しません。

この 4 か所は、ブラウザのフローで、クライアントにグラントを渡す場所のすべてです。
認可コードは、認可エンドポイントのステップと、同意の画面の `issue-authorization-code` で発行され、同意の画面では、その後に `record-consent` が続きます。
記録するかどうかは、ID Token を渡したかではなく、そのセッションでグラントを渡したかで決まります。
ログアウトの URI を登録していないクライアントは、記録されても、機能から何も送られません。

デバイス認可グラントと CIBA の承認のステップ（`submit-decision.ts`）も `recordGrant()` を呼びますが、記録しません。
どちらも承認のときにブラウザのセッションを読みますが、承認のレコードに入れるのはエンドユーザーと認証の時刻だけで、セッション ID は入れません。
そのため、この 2 つのグラントのクライアントは ID Token で `sid` を受け取らず（[ID Token に sid を入れる](../session-id/) の計画）、知らせても、どのセッションの通知かを照らし合わせられません。

採らなかった形は、次の 2 つです。

- 4 か所に、`identifiesSessionsOf(features)` と `addClient()` を直接書く形です。機能のフックを読む判断が 4 か所に散り、条件を変えるときに 4 か所を直すことになります。
- トークンエンドポイントで、ID Token を発行するときに記録する形です。インプリシットフローはトークンエンドポイントを通らないので、記録する場所が、トークンエンドポイントと認可エンドポイントに分かれます。

### セッションを終えるときに、記録したクライアントを機能に渡す

ログアウトのエンドポイントは、いま、2 つのステップでセッションを削除しています。
確認なしでログアウトする `processEndSessionRequest()` と、確認画面の承認を受ける `approveLogout()` です。
この 2 か所で、同じ手順（記録を読み、セッションを削除し、機能を呼ぶ）を踏むので、`rp-initiated-logout` の機能に関数を一つ置きます。

まず、base の `features/feature.ts` に、`session.ended` を読む関数を足します。

```ts title="apps/hono/src/oidc-provider/features/feature.ts（session.ended を読む関数の計画）"
/**
 * ログアウトのエンドポイントがセッションを終えた後に、機能の `session.ended` を機能の順に呼び、返った値をつなげて返す。
 *
 * `cookies` は応答に付ける `Set-Cookie` の値、`frontchannelLogoutUris` は iframe で開くログアウトの URI である。
 * どの機能も `ended` を持たなければ、どちらも空の配列を返す。
 */
export async function sessionEndedOf(
  features: readonly Feature[],
  deps: ProviderDependencies,
  input: { sessionId: string; subject: string; clientIds: readonly string[] },
): Promise<{ cookies: string[]; frontchannelLogoutUris: string[] }> {
  const cookies: string[] = [];
  const frontchannelLogoutUris: string[] = [];
  for (const feature of features) {
    const ended = await feature.session?.ended?.(deps, input);
    cookies.push(...(ended?.cookies ?? []));
    frontchannelLogoutUris.push(...(ended?.frontchannelLogoutUris ?? []));
  }
  return { cookies, frontchannelLogoutUris };
}
```

機能は、機能の順に一つずつ呼びます。
`discoveryOf()` や `responseTypesOf()` と同じく、機能の順に値を並べるためです。
ネットワークを待つのはバックチャネルの機能だけで、その中で RP へ並列に送るかは、[バックチャネルでログアウトを知らせる](../backchannel-logout/) が決めます。

`ended` に渡す依存は、[CLI で選べるログアウトの機能を分ける](../cli-features/) が書いたフックの型のとおり、`ProviderDependencies` のすべてにします。
3 つの機能が読む依存は違い、設計では、バックチャネルは署名の鍵と外への送信を、フロントチャネルはクライアントの登録を読み、セッション管理は何も読みません。
機能は、自分の依存を `ProviderDependencies` に足せます（`declare module '../../dependencies.js'`）。
base の型で `Pick` に絞ると、機能が足した依存を名指せません。
認可エンドポイントのフック `AuthorizationResponseTypeHandler.respond()` も、`ProviderDependencies` を受け取っています。

次に、`rp-initiated-logout` の機能に、セッションを終える関数を置きます。

```ts title="apps/hono/src/oidc-provider/features/rp-initiated-logout/end-session.ts（足す関数の計画）"
import type { ProviderDependencies } from '../../dependencies.js';
import { features } from '../enabled.js';
import { sessionEndedOf } from '../feature.js';

/**
 * ブラウザのセッションを終え、そのセッションにログインしたクライアントへの通知を、機能に任せる。
 *
 * セッションのエンドユーザーと記録したクライアントを、セッションを削除する前に読む。
 * `browserSessionStore.delete()` は、記録も一緒に消すからである。
 * 削除した後に機能の `session.ended` を呼び、機能が返した Cookie と iframe で開く URI を返す。
 * セッション ID が無いとき、またはセッションが見つからないときは、知らせる先も logout token の `sub` も無いので、機能を呼ばない。
 *
 * @spec RP-Initiated Logout 1.0 §2
 * @spec RP-Initiated Logout 1.0 §3
 */
export async function endBrowserSession(
  deps: ProviderDependencies,
  sessionId: string | undefined,
): Promise<{ cookies: string[]; frontchannelLogoutUris: string[] }> {
  if (sessionId === undefined) return { cookies: [], frontchannelLogoutUris: [] };
  const browserSessionStore = deps.browserSessionStore;
  const session = await browserSessionStore.get(sessionId);
  const clientIds = session ? await browserSessionStore.listClients(sessionId) : [];
  await browserSessionStore.delete(sessionId);
  if (!session) return { cookies: [], frontchannelLogoutUris: [] };
  return sessionEndedOf(features, deps, { sessionId, subject: session.subject, clientIds });
}
```

機能のファイルが `features/enabled.ts` と `features/feature.ts` を import するのは、import の境界の lint が許す形です。
この 2 つのファイルは base で、CIBA の `create-request.ts` や動的クライアント登録の `validate-metadata.ts` も、`features/enabled.ts` を読んでいます。

機能を、削除の前ではなく後に呼ぶのは、RP が通知を受けてすぐ OP に `prompt=none` の認可リクエストを送っても、セッションがもう無いようにするためです。

2 つのステップは、セッションを削除していた部分を、この関数の呼び出しに置き換えます。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts（セッションを終える部分の計画）"
 export async function processEndSessionRequest(
-  deps: Pick<ProviderDependencies, 'config' | 'browserSessionStore' | 'clientResolver' | 'jwksProvider' | 'idTokenSigningKeys'>,
+  deps: ProviderDependencies,
   input: EndSessionRequestInput,
 ): Promise<LogoutOutcome> {
@@
   // 現在のセッションのエンドユーザーを示す有効なヒントがあるので、すぐにログアウトする（RP-Initiated Logout 1.0 §2）。
   // ストアのセッションを削除し、同時に Cookie も期限切れにする。
-  if (sessionId) {
-    await browserSessionStore.delete(sessionId);
-  }
-  const cookies = [buildClearedSessionCookie()];
+  // セッションにログインしたクライアントへの通知は機能に任せ、終わるのを待ってから応答する（RP-Initiated Logout 1.0 §3）。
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

依存の型の差分の `-` の行は、[登録されていないリダイレクト先で確認画面を出す](../unregistered-post-logout-redirect/) が `clientResolver` を足した後の形です。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts（approveLogout の計画）"
 export async function approveLogout(
-  deps: Pick<ProviderDependencies, 'browserSessionStore'>,
+  deps: ProviderDependencies,
   input: LogoutApprovalInput,
 ): Promise<LogoutOutcome> {
-  const browserSessionStore = deps.browserSessionStore;
   const csrfToken = input.csrfToken;
@@
-  const sessionId = parseSessionId(input.cookie);
-  if (sessionId) {
-    await browserSessionStore.delete(sessionId);
-  }
-  const cookies = [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()];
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

2 つのステップとも、import に `endBrowserSession`（`../../../end-session.js`）を足し、JSDoc の、セッションを削除すると書いた文に、ログインしたクライアントへの通知を機能に任せることを書き足します。
2 つのステップの依存の型は、`endBrowserSession()` に渡すので、`ProviderDependencies` に広げます。
Hono の `page.tsx` と Next.js の `route.ts` は、いまも依存をまとめて渡しているので、変わりません。
テストは、`process-end-session-request.test.ts` が `providerDependencies()` の組み立てた依存を渡している一方、`approve-logout.test.ts` は `browserSessionStore` だけの依存を渡しているので、組み立てた依存を渡すように直します。
`approveLogout()` の JSDoc とコメントの、セッションの有無で結果を変えないという説明は、下の違いに合わせて直します。

2 つのステップが返す結果には、iframe で開く URI を足します。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/outcome.ts（LogoutOutcome の計画）"
   /** Logged out; §3: return to the registered post_logout_redirect_uri (state appended). */
-  | { kind: 'redirect'; location: string; cookies: string[] }
+  | { kind: 'redirect'; location: string; cookies: string[]; frontchannelLogoutUris: string[] }
   /** Logged out; no registered redirect applied, so show the completed screen. */
-  | { kind: 'completed'; cookies: string[] };
+  | { kind: 'completed'; cookies: string[]; frontchannelLogoutUris: string[] };
```

`frontchannelLogoutUris` を任意のメンバーにしなかったのは、セッションを終える結果を作る場所が、機能の返した URI を渡し忘れないようにするためです。
フロントチャネルの機能を有効にしない OP では、いつも空の配列です。
URI があるときに、ログアウトの画面に iframe を並べ、開き終えてから戻す形は、[フロントチャネルでログアウトを知らせる](../frontchannel-logout/) が決めます。

ステップは、機能の `ended` が終わるのを待ってから結果を返します。
仕様は、`post_logout_redirect_uri` へ戻すのを、RP に知らせ終えた後にすると書いています。

> The post-logout redirection is performed after the OP has finished
> notifying the RPs that logged in with the OP for that End-User that
> they are to log out the End-User.
>
> — OIDC RP-Initiated Logout 1.0 §3

承認の POST は、いま、ブラウザにセッションがあってもなくても同じ結果を返します。
`approveLogout()` のコメントは、結果を変えると、確認の手順からセッションの有無が分かってしまうためと書いています。
この計画では、セッションがあるときだけ機能を呼ぶので、機能が返す Cookie と iframe の URI は、セッションがあるときだけ結果に加わります。
iframe の URI は、記録したクライアントがいるときにしか返せないので、フロントチャネルのログアウトを有効にした OP では、この違いは避けられません。
セッションが無いときにも機能を呼ぶ形は、logout token の `sub` に入れる値が無いので、採りませんでした。
この違いでよいかを、「判断してほしいこと」で尋ねています。

採らなかった形は、ほかに 2 つあります。

- 2 つのステップに、記録を読み、削除し、機能を呼ぶ手順をそれぞれ書く形です。手順の順（読んでから消す）を、2 か所で守り続けることになります。
- `endBrowserSession()` を base に置く形です。いま、セッションを終えて知らせるのはログアウトのエンドポイントだけで、そのエンドポイントは `rp-initiated-logout` の機能にあります。3 つの機能は、どれも `rp-initiated-logout` を前提にするので、この機能に置けば足ります。

### Next.js、地図の変更メモ、テスト

Next.js の雛形には、上のどのファイルにも、`apps/nextjs/src/app/_oidc-provider/` の同じ場所に同じ変更を加えます。
足すファイルは、`_oidc-provider/logged-in-clients.ts` と `_oidc-provider/features/rp-initiated-logout/end-session.ts` です。
ログアウトのルート（`(rp-initiated-logout)/logout/route.ts` と `approve/route.ts`）は、依存をまとめて渡しているので変えません。

地図の変更メモ `apps/map/changes/logout-profiles.md` には、足した関数と変えた関数ごとに節を書きます。
このページの分は、`recordLoggedInClient`、`sessionEndedOf`、`endBrowserSession`、`issueAuthorizationCodeResponse`、`recordConsentDecision`、インプリシットフローとハイブリッドフローのハンドラ、`processEndSessionRequest`、`approveLogout` です。

テストは、ケースごとに書く予定です。
何を確かめるかは、2 つのケースの「確かめ方」に書きました。
いまの `process-end-session-request.test.ts` と `approve-logout.test.ts` は、結果の全体を `toEqual` で比べているので、`frontchannelLogoutUris` と、有効な機能が返す Cookie を期待値に足します。

## 検討事項

この方針の下にあるケースは 2 つです。
1 つ目が記録する側、2 つ目が記録を読んで知らせる側です。

1. [ログインしたクライアントの記録の置き場所](./client-record-store/)：上の「ストアの契約に、クライアントの追加と一覧を足す」と「3 つのストアで、セッションごとの一覧を持つ」から出てきた検討です。仕様は、ログインした RP を OP が覚える必要があると書きますが、覚え方は決めていません。ストアの必須のメソッドが増えるかどうかは、ストアを自分で実装している利用者に響きます。5 つの案を比べ、基本のストア契約に 2 つのメソッドを足す案 A を推しています。2026-12-15 に会話で問い 5 として尋ね、答えはまだです。
2. [ログアウトを知らせる場面](./notification-trigger/)：上の「セッションを終えるときに、記録したクライアントを機能に渡す」で、`endBrowserSession()` をどこから呼ぶかから出てきた検討です。仕様は、OP がエンドユーザーをログアウトさせるときに RP へ知らせると書きますが、`prompt=login` で前のセッションを捨てることがそれにあたるかは書いていません。3 つの案を比べ、ログアウトのエンドポイントがセッションを終えたときだけ知らせる案 A を推しています。2026-12-15 に会話で問い 6 として尋ね、答えはまだです。

関数の置き場所（`logged-in-clients.ts`、`end-session.ts`）、`ended` に渡す依存、記録を削除の前に読み機能を削除の後に呼ぶ順は、OP の振る舞いを変えないので、ケースにしていません。
理由は、上の「実装」の各手順に書きました。
デバイス認可グラントと CIBA のクライアントを記録しないことと、承認の POST の結果がセッションの有無で変わることは、OP の振る舞いを変えますが、問いに含めていないので、まだケースにしていません。
「判断してほしいこと」で返してもらえれば、ケースにして案を並べます。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、記録を足した。
