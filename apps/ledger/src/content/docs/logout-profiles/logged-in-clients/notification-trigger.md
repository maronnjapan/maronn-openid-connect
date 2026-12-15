---
title: "ログアウトを知らせる場面"
description: OP のブラウザのセッションが消えるどの場面で、そのセッションに記録したクライアントへフロントチャネルとバックチャネルのログアウトを知らせるかを決めたケース。ログアウトのエンドポイントがセッションを終えたときだけ知らせる案 A で実装した。
status: implemented
assessment: needs-choice
specs:
  - OIDC Back-Channel Logout 1.0 §2.3
  - OIDC Front-Channel Logout 1.0 §3
  - OIDC RP-Initiated Logout 1.0 §2
  - OIDC RP-Initiated Logout 1.0 §3
  - OIDC Core 1.0 §3.1.2.1
focus: [ endSession, backchannel, frontchannel ]
tests:
  - 'apps/hono/src/oidc-provider/session-end.test.ts › endBrowserSession › should delete the session and hand its sid, End-User and clients to the session.ended hook'
  - 'apps/hono/src/oidc-provider/session-end.test.ts › endBrowserSession › should return the cookies and the front-channel logout URIs of the hooks in the order of the features'
  - 'apps/hono/src/oidc-provider/session-end.test.ts › endBrowserSession › should leave out a hook that throws, go on with the next feature and log only the id of the feature'
  - 'apps/hono/src/oidc-provider/session-end.test.ts › endBrowserSession › should delete the clients of a session the store no longer has, and call no hook'
  - 'apps/hono/src/oidc-provider/session-end.test.ts › endBrowserSession › should delete nothing and call no hook for %s'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › sessionEndedOf › should hand the dependencies and the ended session to every feature, and join what they return in the order of the features'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › sessionEndedOf › should call a feature only after the one before it has finished'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › sessionEndedOf › should return no cookie and no URI when no feature has an ended hook'
  - 'apps/hono/src/oidc-provider/features/feature.test.ts › sessionEndedOf › should reject with the error an ended hook throws'
  - 'apps/nextjs/src/app/_oidc-provider/features/feature.test.ts › sessionEndedOf › should hand the dependencies and the ended session to every feature, and join what they return in the order of the features'
  - 'apps/nextjs/src/app/_oidc-provider/features/feature.test.ts › sessionEndedOf › should call a feature only after the one before it has finished'
  - 'apps/nextjs/src/app/_oidc-provider/features/feature.test.ts › sessionEndedOf › should return no cookie and no URI when no feature has an ended hook'
  - 'apps/nextjs/src/app/_oidc-provider/features/feature.test.ts › sessionEndedOf › should reject with the error an ended hook throws'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should delete the session and clear its cookie for a valid hint of the session user'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should add the cookies and the front-channel logout URIs of the features to the outcome'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should log the browser out when a feature fails at the ended session'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Confirmation › should ask for confirmation and keep the session without an id_token_hint'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.test.ts › approveLogout › Confirmed › should add the cookies and the front-channel logout URIs of the features to a redirect and to completed'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.test.ts › approveLogout › Confirmed › should log the browser out when a feature fails at the ended session'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.test.ts › approveLogout › Confirmed › should answer completed the same way when the browser has no session'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.test.ts › approveLogout › Invalid confirmation › should answer invalid_confirmation and keep the session without the confirmation cookie'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should tell the clients of the session the logout endpoint ended, with the sid of their ID Tokens'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should answer the logout endpoint with a page that opens the logout URI of the client of the session with iss and sid'
  - 'apps/hono/src/oidc-provider/endpoints/login/steps/discard-session-for-fresh-login.test.ts › discardSessionForFreshLogin › should discard the hand-off and the browser session for prompt=login'
  - 'apps/hono/src/oidc-provider/endpoints/login/steps/discard-session-for-fresh-login.test.ts › discardSessionForFreshLogin › should discard them for prompt=select_account'
  - 'apps/hono/src/oidc-provider/endpoints/login/pipeline.test.ts › submitLogin › Authenticated › should call no session.ended hook and notify no client of the browser session prompt=%s discards'
conformance:
  - oidcc-frontchannel-rp-initiated-logout
  - oidcc-backchannel-rp-initiated-logout
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

