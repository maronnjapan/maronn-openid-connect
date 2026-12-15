---
title: "sid の作り方"
description: ID Token とログアウトの通知に入れる sid の値を、OP がブラウザのセッションからどう作るかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Back-Channel Logout 1.0 §2.1
  - RFC 6749 §A.1
  - RFC 6749 §A
  - OIDC Back-Channel Logout 1.0 §2.6
focus: [ idtoken ]
tests:
  - 'apps/hono/src/oidc-provider/session.test.ts › sessionIdClaimOf › should give the same sid for the same session id, and another one for another session id'
  - 'apps/hono/src/oidc-provider/session.test.ts › sessionIdClaimOf › should be the unpadded base64url of the SHA-256 of sid: and the session id'
  - 'apps/hono/src/oidc-provider/session.test.ts › sessionIdClaimOf › should differ from the plain SHA-256 of the session id'
  - 'apps/hono/src/oidc-provider/logged-in-clients.test.ts › idTokenSidOf › should return the sid of the session when a feature identifies the browser sessions'
  - 'apps/hono/src/oidc-provider/session-end.test.ts › endBrowserSession › should delete the session and hand its sid, End-User and clients to the session.ended hook'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should tell the clients of the session the logout endpoint ended, with the sid of their ID Tokens'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should answer the logout endpoint with a page that opens the logout URI of the client of the session with iss and sid'
conformance:
  - oidcc-frontchannel-rp-initiated-logout
  - oidcc-backchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

`sid` の値を、OP がブラウザのセッションからどう作るかを決めたページです。
仕様は `sid` が満たすべき性質を定めていますが、作り方は定めていません。
4 つの案を比べ、人が選んだ案 A のとおりに実装しました。
読むと、実装した作り方と、ほかの案を採らなかった理由が分かります。
作り方は、親の実装方針 [ID Token に sid を入れる](../) の `sessionIdClaimOf()` の中身です。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 4 として尋ね、人が案 A を選びました。
`sid:` とセッション ID をつないだ文字列の SHA-256 から `sid` を作り、ストアの保存の形を変えない案で、そのとおりに実装しました。
会話で示したのは案 A と案 B で、セッション ID をそのまま使えない理由もそこで伝えました。
案 C は、その理由を比べるために書いた案で、案 D は、この記録で足した案です。
このケースで、人に判断してほしいことは残っていません。

## いま見ているところ

図の「ID Token を発行する」の箱の中の、`sid` の値を作るところです。
親の実装方針の「sid を計算する関数を共有の session.ts に足した」で示した `sessionIdClaimOf()` から出てきた検討です。
この関数は、ブラウザのセッション ID を受け取り、`sid` の値を返します。
ID Token に入れる値は、`logged-in-clients.ts` の `idTokenSidOf()` がこの関数で計算し、ID Token を署名する 3 か所に渡ります。
ログアウトの側では、base の `endBrowserSession()`（`session-end.ts`）がこの関数を呼び、logout token とフロントチャネルの iframe の URI に同じ値が入ります。

どの ID Token に `sid` を入れるかは [ID Token に sid を入れる](../sid-in-id-token/) が、`offline_access` の refresh token の扱いは [offline の refresh token で出す ID Token の sid](../offline-refresh-sid/) が決めています。
このケースは、入れる値だけを決めます。
問い 9 のケース [OP のブラウザ状態の置き場所](../../session-management/browser-state-cookie/) は、check_session_iframe に読ませる値を、HttpOnly でない Cookie に置く案を比べました。
2026-12-15 に人が選んだ案 A では、同じセッション ID から、`sid` と同じ手順で、前に付ける文字列だけを `browser-state:` に変えた別の値を置きます。
そのため、Cookie に置く値は `sid` と違い、このケースで決めた作り方も変わりませんでした。

## したこと

人が選んだ案 A を、次のとおり実装しました。

