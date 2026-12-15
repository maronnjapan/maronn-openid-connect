---
title: "ログインしたクライアントの記録の置き場所"
description: 通知の宛先を後で引けるように、ブラウザのセッションにログインしたクライアントを、OP がどのストアにどの形で記録するかを決めたケース。基本のストア契約に 2 つのメソッドを足す案 A で実装した。
status: implemented
assessment: needs-choice
specs:
  - OIDC Back-Channel Logout 1.0 §2.3
  - OIDC Front-Channel Logout 1.0 §3
focus: [ record, endSession ]
tests:
  - 'apps/hono/src/oidc-provider/db/memory/stores.test.ts › createProviderStores › browserSessionStore › should list each client a session logged into once, in the order it logged into them'
  - 'apps/hono/src/oidc-provider/db/memory/stores.test.ts › createProviderStores › browserSessionStore › should list no client for a session that recorded none, and keep the clients of each session apart'
  - 'apps/hono/src/oidc-provider/db/memory/stores.test.ts › createProviderStores › browserSessionStore › should delete the clients of a session together with the session, and only those'
  - 'apps/hono/src/oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should list each client a session logged into once, in the order it logged into them'
  - 'apps/hono/src/oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should list no client for a session that recorded none, and keep the clients of each session apart'
  - 'apps/hono/src/oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should delete the clients of a session together with the session, and only those'
  - 'apps/hono/src/oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should keep the clients of a session as one JSON array under its key, without an expiry'
  - 'apps/hono/src/oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should list each client a session logged into once, in the order of their client ids'
  - 'apps/hono/src/oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should list no client for a session that recorded none, and keep the clients of each session apart'
  - 'apps/hono/src/oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should delete the clients of a session together with the session, and only those'
  - 'apps/hono/src/oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should keep one row per client of a session'
  - 'apps/hono/src/oidc-provider/db/sql/schema.test.ts › SCHEMA_SQL › Tables › should create every table the stores, clients and users of db/sql use'
  - 'apps/nextjs/src/app/_oidc-provider/db/memory/stores.test.ts › createProviderStores › browserSessionStore › should list each client a session logged into once, in the order it logged into them'
  - 'apps/nextjs/src/app/_oidc-provider/db/memory/stores.test.ts › createProviderStores › browserSessionStore › should list no client for a session that recorded none, and keep the clients of each session apart'
  - 'apps/nextjs/src/app/_oidc-provider/db/memory/stores.test.ts › createProviderStores › browserSessionStore › should delete the clients of a session together with the session, and only those'
  - 'apps/nextjs/src/app/_oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should list each client a session logged into once, in the order it logged into them'
  - 'apps/nextjs/src/app/_oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should list no client for a session that recorded none, and keep the clients of each session apart'
  - 'apps/nextjs/src/app/_oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should delete the clients of a session together with the session, and only those'
  - 'apps/nextjs/src/app/_oidc-provider/db/kv/stores.test.ts › createProviderStores › browserSessionStore › should keep the clients of a session as one JSON array under its key, without an expiry'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should list each client a session logged into once, in the order of their client ids'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should list no client for a session that recorded none, and keep the clients of each session apart'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should delete the clients of a session together with the session, and only those'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/stores.test.ts › createProviderStores › browserSessionStore › should keep one row per client of a session'
  - 'apps/nextjs/src/app/_oidc-provider/db/sql/schema.test.ts › SCHEMA_SQL › Tables › should create every table the stores, clients and users of db/sql use'
  - 'apps/hono/src/oidc-provider/logged-in-clients.test.ts › recordLoggedInClient › should record the client in the browser session when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/logged-in-clients.test.ts › recordLoggedInClient › should record nothing when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/logged-in-clients.test.ts › recordLoggedInClient › should record nothing when the session id is not known'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Logged-in clients › should record the client in the browser session when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Logged-in clients › should record no client when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Logged-in clients › should hand the sid of the session to the handler of the response type, and record the client once it answers'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/issue-authorization-code.test.ts › issueAuthorizationCodeResponse › Logged-in clients › should hand no sid to the handler of the response type and record no client when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/endpoints/consent/steps/record-consent.test.ts › recordConsentDecision › should record the client in the browser session of the login when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/endpoints/consent/steps/record-consent.test.ts › recordConsentDecision › should record no client in the browser session when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.test.ts › issueImplicitConsentResponse › Session identification › should put the sid of the session into the ID Token and record the client in the browser session when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/steps/issue-implicit-response.test.ts › issueImplicitConsentResponse › Session identification › should put no sid into the ID Token and record no client when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.test.ts › issueHybridConsentResponse › Session identification › should put the sid of the session into the ID Token and record the client in the browser session when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.test.ts › issueHybridConsentResponse › Session identification › should put no sid into the ID Token and record no client when no feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/session-end.test.ts › endBrowserSession › should delete the session and hand its sid, End-User and clients to the session.ended hook'