記録したクライアントへ、OP がどの場面でログアウトを知らせるかを決めたページです。
この OP でブラウザのセッションが消える場面は 2 つあります。
ログアウトのエンドポイントがセッションを終えるときと、`prompt=login` か `select_account` の認可リクエストで、ログインの前に今のセッションを捨てるときです。
3 つの案を比べて人が案を選び、その案のとおりに実装した経緯を、ここに残しました。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 6 として尋ね、実装の前に、人が「案 A」を選びました。
ログアウトのエンドポイントがセッションを終えたときだけ知らせ、`prompt=login` や `select_account` で前のセッションを捨てるときは知らせない案で、そのとおりに実装しました。

次の点は、合意したときの案 A の説明に書いていませんでした。
実装のときに「したこと」と「確かめ方」へ足したので、これでよいかを確かめてください。

- 機能の `session.ended` が投げたエラーは、ログアウトを止めません。投げた機能の分を除いて次の機能を呼び、`console.warn` には機能の ID だけを書きます。セッションはもう削除しているので、エラーでログアウトのエンドポイントが失敗すると、ログアウトしたのに失敗したように見えるからです。

`prompt=login` と `select_account` で前のセッションを捨てるときに知らせないことは、計画ではログインのテストで確かめるとしていました。
このテストは、実装の後に足しました（「確かめ方」）。

## いま見ているところ

図の「セッションを終える」と、その後に続く「logout token を POST する」と「iframe で開く」の箱です。
[親の実装方針](../) のコードでは、base の `session-end.ts` の `endBrowserSession()` が、セッションに記録したクライアントを読み、セッションを消してから、機能の `session.ended` を呼びます。
バックチャネルの機能はそこで logout token を送り、フロントチャネルの機能は iframe で開く URI を返します。
このケースは、`endBrowserSession()` をどこから呼ぶか、つまり、セッションが消えるどの場面で知らせるかを決めました。
記録をどのストアにどう置くかは、前のケース [ログインしたクライアントの記録の置き場所](../client-record-store/) が決めました。

## したこと

ログアウトのエンドポイントがセッションを終えたときだけ、記録したクライアントへ知らせるようにしました。
セッションを終えるのは、次の 2 つの道です。

- `processEndSessionRequest()`：`id_token_hint` がいまのセッションのエンドユーザーを示し、確認なしでログアウトするとき。
- `approveLogout()`：エンドユーザーが確認画面でログアウトを承認したとき。

どちらの道も、`endBrowserSession()` でセッションを終え、機能の `session.ended` が終わるのを待ってから、`post_logout_redirect_uri` へのリダイレクトか、ログアウトした画面を返します。
`endBrowserSession()` は、セッションのエンドユーザーと記録したクライアントを読んでからセッションを削除し、その後で、有効な機能を機能の順に一つずつ呼びます。
機能に渡すのは、セッション ID、ID Token と同じ `sid`、エンドユーザー、記録したクライアントです。
確認画面を返すときと、承認の確認が一致しないときは、セッションを終えないので、機能を呼びません。

知らせる先は、終えたセッションに記録したクライアントだけです。
同じエンドユーザーがほかのブラウザで持つセッションは終わらないので、そのセッションの RP には知らせません。
ストアにセッションがもう無いとき（承認のときに、すでにログアウトしていたなど）は、残っていた記録を消すだけで、機能を呼びません。
logout token の `sub` に入れるエンドユーザーが分からないからです。
セッション ID が無いときと空のときは、何も消さず、機能も呼びません。

機能の `session.ended` が投げたエラーは、ログアウトを止めません。
`endBrowserSession()` は、投げた機能の分を除いて次の機能を呼び、`console.warn` に機能の ID だけを書きます。
エラーの内容は、クライアントの URI やトークンを含みうるので書きません。

`prompt=login` か `select_account` の認可リクエストで、ログインのステップ `discardSessionForFreshLogin()` が今のセッションを捨てるときは、知らせません。
このステップは、ストアの `delete()` を呼ぶだけで、`endBrowserSession()` を呼びません。
捨てたセッションの記録は、`delete()` がセッションと一緒に消します。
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

先頭の `tests` 欄のテストで、次のことを確かめています。

