---
title: "済ませた方式を、ブラウザのセッションの列に残す"
description: 次の認可リクエストで判定関数に渡せるように、エンドユーザーが済ませた方式を、OP がどこにどの形で残すかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §3.1.2.3
focus: [ establish, session ]
agreed: { on: 2026-12-25, how: bulk, where: chat, timing: before, chose: 案 A }
tests:
  - 'apps/hono/src/oidc-provider/db/memory/stores.test.ts › createProviderStores › browserSessionStore › should return the login methods a browser session was stored with'
  - 'apps/hono/src/oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should return the login methods a browser session was stored with'
  - 'apps/hono/src/oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should return the login methods a browser session was stored with'
  - 'apps/hono/src/oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should replace the login methods of a browser session saved again under the same id'
  - 'apps/hono/src/oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should store and return a session without login methods in a table without that column'
  - 'apps/hono/src/oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should reject a session with login methods in a table without that column'
  - 'apps/nextjs/src/app/_oidc-provider/db/memory/stores.test.ts › createProviderStores › browserSessionStore › should return the login methods a browser session was stored with'
  - 'apps/nextjs/src/app/_oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should return the login methods a browser session was stored with'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should return the login methods a browser session was stored with'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should replace the login methods of a browser session saved again under the same id'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should store and return a session without login methods in a table without that column'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should reject a session with login methods in a table without that column'
  - 'apps/hono/src/oidc-provider/db/sql/schema.test.ts › SCHEMA_SQL › Tables › should give a browser_sessions table without login_methods the same columns after ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT'
  - 'apps/hono/src/oidc-provider/endpoints/login/steps/establish-session.test.ts › establishBrowserSession › should store the completed login methods with the session of a provider with a loginPolicy'
  - 'apps/hono/src/oidc-provider/endpoints/login/steps/establish-session.test.ts › establishBrowserSession › should store a browser session for the subject with the login time in seconds'
prs: [345]
---

## このページを読む目的

エンドユーザーが済ませたログイン方式を、ブラウザのセッションと一緒にどう残すかを決めたページです。
残し方によって、動いている OP のデータベースに要る作業が変わります。

## 判断してほしいこと

人が選んだ案 A（`browser_sessions` に列を一つ足す）のとおりに実装しました。
次の点を確かめてください。

- 判定関数を渡した OP が `ALTER TABLE` を実行し忘れたときに、SQL のエラーでログインを止める形でよいか。止めずに記録を捨てると、エンドユーザーがクライアントに入るたびに、最初の方式から求め続けることになります。

## いま見ているところ

図の「ブラウザのセッションを作る」と「ブラウザのセッションでログイン済みと言えるか」の、2 つの箱です。
[親の実装方針](../) では、`establish-session` ステップが、エンドユーザーと認証の時刻をセッションに残します。
済ませた方式も残さないと、次の認可リクエストで、前のケース [ログイン済みのブラウザには、足りない方式だけを求める](../ask-only-missing-methods/) の判定ができません。
このケースは、その記録の置き場所を決めます。

## したこと

- ストアの契約 `BrowserSessionInfo` に、省略できるメンバー `loginMethods` を足しました。方式の `id`、`amr`、済ませた時刻を並べたものです。
- SQL では、`browser_sessions` に、`NULL` を許す列 `login_methods` を足し、JSON で書きます。KV では、セッションのレコードにメンバーを足しました。
- この列に書くのは、判定関数を渡した OP だけです。
- 判定関数を渡さない OP は、列を足さなくても動きます。読むときは行の全体を取り、列がなければ記録なしとして扱います。書くときは、この列を SQL で指定しません。前の記録が残らないように、同じ ID の行を消してから書きます。
- 判定関数を渡す OP は、いまあるデータベースで `ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT;` を一度実行します。KV では、移行は要りません。

## 根拠

実装しているのは、エンドユーザーが済ませた方式を、次の認可リクエストまで覚えておくための記録です。
記録のしかたを仕様が決めていれば、選ぶ余地はありません。

**なぜこの条文を引くか**：ログイン済みかを確かめる方法を、仕様が決めているかを確かめるために引きます。
セッションの Cookie にも触れている文です。

> The
> methods used by the Authorization Server to Authenticate the End-User
> (e.g., username and password, session cookies, etc.) are beyond the
> scope of this specification.
>
> — OIDC Core 1.0 §3.1.2.3

**この条文から決まること**：セッションの Cookie による認証も、この仕様の範囲の外に置かれています。
セッションに何を残すかと、その置き場所は決まっていません。

仕様が決めていないので、置き場所は OP が選べます。
どの案も、動いている OP のデータベースか、エンドユーザーの手間に影響します。
そのため、選ぶ必要があるケースにしました。

## 比べた案

- **案 A（推奨）**：`browser_sessions` に列を一つ足す。得るものは、判定関数を使わない OP に作業が要らず、セッションの読み書きがいまと同じ一回で済むことである。失うものは、判定関数を使う OP が、いまあるデータベースで `ALTER TABLE` を一度実行する必要があることである。実行し忘れると、方式を残すときの SQL がエラーになり、ログインできない。
- **案 B**：別のテーブルに残す。前の対応では、ログインしたクライアントの記録を、この形にした（[ログインしたクライアントの記録の置き場所](../../../logout-profiles/logged-in-clients/client-record-store/)）。得るものは、`schema.sql` を実行し直せばテーブルが入り、いまあるテーブルを変えずに済むことである。失うものは、セッションを読むたびに問い合わせが増え、判定関数を使わない OP も、更新の前に `schema.sql` を実行し直す必要があることである。
- **案 C**：残さない。得るものは、データベースが変わらないことである。失うものは、判定関数を渡した OP で、ログイン済みのブラウザを使い回せないことである。エンドユーザーは、クライアントに入るたびに、すべての方式を求められる。

## 確かめ方

- メモリ、KV、SQL の `stores.test.ts`（Hono と Next.js）：方式の記録を付けたセッションが、同じ内容で読めること。
- SQL の `stores.test.ts`：列のない古いテーブルでも、記録を付けないセッションを読み書きできること。記録を付けたセッションは、列がなければエラーになること。
- `schema.test.ts`：古いテーブルに `ALTER TABLE` を実行すると、`schema.sql` で作ったテーブルと同じ列になること。
- `establish-session.test.ts`：判定関数を渡した OP だけが、記録を付けること。

## 合意

- 2026-12-25：会話でまとめて「案 A」で合意した。4 つの問いをまとめて尋ねた返事として、「おすすめで。」と言った。問い 2 で推した案（`browser_sessions` に `NULL` を許す列を一つ足す。判定関数を使う OP は `ALTER TABLE` を一度実行する）を選んだことになる。

## 経緯

- PR #345 で、記録を足し、人の答えを待ってから実装した。