conformance:
  - oidcc-frontchannel-rp-initiated-logout
  - oidcc-backchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

ブラウザのセッションにログインしたクライアントを、OP がどこにどう記録するかを決めたページです。
フロントチャネルとバックチャネルのログアウトでは、OP がセッションを終えるときに、そのセッションでログインした RP へ知らせます。
そのためには、どの RP がログインしたかを OP が覚えておく必要があります。
覚え方によって、ストアを自分で実装している利用者の手間と、今あるデータベースへの入れ方が変わります。
5 つの案を比べて人が案を選び、その案のとおりに実装した経緯を、ここに残しました。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 5 として尋ね、実装の前に、人が「案 A」を選びました。
基本のストア契約 `BrowserSessionStorage` に 2 つのメソッドを足し、SQL にテーブルを、KV にキーを足す案で、そのとおりに実装しました。

次の点は、合意したときの案 A の説明に書いていませんでした。
実装のときに「したこと」へ足したので、これでよいかを確かめてください。

- SQL では、このテーブルが加わる前の CLI で作ったデータベースは、新しい生成コードをデプロイする前に `schema.sql` を実行し直す必要があります。`delete()` は、ログアウトの機能を有効にしない OP でもこのテーブルの行を消すので、実行し直さないと、RP-Initiated Logout のログアウトと、`prompt` に `login` か `select_account` を含む認可リクエストのログインがエラーになります。案 A の説明には、`schema.sql` を流し直せば入る、とだけ書いていました。
- `listClients()` が返す順は、ストアの契約では決めていません。SQL のストアはクライアント ID の順に、memory と KV のストアは記録した順に返します。
- `delete()` は、先にセッションを消し、後で記録を消します。KV と SQL で 2 つ目の削除だけが失敗すると、セッションはもう消えていますが、そのリクエストはエラーになります。

## いま見ているところ

図の「セッションにログインしたクライアントを記録する」と「セッションを終える」の 2 つの箱です。
[親の実装方針](../) のコードでは、認可エンドポイントの `issue-authorization-code` ステップと、同意の画面の `record-consent` ステップが、グラントを渡したときに `recordLoggedInClient()` でクライアントを記録します。
ログアウトのエンドポイントがセッションを終えるときは、base の `session-end.ts` の `endBrowserSession()` が、記録を読んでから、セッションと一緒に消します。
このケースは、その 2 つの関数が読み書きする記録を、どのストアにどの形で置くかを決めました。
記録したクライアントへどの場面で知らせるかは、次のケース [ログアウトを知らせる場面](../notification-trigger/) が決めました。

## したこと

基本のストア契約 `BrowserSessionStorage`（`apps/hono/src/oidc-provider/store.ts`）に、2 つのメソッドを足しました。

- `addClient(sessionId, clientId)`：セッションに、ログインしたクライアントを記録する。同じクライアントを二度記録しても、一つとして扱う。
- `listClients(sessionId)`：セッションに記録したクライアントの ID を、重複なく返す。順は決めない。記録が無ければ空の配列を返す。