`sid` は、`sid:` とブラウザのセッション ID をつないだ文字列の SHA-256 を、パディングなしの base64url で表した 43 文字です。
セッション ID は `session_id` の Cookie の値で、32 バイトの乱数を base64url で表した文字列です。
OP は `sid` を保存せず、使うたびにセッション ID から計算します。

- 認可エンドポイントと同意の画面では、そのブラウザのセッション ID（Cookie から読んだもの、またはログインのステップが作ったもの）から計算します。
- トークンエンドポイントでは、認可コードかオンラインの refresh token に保存したセッション ID から計算します。
- ログアウトのエンドポイントでは、Cookie から読んだセッション ID から計算します。

同じセッション ID からは同じ値が出るので、ID Token とログアウトの通知の `sid` が揃います。
`sid` のためには、ストアの契約（`BrowserSessionStorage`）、SQL のテーブル、KV のレコードを変えていません。
ストアの契約には、問い 5 のケース [ログインしたクライアントの記録の置き場所](../../logged-in-clients/client-record-store/) で人が選んだ案 A で、クライアントを記録するメソッドが足されました。
`sid` を作るときは、そのメソッドを使いません。

## 根拠

実装するのは、`sessionIdClaimOf()` が、ブラウザのセッション ID から `sid` の値を作ることです。
これを決めるには、次の 3 つを仕様で確かめる必要がありました。

1. `sid` が満たすべき性質
2. `sid` に使える文字
3. ID Token を発行するときと、ログアウトを知らせるときで、`sid` が同じでなければならないか

**なぜこの条文を引くか**：`sid` の定義は、Back-Channel Logout 1.0 §2.1 にあります。
定義の前の文は、同じ定義が ID Token と logout token の両方に使われることも書いているので、続けて引きます。

> The "sid" (session ID) Claim used in ID Tokens and as a Logout Token
> parameter has the following definition (which is identical to the
> corresponding definition in OpenID Connect Front-Channel Logout 1.0
> [OpenID.FrontChannel]):
>
> sid
>
> OPTIONAL.  Session ID - String identifier for a Session.  This
> represents a Session of a User Agent or device for a logged-in
> End-User at an RP.  Different "sid" values are used to identify
> distinct sessions at an OP.  The "sid" value need only be unique
> in the context of a particular issuer.  Its contents are opaque to
> the RP.  Its syntax is the same as an OAuth 2.0 Client Identifier.
>
> — OIDC Back-Channel Logout 1.0 §2.1

**この条文から決まること**：`sid` は、異なるセッションに異なる値を使い、issuer の中で一意であればよく、中身は RP にとって意味を持ちません（opaque）。
中身が RP にとって意味を持たないので、OP はどんな方法で値を作ってもよく、条文は作り方を決めていません。
セッション ID をそのまま使うことも、条文は禁じていません。
セッション ID をそのまま使えないのは、この OP の作りによります。
`session_id` の Cookie の値を持つリクエストには、OP のセッション resolver がそのセッションを返し、SSO で認可コードが発行されるからです。
4 つの案は、どれも、異なるセッションに異なる値を使い、issuer の中で一意になります。

**なぜこの条文を引くか**：`sid` の構文は、OAuth 2.0 のクライアント識別子と同じとされています。
クライアント識別子の構文は、RFC 6749 の付録 A.1 が定めています。

> The "client_id" element is defined in Section 2.3.1:
>
>   client-id     = *VSCHAR
>
> — RFC 6749 §A.1

**この条文から決まること**：クライアント識別子は、`VSCHAR` の文字を 0 個以上並べたものです。
そのため、`sid` に使える文字は `VSCHAR` に限られます。

**なぜこの条文を引くか**：`VSCHAR` の定義は、付録 A の冒頭に並ぶ共通の定義の最初にあります。
`sid` に関わるのは `VSCHAR` だけなので、その定義までを引きます。

> Some of the definitions that follow use these common definitions:
>
>   VSCHAR     = %x20-7E
>
> — RFC 6749 §A

