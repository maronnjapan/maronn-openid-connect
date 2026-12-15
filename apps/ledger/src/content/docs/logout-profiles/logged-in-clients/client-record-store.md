---
title: "ログインしたクライアントの記録の置き場所"
description: 通知の宛先を後で引けるように、ブラウザのセッションにログインしたクライアントを、OP がどのストアにどの形で記録するかを決めるケース。
status: agreed
assessment: needs-choice
specs:
  - OIDC Back-Channel Logout 1.0 §2.3
  - OIDC Front-Channel Logout 1.0 §3
focus: [ record, endSession ]
conformance:
  - oidcc-frontchannel-rp-initiated-logout
  - oidcc-backchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

ブラウザのセッションにログインしたクライアントを、OP がどこにどう記録するかを選ぶためのページです。
フロントチャネルとバックチャネルのログアウトでは、OP がセッションを終えるときに、そのセッションでログインした RP へ知らせます。
そのためには、どの RP がログインしたかを OP が覚えておく必要があります。
覚え方によって、ストアを自分で実装している利用者の手間と、今あるデータベースへの入れ方が変わります。
5 つの案を比べたので、どれにするかを選んでください。

## 判断してほしいこと

- 「比べた案」の案 A から案 E のどれにするか。
- 案に無い形がよければ、その形。

2026-12-15 に、会話で問い 5 として尋ねました。
答えはまだです。
答えを待つ間は、このケースと、ストアの契約と 3 つのストアの実装を実装しません。

## いま見ているところ

図の「セッションにログインしたクライアントを記録する」と「セッションを終える」の 2 つの箱です。
[親の実装方針](../) のコードでは、認可エンドポイントと同意の画面の 4 か所が、トークンを渡すときに `recordLoggedInClient()` でクライアントを記録します。
ログアウトのエンドポイントがセッションを終えるときは、`endBrowserSession()` が記録を読んでから、セッションと一緒に消します。
このケースは、その 2 つの関数が読み書きする記録を、どのストアにどの形で置くかを決めます。
記録したクライアントへどの場面で知らせるかは、次のケース [ログアウトを知らせる場面](../notification-trigger/) が決めます。

## したこと

まだ合意していないので、実装していません。
次の提案（比べた案の案 A）を載せています。

基本のストア契約 `BrowserSessionStorage`（`apps/hono/src/oidc-provider/store.ts`）に、2 つのメソッドを足します。

- `addClient(sessionId, clientId)`：セッションに、ログインしたクライアントを記録する。同じクライアントを二度記録しても、一つとして扱う。
- `listClients(sessionId)`：セッションに記録したクライアントの ID を返す。記録が無ければ空の配列を返す。

今ある `delete(sessionId)` は、セッションと一緒に、そのセッションの記録も消すようにします。

生成する 3 つのストアには、次のように記録します。

- memory：セッション ID をキーにした `Map` に、クライアント ID の `Set` を置く。
- KV：キー `oidc:browser_session_clients:<セッション ID>` に、クライアント ID の JSON の配列を置く。有効期間は、セッションのレコードと同じく付けない。
- SQL：`session_id` と `client_id` の組を主キーにしたテーブル `browser_session_clients` を足す。

記録はセッション ID ごとに持ち、エンドユーザーごとには持ちません。
記録されるのは、3 つの機能（`session-management`、`frontchannel-logout`、`backchannel-logout`）のどれかを有効にした OP で、認可エンドポイントか同意の画面でトークンを受け取ったクライアントです。
3 つの機能を有効にしない OP でも、2 つのメソッドはストアの契約にあり、SQL のテーブルもスキーマにあります。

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

まだ実装していないので、テストはありません。
案 A で実装するときは、次のテストを書く予定です。

- `apps/hono/src/oidc-provider/db/memory/stores.test.ts`、`db/kv/stores.test.ts`、`db/sql/stores.test.ts`（Next.js の `apps/nextjs/src/app/_oidc-provider/db/` の同じファイルも）：同じクライアントを 2 回記録しても `listClients()` が 1 つだけ返すこと、2 つのクライアントを記録すると両方を返すこと、記録の無いセッションに空の配列を返すこと、`delete()` の後はセッションも記録も残らないことを確かめる。
- `db/sql/schema.test.ts`（Hono と Next.js）：スキーマが作るテーブルの一覧に `browser_session_clients` があることを確かめる。
- `apps/hono/src/oidc-provider/logged-in-clients.test.ts`（新しいファイル）：機能のどれかがセッションを RP に示すときに記録すること、セッション ID が無いときと、どの機能もセッションを RP に示さないとき（`features/enabled.ts` を差し替える）に記録しないことを確かめる。
- 認可エンドポイントの `endpoints/authorize/steps/issue-authorization-code.test.ts`、インプリシットフローとハイブリッドフローの `response-type.test.ts`、同意の `endpoints/consent/steps/record-consent.test.ts`：トークンを渡した後に、セッションの `listClients()` にそのクライアントがあることを確かめる。

OIDF Conformance Suite では、次の 2 つのモジュールが、この記録を通して確かめます。
どちらも、普通の認可のフローの後に、`id_token_hint`、`post_logout_redirect_uri`、`state` を付けて、エンドユーザーをログアウトのエンドポイントへ送ります。
認可のときにクライアントを記録していなければ、OP はそのクライアントへ知らせないので、どちらのモジュールも通りません。

- `oidcc-frontchannel-rp-initiated-logout`：クライアントの `frontchannel_logout_uri` が読み込まれること、その `iss` が OP の発行者で、`sid` が ID Token の `sid` と合うこと（`ValidateFrontchannelLogoutIss`、`CheckIdTokenSidMatchesFrontChannelLogoutRequest`）、`post_logout_redirect_uri` へ同じ `state` を付けて戻ること（`CheckPostLogoutState`）を検査します。最後に `prompt=none` の認可リクエストを送り、ユーザーの操作を求めるエラーが返ることも検査します。
- `oidcc-backchannel-rp-initiated-logout`：クライアントの `backchannel_logout_uri` に logout token が POST されること、その署名と claim が正しく、`sub` と `sid` が ID Token と合うこと（`ValidateLogoutTokenSignature`、`ValidateLogoutTokenClaims`、`CheckIdTokenSubMatchesLogoutToken`、`CheckIdTokenSidMatchesLogoutToken`）を検査します。戻り先と `prompt=none` の検査は、フロントチャネルのモジュールと同じです。

どちらのモジュールも、記録の置き場所の違い（案 A から案 E）は見分けません。
この対応の実装を、まだ Suite で走らせてはいません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 5 の、基本のストア契約 BrowserSessionStorage にクライアントの追加と一覧を足し、SQL にテーブルを、KV にキーを足す案でよい。

## 経緯

- この対応の PR で、記録を足した。
