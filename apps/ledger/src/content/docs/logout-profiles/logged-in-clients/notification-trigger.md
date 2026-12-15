---
title: "ログアウトを知らせる場面"
description: OP のブラウザのセッションが消えるどの場面で、そのセッションに記録したクライアントへフロントチャネルとバックチャネルのログアウトを知らせるかを決めるケース。
status: agreed
assessment: needs-choice
specs:
  - OIDC Back-Channel Logout 1.0 §2.3
  - OIDC Front-Channel Logout 1.0 §3
  - OIDC RP-Initiated Logout 1.0 §2
  - OIDC RP-Initiated Logout 1.0 §3
  - OIDC Core 1.0 §3.1.2.1
focus: [ endSession, backchannel, frontchannel ]
conformance:
  - oidcc-frontchannel-rp-initiated-logout
  - oidcc-backchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

記録したクライアントへ、OP がどの場面でログアウトを知らせるかを選ぶためのページです。
この OP でブラウザのセッションが消える場面は 2 つあります。
ログアウトのエンドポイントがセッションを終えるときと、`prompt=login` か `select_account` の認可リクエストで、ログインの前に今のセッションを捨てるときです。
3 つの案を比べたので、どれにするかを選んでください。

## 判断してほしいこと

- 「比べた案」の案 A、案 B、案 C のどれにするか。
- 案に無い形がよければ、その形。

2026-12-15 に、会話で問い 6 として尋ねました。
答えはまだです。
答えを待つ間は、このケースと、セッションを終えるときに機能を呼ぶ部分（親の実装方針の `endBrowserSession()` と、その呼び出し）を実装しません。

## いま見ているところ

図の「セッションを終える」と、その後に続く「logout token を POST する」と「iframe で開く」の箱です。
[親の実装方針](../) のコードでは、`endBrowserSession()` が、セッションに記録したクライアントを読み、セッションを消してから、機能の `session.ended` を呼びます。
バックチャネルの機能はそこで logout token を送り、フロントチャネルの機能は iframe で開く URI を返します。
このケースは、`endBrowserSession()` をどこから呼ぶか、つまり、セッションが消えるどの場面で知らせるかを決めます。
記録をどのストアにどう置くかは、前のケース [ログインしたクライアントの記録の置き場所](../client-record-store/) が決めます。

## したこと

まだ合意していないので、実装していません。
次の提案（比べた案の案 A）を載せています。

ログアウトのエンドポイントがセッションを終えたときだけ、記録したクライアントへ知らせます。
セッションを終えるのは、次の 2 つの道です。

- `processEndSessionRequest()`：`id_token_hint` がいまのセッションのエンドユーザーを示し、確認なしでログアウトするとき。
- `approveLogout()`：エンドユーザーが確認画面でログアウトを承認したとき。

どちらの道も、機能の `session.ended` が終わるのを待ってから、`post_logout_redirect_uri` へのリダイレクトか、ログアウトした画面を返します。
知らせる先は、終えたセッションに記録したクライアントだけです。
同じエンドユーザーがほかのブラウザで持つセッションは終わらないので、そのセッションの RP には知らせません。
承認のときにブラウザのセッションがもう無ければ、知らせる先も無いので、何も知らせません。

`prompt=login` か `select_account` の認可リクエストで、ログインのステップ `discardSessionForFreshLogin()` が今のセッションを捨てるときは、知らせません。
捨てたセッションの記録は、セッションと一緒に消えます。
この OP のブラウザのセッションには有効期限が無いので、期限切れで終わる場面はありません。

## 根拠

実装しているのは、記録したクライアントへの通知を、セッションが消えるどの場面で送るかです。
これを決めるには、2 つのことを確かめる必要がありました。
ログアウトの通知の仕様が、知らせる場面を決めているかと、`prompt=login` で前のセッションを捨てることが、仕様の言う「OP がエンドユーザーをログアウトさせる」ことにあたるかです。

**なぜこの条文を引くか**：まず、通知の方式を定める仕様が、知らせる場面を決めているかを確かめます。
Back-Channel Logout 1.0 は、ログインした RP を覚える理由を §2.3 の最初の文に書いています。

> OPs supporting back-channel logout need to keep track of the set of
> logged-in RPs so that they know what RPs to contact at their back-
> channel logout URIs to cause them to log out.
>
> — OIDC Back-Channel Logout 1.0 §2.3

**この条文から決まること**：OP が RP に連絡するのは、RP をログアウトさせるためです（to cause them to log out）。
どの出来事でセッションが終わったときに連絡するかは、書いていません。

**なぜこの条文を引くか**：フロントチャネルの仕様も、OP の側の振る舞いを書いた §3 の最初の文で、同じことを書いています。