**この条文から決まること**：`VSCHAR` は `%x20-7E`、つまり空白から `~` までの ASCII の文字です。
base64url の文字（英大文字、英小文字、数字、`-`、`_`）は、どれもこの範囲に入ります。
案 A の値も、案 B で乱数を base64url で表した値も、案 C のセッション ID も、この構文を満たします。

**なぜこの条文を引くか**：ID Token の `sid` とログアウトの通知の `sid` が同じでなければならないかは、通知を受けた RP が何をするかで決まります。
Back-Channel Logout 1.0 §2.6 は、RP が logout token を検証する手順を並べています。
その 11 番目が `sid` を扱い、手順の後の段落が、検証に失敗したときの扱いを書いているので、続けて引きます。

> 11.  Optionally verify that any "sid" Logout Token Claim matches the
>      "sid" Claim in an ID Token issued for the current session or a
>      recent session of this RP with the OP.
>
> If any of the validation steps fails, reject the Logout Token and
> return an HTTP 400 Bad Request error.  Otherwise, proceed to perform
> the logout actions.
>
> — OIDC Back-Channel Logout 1.0 §2.6

**この条文から決まること**：RP は、logout token の `sid` が、いまのセッションか最近のセッションで発行された ID Token の `sid` と合うかを確かめてよいとされています。
確かめた RP は、合わなければ logout token を拒否し、400 を返して、ログアウトをしません。
そのため、OP は、ID Token を発行したときと、後でログアウトを知らせるときに、同じセッションから同じ `sid` を出す必要があります。
案 A は同じセッション ID から毎回計算し、案 B は保存した値を読むので、どちらも同じ値になります。

引いた条文を合わせて読むと、`sid` の性質、文字、ID Token と通知で同じ値にすることは決まりますが、値の作り方には選ぶ余地が残ります。
選ぶときに比べるのは、セッション ID を外へ出さないこと、保存の形を変えないこと、RP どうしが `sid` を突き合わせられることの 3 つです。

## 比べた案

- **案 A（推奨）**：`sid` を、`sid:` とセッション ID をつないだ文字列の SHA-256 から作る。保存せず、使うたびに計算する。ストアの契約、SQL のテーブル、KV のレコードを変えずに、認可エンドポイント、トークンエンドポイント、ログアウトのエンドポイントのどこでも同じ値を出せる。セッション ID は 32 バイトの乱数なので、`sid` から元のセッション ID を探すことはできず、`sid` が ID Token や通知で RP に渡っても、セッションは渡らない。`sid` のためには、利用者が自分で書いたストアに手を入れずに済む。失うものは 2 つある。1 つは、`sid` がセッション ID に縛られることで、計算式を後の版で変えると、版をまたいだセッションでは、ログアウトの通知の `sid` が前に発行した ID Token の `sid` と合わなくなる。もう 1 つは、同じセッションでログインしたどの RP にも同じ `sid` が渡るので、RP どうしが値を突き合わせれば、同じブラウザのセッションだと分かることである（これは案 B も同じ）。サーバーの鍵を使う HMAC にする形も考えられるが、元が 32 バイトの乱数なので鍵を足しても守れるものは増えず、鍵の設定と配布が増えるだけなので採らない。
- **案 B**：ログインしたときに乱数の `sid` を作り、セッションと一緒に保存する。`sid` がセッション ID から独立し、計算式に縛られない。その代わり、`BrowserSessionInfo` に `sid` を足し、SQL では `browser_sessions` に列を足し、KV では `BrowserSessionRecord` を変える。SQL のスキーマは `CREATE TABLE IF NOT EXISTS` で作るので、すでにあるデータベースには列が足されず、利用者が自分で列を足すことになる。ストアを自分で実装している利用者も、新しいメンバーを保存し直す必要がある。セッションを作る場所（ログインの `establishBrowserSession()`、CIBA とデバイス認可グラントのログインで `browserSessionStore.set()` を呼ぶ 2 か所）のすべてで `sid` を作る。トークンエンドポイントは認可コードや refresh token に保存したセッション ID しか持たないので、`sid` を得るためにセッションを読むか、認可コードにも `sid` を保存することになる。
- **案 C**：セッション ID を、そのまま `sid` にする。計算も保存の変更も要らない。その代わり、ブラウザのセッションそのものを外へ出すことになる。セッション ID を持つリクエストには、OP が SSO で認可コードを発行する。ID Token は RP に渡り、インプリシットフローとハイブリッドフローでは URL のフラグメントや `form_post` の本文で運ばれ、`GET /logout` の `id_token_hint` としてクエリ文字列に入る。フロントチャネルでは iframe の URI に入り、人が問い 9 のケースの案 B を選べば、HttpOnly でない Cookie にも入る。そのどこかから漏れれば、そのセッションを乗っ取られる。
- **案 D**：`sid` を、セッション ID とクライアント ID をつないだ文字列の SHA-256 から作り、RP ごとに違う値にする。案 A の得るものに加えて、RP どうしが `sid` を突き合わせても、同じセッションだと分からない。ログアウトの側は、セッションに記録したクライアントごとに値を計算すればよい。その代わり、問い 9 のケースの案 B のように、ブラウザに一つの値を置いて check_session_iframe に読ませる用途には、`sid` をそのまま使えず、別の値を作ることになる（問い 9 で出し直した案 A は、もともと `sid` と別の値を置く）。計算する場所のすべてで、クライアント ID を渡す必要もある。