- `session-end.test.ts`：`endBrowserSession()` が、セッションを消した後に、セッション ID、`sid`、エンドユーザー、記録したクライアントを機能に渡すこと、機能が返した Cookie と URI を機能の順に返すこと、投げた機能を除いて次の機能を呼び、機能の ID だけを書くこと、ストアにセッションが無いときと、セッション ID が無いか空のときに機能を呼ばないことを確かめています。テストの中で `features/enabled.ts` を差し替え、`session.ended` を持つ機能を置きます。
- `features/feature.test.ts`（Hono と Next.js）：`sessionEndedOf()` が、機能の `ended` を機能の順に、前の機能が終わってから呼び、返った Cookie と URI をつなげて返すこと、どの機能も `ended` を持たなければ空の配列を返すこと、`ended` が投げたエラーをそのまま投げることを確かめています。
- `process-end-session-request.test.ts`：確認なしでログアウトするときに、セッションを消し、機能の Cookie と URI を結果に入れること、機能が投げてもログアウトすることを確かめています。確認画面を返すときは、セッションが残ることを確かめています。
- `approve-logout.test.ts`：承認されたときに、リダイレクトでも完了の画面でも、機能の Cookie と URI を結果に入れること、機能が投げてもログアウトすることを確かめています。ブラウザがセッションの Cookie を送らないときは、セッションがあるときと同じ種類の結果と Cookie を返し、ストアのセッションに触れないこと、確認が一致しないときは、セッションが残ることを確かめています。
- `backchannel-logout/feature.test.ts` と `frontchannel-logout/feature.test.ts`：クライアントを記録したセッションの Cookie と、そのクライアントの `id_token_hint` を付けて `/logout` に送ると、そのクライアントの `backchannel_logout_uri` に logout token が POST されること、ログアウトの画面がそのクライアントの `frontchannel_logout_uri` を iframe で開くことを確かめています。どちらも、`sid` が ID Token と同じ値であることを確かめます。
- `discard-session-for-fresh-login.test.ts`：`prompt=login` と `select_account` で、ログインのステップが今のセッションを捨てることを確かめています。
- `endpoints/login/pipeline.test.ts`：`prompt=login` と `select_account` の 2 つで、ログインのパイプライン `submitLogin()` を前のセッションの Cookie を付けて通し、前のセッションを捨てるときに知らせないことを確かめています。前のセッションには、`backchannel_logout_uri` を登録したクライアントを記録しておきます。`features/enabled.ts` の機能の一覧は差し替えず、`session.ended` を持つ機能（Hono の生成元のアプリでは、バックチャネル、フロントチャネル、セッション管理の 3 つ）のフックを `vi.spyOn` で包みます。そのうえで、どのフックも呼ばれないことと、RP へ送る `outboundFetch` が呼ばれないことを確かめます。新しいセッションの Cookie だけを付けて認証を終えること、前のセッションとその記録が消えることも確かめます。

Next.js の `session-end.ts` には、テストを置いていません。
Hono のファイルと同じ内容なので、Hono のテストが確かめます。

OIDF Conformance Suite では、次の 2 つのモジュールが、ログアウトのエンドポイントで知らせることを確かめます。
どちらも、普通の認可のフローの後に、正しい `id_token_hint` と登録した `post_logout_redirect_uri` を付けてエンドユーザーをログアウトのエンドポイントへ送るので、確認なしでログアウトする道を通ります。
通知と戻り先へのリダイレクトは、どちらが先に届いても、両方が届くのを待ってから検査します。
届く順は検査しません。

- `oidcc-frontchannel-rp-initiated-logout`：クライアントの `frontchannel_logout_uri` が読み込まれ、`post_logout_redirect_uri` へ戻ることを検査し、その後の `prompt=none` の認可リクエストに、ユーザーの操作を求めるエラーが返ることを検査します。
- `oidcc-backchannel-rp-initiated-logout`：クライアントの `backchannel_logout_uri` に logout token が POST され、`post_logout_redirect_uri` へ戻ることを検査し、その後の `prompt=none` の認可リクエストに、同じエラーが返ることを検査します。

どちらのモジュールも、確認画面で承認する道と、`prompt=login` で前のセッションを捨てる場面は通らないので、案 A、案 B、案 C を見分けません。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、どちらのモジュールも、6 つの `response_type` のどれでも PASSED になりました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 6 の、ログアウトのエンドポイントでセッションを終えたときだけ、フロントチャネルとバックチャネルの通知を送る案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