今ある `delete(sessionId)` は、セッションと一緒に、そのセッションの記録も消すようにしました。
記録が要るときは、削除する前に `listClients()` で読みます。

生成する 3 つのストアには、次のように記録します。

- memory：メモリのデータベースに足した `browserSessionClients`（セッション ID をキーにした `Map`）に、クライアント ID の `Set` を置く。記録した順に返す。
- KV：キー `oidc:browser_session_clients:<セッション ID>` に、クライアント ID の JSON の配列を置く。読んでから書き戻すので、同じセッションに 2 つのクライアントが同じ瞬間に記録されると、一方が失われることがある。有効期間は、セッションのレコードと同じく付けない。記録した順に返す。
- SQL：`session_id` と `client_id` の組を主キーにしたテーブル `browser_session_clients` を足した。同じ組の二度目の記録は `ON CONFLICT DO NOTHING` で飛ばし、クライアント ID の順に返す。外部キーは付けず、`delete()` が `browser_sessions` の行に続けて消す。

3 つのストアとも、`delete()` は先にセッションを消し、後で記録を消します。
KV と SQL では、2 つ目の削除だけが失敗すると、セッションはもう消えていますが、エラーは呼び出し元へ投げられ、そのリクエストは失敗します。

記録はセッション ID ごとに持ち、エンドユーザーごとには持ちません。
記録されるのは、`backchannel-logout` か `frontchannel-logout` を有効にした OP で、セッション ID の分かるブラウザのフローでグラントを受け取ったクライアントです。
`session-management` だけを有効にした OP と、ログアウトの機能を有効にしない OP では、記録は書かれません。
それでも、2 つのメソッドはストアの契約にあり、SQL のテーブルもスキーマにあります。
`delete()` は、どの OP でもこのテーブルの行を消します。
そのため、テーブルが加わる前の CLI で作った SQL のデータベースでは、新しい生成コードをデプロイする前に `schema.sql` を実行し直す必要があります。
実行し直さないと、RP-Initiated Logout のログアウトと、`prompt` に `login` か `select_account` を含む認可リクエストのログインがエラーになります。
このことは、CLI のドキュメントと changeset に書きました。
KV では、キーの無いデータは記録の無いセッションとして読まれるので、移行は要りません。

## 根拠

実装しているのは、セッションを終えるときに知らせる宛先を、OP が後で引くための記録です。
これを決めるには、仕様が、ログインした RP を覚えることを OP に求めているかと、覚え方を決めているかを確かめる必要がありました。
覚え方が決まっていれば選ぶ余地はなく、決まっていなければ、覚え方とストアの契約の変え方を選ぶことになるからです。

**なぜこの条文を引くか**：バックチャネルの通知の宛先を OP がどう知るかは、Back-Channel Logout 1.0 の §2.3 が一つの段落で書いています。
logout token を送る先の一覧そのものを扱う段落なので、全体を引きます。

> OPs supporting back-channel logout need to keep track of the set of
> logged-in RPs so that they know what RPs to contact at their back-
> channel logout URIs to cause them to log out.  Some OPs track this
> state using a "visited sites" cookie.  OPs are encouraged to send
> logout requests to them in parallel.
>
> — OIDC Back-Channel Logout 1.0 §2.3

**この条文から決まること**：バックチャネルのログアウトに対応する OP は、ログインした RP の集まりを覚えておく必要があります（need to keep track）。
覚えていなければ、どの RP の `backchannel_logout_uri` へ送るかが分かりません。
覚え方は、「visited sites」の Cookie で覚える OP がある、と例を挙げるだけで、決めていません。
最後の文の、並列に送ることは、[バックチャネルでログアウトを知らせる](../../backchannel-logout/) の実装方針が扱います。

**なぜこの条文を引くか**：フロントチャネルの通知の宛先も、同じ記録から引けるかを確かめます。
Front-Channel Logout 1.0 は、OP の側の振る舞いを書いた §3 を、同じ言い方の文で始めています。