## 確かめ方

人が選んだ案 A を、先頭の `tests` 欄に挙げた Hono のテストで確かめています。
Next.js の雛形の同じファイルにはテストが無く、2 つの木のファイルは同じ内容なので、Hono のテストが両方の内容を確かめます。

- `session.test.ts` の `sessionIdClaimOf`：同じセッション ID から 2 回計算すると同じ値になり、異なるセッション ID からは異なる値になることを確かめます。値が、テストの中で `node:crypto` で計算した `sid:` とセッション ID の SHA-256 の base64url と一致し、base64url の文字だけの 43 文字で、セッション ID を含まないことも確かめます。前置きの無いセッション ID の SHA-256 と違う値になることも確かめます。
- `logged-in-clients.test.ts` の `idTokenSidOf`：ID Token に入れる値が、同じセッション ID の `sessionIdClaimOf()` の値であることを確かめます。
- `session-end.test.ts` の `endBrowserSession`：ログアウトのエンドポイントが機能に渡す `sid` が、終えたセッションのセッション ID の `sessionIdClaimOf()` の値であることを確かめます。
- `backchannel-logout/feature.test.ts` と `frontchannel-logout/feature.test.ts`：ログアウトのエンドポイントにリクエストを送り、logout token の `sid` と、iframe の URI の `sid` パラメータが、同じセッション ID の `sessionIdClaimOf()` の値であることを確かめます。

OIDF Conformance Suite の 2 つの検査は、ID Token の `sid` と、ログアウトのときに OP が送る `sid` を照らします。
ID Token は認可やトークンのリクエストのときに、通知はログアウトのリクエストのときに作られるので、作り方がどちらでも同じ値を出せているかを確かめられます。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、どちらのモジュールも、6 つの `response_type` のどれでも PASSED になり、`sid` を照らす検査（`CheckIdTokenSidMatchesFrontChannelLogoutRequest`、`CheckIdTokenSidMatchesLogoutToken`）も通りました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

- `oidcc-frontchannel-rp-initiated-logout`：OP が開いた RP の `frontchannel_logout_uri` の `sid` パラメータが、最後に受け取った ID Token の `sid` と同じであることを検査します。
- `oidcc-backchannel-rp-initiated-logout`：OP が送った logout token に `sid` があれば、最後に受け取った ID Token の `sid` と同じであることを検査します。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 4 の、セッション ID の SHA-256 から sid を作り、保存の形を変えない案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