> OPs supporting HTTP-based logout need to keep track of the set of
> logged-in RPs so that they know what RPs to contact at their logout
> URIs to cause them to log out.
>
> — OIDC Front-Channel Logout 1.0 §3

**この条文から決まること**：ここでも、連絡する理由は RP をログアウトさせることで、連絡する場面は書いていません。

**なぜこの条文を引くか**：知らせる場面を書いているのは、RP-Initiated Logout 1.0 の §2 です。
ログアウトのエンドポイントで OP がエンドユーザーをログアウトさせるときに、ほかの RP をどうするかを書いた段落なので、全体を引きます。

> As part of the OP logging out the End-User, the OP uses the logout
> mechanism(s) registered by the RPs to notify any RPs logged in as
> that End-User that they are to likewise log out the End-User.  RPs
> can use any of OpenID Connect Session Management 1.0
> [OpenID.Session], OpenID Connect Front-Channel Logout 1.0
> [OpenID.FrontChannel], and/or OpenID Connect Back-Channel Logout 1.0
> [OpenID.BackChannel] to receive logout notifications from the OP,
> depending upon which of these mechanisms the OP and RPs mutually
> support.  The RP initiating the logout is to be included in these
> notifications before the post-logout redirection defined in Section 3
> is performed.
>
> — OIDC RP-Initiated Logout 1.0 §2

**この条文から決まること**：OP がエンドユーザーをログアウトさせるときは、その一部として、そのエンドユーザーとしてログインしている RP に、RP が登録した方式で知らせます。
ログアウトを始めた RP も、知らせる先に含めます。
強さを表す語（MUST など）は付いていませんが、ログアウトのエンドポイントでセッションを終える 2 つの道が、知らせる場面にあたることは読み取れます。

決めていないことは 2 つあります。
1 つは、ログアウトのエンドポイントのほかで OP のセッションが終わるときにも知らせるかです。
もう 1 つは、「そのエンドユーザーとしてログインしている RP」が、終えたセッションの RP だけか、同じエンドユーザーのほかのセッションの RP も含むかです。
提案は、終えたセッションに記録した RP だけに知らせます。
ログアウトするのはそのブラウザのセッションだけで、ほかのセッションは OP に残るからです。

ログアウトを始めた RP は、終えるセッションでログインしていれば記録にあるので、知らせる先に入ります。
`prompt=login` で前のセッションを捨てた後に、前のセッションでログインした RP がログアウトを始めたときは、その RP は今のセッションの記録に無いので、知らされません。
その RP には、戻り先が登録されていれば、そこへ戻すだけになります。

**なぜこの条文を引くか**：通知とリダイレクトの順は、同じ仕様の §3 が書いています。
ログアウトのエンドポイントで知らせるなら、応答を返す前に知らせ終える必要があるかを確かめるために引きます。

> The post-logout redirection is performed after the OP has finished
> notifying the RPs that logged in with the OP for that End-User that
> they are to log out the End-User.
>
> — OIDC RP-Initiated Logout 1.0 §3

**この条文から決まること**：`post_logout_redirect_uri` へ戻すのは、RP に知らせ終えた後です。
そのため、ログアウトのエンドポイントの 2 つの道は、機能の `session.ended` が終わるのを待ってから、リダイレクトかログアウトした画面を返します。
iframe を開き終えてから戻す画面の作り方は、[フロントチャネルでログアウトを知らせる](../../frontchannel-logout/) の実装方針が決めます。

**なぜこの条文を引くか**：最後に、`prompt=login` で前のセッションを捨てることが、エンドユーザーをログアウトさせることにあたるかを確かめます。
`prompt` の値の意味は、OIDC Core 1.0 の §3.1.2.1 にある、認可リクエストのパラメータの説明に書かれています。

> login
>
> The Authorization Server SHOULD prompt the End-User for
> reauthentication.  If it cannot reauthenticate the End-User, it
> MUST return an error, typically "login_required".
>
> — OIDC Core 1.0 §3.1.2.1

**この条文から決まること**：`prompt=login` は、エンドユーザーに認証し直させるための値で、ログアウトを求める値ではありません。
この OP は、認証し直させる前に今のセッションを捨てますが（`discardSessionForFreshLogin()`）、捨てることを、この条文は求めていません。
そのため、セッションを捨てることを「OP がエンドユーザーをログアウトさせる」ことに含めるかは、OP が選ぶことになります。
`select_account` でも、この OP は同じステップでセッションを捨てるので、同じ選択になります。

引いた条文を合わせて読むと、ログアウトのエンドポイントでセッションを終えるときに知らせることは、RP-Initiated Logout 1.0 の段落から読み取れます。
`prompt=login` などで前のセッションを捨てるときに知らせるかは、どの仕様も決めていないので、選ぶ余地が残ります。