> OPs supporting HTTP-based logout need to keep track of the set of
> logged-in RPs so that they know what RPs to contact at their logout
> URIs to cause them to log out.  Some OPs track this state using a
> "visited sites" cookie.
>
> — OIDC Front-Channel Logout 1.0 §3

**この条文から決まること**：フロントチャネルのログアウト（この仕様は HTTP-based logout と呼びます）に対応する OP も、ログインした RP の集まりを覚えておく必要があります。
覚え方は、ここでも決めていません。
2 つの仕様が求めるのは同じ集まりなので、一つの記録から、両方の通知の宛先を引けます。
この段落の続きの文は、iframe を並べた画面で知らせることを書いていて、[フロントチャネルでログアウトを知らせる](../../frontchannel-logout/) の実装方針が扱います。

2 つの条文を合わせて読むと、ログインした RP を覚えることは、どちらの仕様も OP に求めています。
覚え方は、どちらも例を挙げるだけで決めていないので、選ぶ余地が残ります。
覚え方を OP のストアに置くと、ストアを自分で実装している利用者が書くメソッドが増えます。
ストアの必須のメソッドに影響するので、このケースを、選ぶ必要があるケースにしました。

## 比べた案

- **案 A（推奨）**：基本のストア契約 `BrowserSessionStorage` に `addClient()` と `listClients()` を足し、`delete()` で記録も消す。SQL はテーブル `browser_session_clients` を、KV はキー `oidc:browser_session_clients:<セッション ID>` を足す。得るものは、記録とセッションを同じ契約で扱えることである。セッションを消すと記録も消え、ログアウトの処理は一つのストアだけを読めば済む。SQL はテーブルを足すだけなので、`schema.sql` を流し直せば、今あるテーブルを変えずに入る（スキーマの文は、どれも `CREATE ... IF NOT EXISTS` である）。メソッドの足りない自作のストアは、型検査で見つかる。失うものは、ストアを自分で実装している人が、3 つの機能を使わなくても 2 つのメソッドを書く必要があることである。また、KV は記録を読んでから書き戻すので、同じセッションで同時に 2 つの認可が終わると、片方の追加が消えることがある。同意の記録（`ConsentRecord`）も、同じ読み書きをしている。
- **案 B**：同じ 2 つのメソッドを、任意のメソッド（`addClient?`、`listClients?`）にする。いまの `consentResolver` の `recordGrant` と同じ扱いである。得るものは、自作のストアがそのまま型検査を通ることである。失うものは、メソッドを持たないストアで、OP がどの RP にも知らせなくなることである。そのときも、機能はディスカバリにログアウトの方式を載せ続けるので、利用者は動かないことに気付きにくい。型検査でも見つからない。
- **案 C**：セッションのレコード（`BrowserSessionInfo`）に、クライアントの一覧を持たせる。SQL は `browser_sessions` に列を、KV は `BrowserSessionRecord` にメンバーを足す。得るものは、一つのセッションが一つのレコードのまま、`get()` だけで一覧も読めることである。失うものは、今あるデータベースに `ALTER TABLE` で列を足す必要があることである（`CREATE TABLE IF NOT EXISTS` は、今あるテーブルに列を足さない）。一覧に一つ足すたびにセッションのレコードを読んで書き戻すので、KV だけでなく SQL でも、同時の追加で片方が消えうる。セッションの型を読み書きする今のコード（ログイン、CIBA、デバイス認可グラントのステップ）にも、新しいメンバーが通る。
- **案 D**：`BrowserSessionStorage` とは別のストア（たとえば `LoggedInClientStorage`）を、`ProviderStores` に足す。得るものは、今のセッションの契約が変わらないことである。失うものは、自作の `ProviderStores` を渡している人が、ストアを一つ丸ごと足す必要があることで、手間は案 A より増える。セッションを消すときに 2 つのストアを呼ぶので、片方だけが消えた状態も起こりうる。
- **案 E**：仕様が例に挙げる「visited sites」の Cookie を OP がブラウザに置き、クライアントの一覧を入れる。得るものは、ストアの契約もデータベースも変えずに済むことである。失うものは、エンドユーザーが Cookie の値を書き換えられるので、署名か暗号化の鍵と、その検証が要ることである。クライアントが増えると、Cookie の大きさの上限に近づく。一覧はブラウザにしか無いので、OP のサーバーからは、セッションの宛先を引けない。

## 確かめ方

- 3 つのストアの `stores.test.ts`（Hono と Next.js）で、同じクライアントを 2 回記録しても `listClients()` が 1 つだけ返すこと、memory と KV は記録した順に、SQL はクライアント ID の順に返すこと、記録の無いセッションに空の配列を返し、セッションごとの記録が混ざらないこと、`delete()` の後は、消したセッションも、その記録も残らず、ほかのセッションの記録は残ることを確かめています。KV では、記録が一つのキーに JSON の配列で、有効期間なしで置かれることを、SQL では、クライアントごとに一行であることも確かめています。
- `db/sql/schema.test.ts`（Hono と Next.js）で、スキーマが作るテーブルの一覧に `browser_session_clients` があることを確かめています。
- `logged-in-clients.test.ts` で、機能のどれかがセッションをクライアントに示すときに記録すること、どの機能も示さないときと、セッション ID が無いときに記録しないことを確かめています。テストの中で、機能の一覧を差し替えます。
- `issue-authorization-code.test.ts`、`record-consent.test.ts`、インプリシットフローとハイブリッドフローの同意のステップのテストで、グラントを渡した後に、セッションの `listClients()` にそのクライアントがあること、セッションを示す機能が無いときは記録しないことを確かめています。認可エンドポイントでは、認可コードのときと、レスポンスタイプのハンドラが結果を返したときの両方を確かめます。
- `session-end.test.ts` の最初のテストで、`endBrowserSession()` が、削除の前に読んだクライアントを機能に渡し、削除の後は記録が残らないことを確かめています。

SQL のストアのテストは SQLite で走り、PostgreSQL では走らせていません。
`addClient()` の文は、今ある同意のスコープの記録と同じ `INSERT ... ON CONFLICT DO NOTHING` の形です。
Next.js の `logged-in-clients.ts` には、テストを置いていません。
Hono のファイルと同じ内容なので、Hono のテストが確かめます。

OIDF Conformance Suite では、次の 2 つのモジュールが、この記録を通して確かめます。
どちらも、普通の認可のフローの後に、`id_token_hint`、`post_logout_redirect_uri`、`state` を付けて、エンドユーザーをログアウトのエンドポイントへ送ります。
認可のときにクライアントを記録していなければ、OP はそのクライアントへ知らせないので、どちらのモジュールも通りません。

- `oidcc-frontchannel-rp-initiated-logout`：クライアントの `frontchannel_logout_uri` が読み込まれること、その `iss` が OP の発行者で、`sid` が ID Token の `sid` と合うこと（`ValidateFrontchannelLogoutIss`、`CheckIdTokenSidMatchesFrontChannelLogoutRequest`）、`post_logout_redirect_uri` へ同じ `state` を付けて戻ること（`CheckPostLogoutState`）を検査します。最後に `prompt=none` の認可リクエストを送り、ユーザーの操作を求めるエラーが返ることも検査します。
- `oidcc-backchannel-rp-initiated-logout`：クライアントの `backchannel_logout_uri` に logout token が POST されること、その署名と claim が正しく、`sub` と `sid` が ID Token と合うこと（`ValidateLogoutTokenSignature`、`ValidateLogoutTokenClaims`、`CheckIdTokenSubMatchesLogoutToken`、`CheckIdTokenSidMatchesLogoutToken`）を検査します。戻り先と `prompt=none` の検査は、フロントチャネルのモジュールと同じです。

どちらのモジュールも、記録の置き場所の違い（案 A から案 E）は見分けません。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、どちらのモジュールも、6 つの `response_type` のどれでも PASSED になりました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 5 の、基本のストア契約 BrowserSessionStorage にクライアントの追加と一覧を足し、SQL にテーブルを、KV にキーを足す案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