## 比べた案

- **案 A（推奨）**：ログアウトのエンドポイントがセッションを終えたとき（確認なしでログアウトしたときと、確認画面で承認されたとき）だけ知らせる。`prompt=login` や `select_account` で前のセッションを捨てるときは知らせない。得るものは、エンドユーザーがログアウトを選んだときだけ、RP からもログアウトされることである。iframe を並べる画面は、ログアウトのエンドポイントの画面だけで済む。失うものは、`prompt=login` で捨てたセッションに記録した RP が知らされず、RP の側ではログインしたまま残ることである。そのセッションの記録は一緒に消えるので、後でエンドユーザーがログアウトしても、その RP には知らせない。
- **案 B**：案 A に加えて、`prompt=login` や `select_account` で前のセッションを捨てるときにも知らせる。得るものは、OP で終わったセッションの RP が、どれも知らされることである。失うものは、エンドユーザーがログアウトを選んでいない場面で、RP からログアウトされることである。`prompt=login` を送った RP とは別の RP も、エンドユーザーが入り直しただけでログアウトされる。iframe を並べる画面を、ログインの処理の途中にも出すことになる。
- **案 C**：前のセッションを捨てるときは知らせず、その記録を新しいセッションへ移して、後でログアウトしたときに知らせる。得るものは、エンドユーザーがログアウトを選んだときに、前のセッションの RP にも知らせられることである。失うものは、通知の `sid` が新しいセッションのものになり、前のセッションの ID Token の `sid` と合わないことである。`sid` でセッションを探す RP では、どのセッションも見つからない。`select_account` で別のエンドユーザーに替わったときは、前のエンドユーザーの RP に、別のエンドユーザーの `sub` で知らせることになる。

## 確かめ方

まだ実装していないので、テストはありません。
案 A で実装するときは、次のテストを書く予定です。
「機能が呼ばれる」ことは、テストの中で `features/enabled.ts` を差し替え、`session.ended` が呼ばれたかを記録する機能を置いて確かめます。

- `apps/hono/src/oidc-provider/features/feature.test.ts`（Next.js の同じファイルも）：`sessionEndedOf()` が、機能の `session.ended` を機能の順に呼び、返った Cookie と URI をつなげて返すこと、どの機能も `ended` を持たなければ空の配列を返すことを確かめる。
- `features/rp-initiated-logout/end-session.test.ts`（新しいファイル）：`endBrowserSession()` が、セッションを消す前に記録を読み、消した後に、セッションのエンドユーザーと記録したクライアントを機能に渡すこと、セッションが無いときは機能を呼ばないことを確かめる。
- `features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts`：確認なしでログアウトするときに機能が呼ばれ、確認画面を返すときには呼ばれないことを確かめる。
- `features/rp-initiated-logout/endpoints/logout/steps/approve-logout.test.ts`：承認されたときに機能が呼ばれ、確認が一致しないとき（`invalid_confirmation`）には呼ばれないことを確かめる。
- `endpoints/login/steps/discard-session-for-fresh-login.test.ts`：`prompt=login` で今のセッションを捨てるときに、機能が呼ばれず、セッションの記録も消えることを確かめる。

OIDF Conformance Suite では、次の 2 つのモジュールが、ログアウトのエンドポイントで知らせることを確かめます。
どちらも、普通の認可のフローの後に、正しい `id_token_hint` と登録した `post_logout_redirect_uri` を付けてエンドユーザーをログアウトのエンドポイントへ送るので、確認なしでログアウトする道を通ります。
通知と戻り先へのリダイレクトは、どちらが先に届いても、両方が届くのを待ってから検査します。
届く順は検査しません。

- `oidcc-frontchannel-rp-initiated-logout`：クライアントの `frontchannel_logout_uri` が読み込まれ、`post_logout_redirect_uri` へ戻ることを検査し、その後の `prompt=none` の認可リクエストに、ユーザーの操作を求めるエラーが返ることを検査します。
- `oidcc-backchannel-rp-initiated-logout`：クライアントの `backchannel_logout_uri` に logout token が POST され、`post_logout_redirect_uri` へ戻ることを検査し、その後の `prompt=none` の認可リクエストに、同じエラーが返ることを検査します。

どちらのモジュールも、確認画面で承認する道と、`prompt=login` で前のセッションを捨てる場面は通らないので、案 A、案 B、案 C を見分けません。
この対応の実装を、まだ Suite で走らせてはいません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 6 の、ログアウトのエンドポイントでセッションを終えたときだけ、フロントチャネルとバックチャネルの通知を送る案でよい。

## 経緯

- この対応の PR で、記録を足した。
