---
title: "ログアウトの画面で、RP のログアウトの URI を iframe で開く"
description: ログアウトのエンドポイントがセッションを終えたときに、そのセッションにログインして frontchannel_logout_uri を登録したクライアントの URI を、OP がどの画面で、いつ iframe に開くかを決めるケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Front-Channel Logout 1.0 §3
  - OIDC Front-Channel Logout 1.0 §2
  - OIDC RP-Initiated Logout 1.0 §2
  - OIDC RP-Initiated Logout 1.0 §3
  - OIDC Front-Channel Logout 1.0 §4.1
focus: [ frontchannel ]
tests:
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.test.ts › frontchannelLogoutUrisOf › should return the logout URI of every client of the session that registered one, in the order of the session'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.test.ts › frontchannelLogoutUrisOf › should skip a client it does not find and a client without a logout URI'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.test.ts › frontchannelLogoutUrisOf › should skip a URI whose scheme is neither https nor http, and keep the other clients'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.test.ts › frontchannelLogoutUrisOf › should return no URI for a session without clients'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.test.ts › isOpenableFrontchannelLogoutUri › should allow an https and an http URI, with a port and a query'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/client-metadata.test.ts › isOpenableFrontchannelLogoutUri › should refuse %s'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should answer the logout endpoint with a page that opens the logout URI of the client of the session with iss and sid'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should answer the logged-out page with the iframe when the logout has no redirect target'
  - 'apps/hono/src/oidc-provider/features/frontchannel-logout/feature.test.ts › frontchannelLogout › should redirect at once when no client of the session registered a logout URI'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx › logoutRoute › should answer 302 to the registered post_logout_redirect_uri with state'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx › logoutRoute › should answer a page that opens the front-channel logout URIs in iframes and then goes to the redirect target by script'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx › logoutRoute › should answer the logged-out page with the front-channel logout iframes and no script when there is no redirect target'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx › logoutRoute › should answer the logged-out page with the front-channel logout iframes, never going to a javascript: redirect target'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx › renderLogoutNotificationPage › should answer with Referrer-Policy: no-referrer for %s'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/views.test.tsx › logoutViews › Default views › should render the logged-out screen with a hidden iframe per front-channel logout URI and no script'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/views.test.tsx › logoutViews › Default views › should render the iframes, a link without script and the script that goes to the redirect target'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect-script.test.ts › postLogoutRedirectScript › should replace the location with the URL once the page loaded, and only once'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect-script.test.ts › postLogoutRedirectScript › should replace the location with the URL after 5 seconds when the page does not load'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect-script.test.ts › postLogoutRedirectScript › should escape the characters that would end the script element or the string, and keep the URL as it is'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect-script.test.ts › postLogoutRedirectScript › should write the script in ES5 without arrow functions, let, const nor template literals'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect-script.test.ts › scriptRedirectTargetOf › should return %s as it is'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect-script.test.ts › scriptRedirectTargetOf › should return undefined for %s'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect-script.test.ts › scriptRedirectTargetOf › should return undefined for a value URL cannot parse'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should add the cookies and the front-channel logout URIs of the features to the outcome'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.test.ts › approveLogout › Confirmed › should add the cookies and the front-channel logout URIs of the features to a redirect and to completed'
  - 'apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.test.ts › respond › should redirect with 302 and the cookies when there is no front-channel logout URI'
  - 'apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.test.ts › respond › should answer a page that opens the front-channel logout URIs and then goes to the redirect target'
  - 'apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.test.ts › respond › should answer the logged-out screen with the front-channel logout iframes for a javascript: redirect target'
  - 'apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.test.ts › respond › should answer the logged-out screen with the front-channel logout iframes when there is no redirect target'
  - 'apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.test.ts › logoutNotificationScreen › should escape the URIs and the redirect target as attribute values and keep the script string safe'
  - 'apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.test.ts › logoutNotificationScreen › should go on without a meta refresh nor a submit button'
  - 'apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/screens.test.ts › logoutNotificationScreen › should answer with Referrer-Policy: no-referrer %s'
conformance:
  - oidcc-frontchannel-rp-initiated-logout
prs: [320]
---

## このページを読む目的

ログアウトのエンドポイントがセッションを終えたときに、OP が RP のログアウトの URI を、どの画面で、いつ iframe に開くかを、仕様の条文から辿るためのページです。
ログインした RP の URI を iframe で開くこと、ログアウトを求めた RP も含めること、開き終えてから `post_logout_redirect_uri` へ戻すことは、仕様が書いています。
画面の作り（見えない iframe、スクリプトで戻すこと、5 秒で待つのをやめること）と、実装で足した確かめは、仕様が書いていないところを決めたものです。
URI に付ける `iss` と `sid` は、次のケース [iframe の URI に付ける iss と sid](../iss-and-sid-parameters/) が決めています。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、合意を待たずに実装しました。
人の確認はまだです。
条文の読み方が合っているかを、次の点で確かめてください。

- セッションに記録したクライアントのうち、`frontchannel_logout_uri` を登録したクライアントのすべての URI を、iframe で開くこと。ログアウトを求めた RP も含めます。
- 確認なしでログアウトしたときと、確認画面で承認されたときの両方で開き、`post_logout_redirect_uri` へ戻すときは、iframe を開き終えてから戻すこと。
- 引いた条文は、どれも Front-Channel Logout の仕組みを説明する文で、要求の強さを表す言葉（RFC 2119 の言葉）を使っていません。この仕組みのほかのやり方を仕様が書いていないので、仕様どおりと見立てました。

次の点は、仕様が書いていないところを、実装で決めたものです。
これでよいかも見てください。
選ぶ余地があると見るなら、選ぶ必要があるケースに分けます。

- iframe を見えなくする（`hidden`）こと。
- 戻す先へは、ウィンドウの `load` の後に、スクリプトの `location.replace()` で移ること。meta refresh と `Refresh` ヘッダーは使いません。
- RP が応答しないときは、5 秒で待つのをやめて戻すこと。
- 戻す先がないときは、完了画面と同じ文言の画面に iframe を並べること。
- 戻す先のスキームが `javascript:`、`data:`、`file:`、`vbscript:`、`blob:` のどれかなら、戻さずに、完了画面と同じ文言の画面に iframe を並べること。実装のレビューで足しました。
- `https` と `http` のほかのスキームの URI を開かず、そのクライアントを飛ばすこと。設定やデータベースで登録したクライアントの URI も、この確かめを通ります。実装で足しました。
- 画面の応答に `Referrer-Policy: no-referrer` を付けること。実装のレビューで足しました。
- サードパーティのコンテンツを拒むブラウザで、RP がログアウトできなかったことを見つけてエンドユーザーに知らせる仕組みを作らないこと。

承認の POST で、ブラウザにセッションがなかったときに iframe を開かないことは、[セッションにログインしたクライアントを記録する](../../logged-in-clients/) の「判断してほしいこと」で尋ねています。

## いま見ているところ

図の「RP の frontchannel_logout_uri を iframe で開く」の箱です。
手前の「セッションを終える」で、ログアウトのエンドポイントはセッションを削除し、そのセッションに記録したクライアントの ID を、機能の `session.ended` に渡します。
親の実装方針 [フロントチャネルでログアウトを知らせる](../) の `frontchannelLogoutUrisOf()` は、そのフックとして呼ばれ、`frontchannel_logout_uri` を登録したクライアントの URI を返します。
ログアウトのエンドポイントの画面（Hono の `page.tsx` と Next.js の `screens.ts` の `respond()`）は、返った URI が一つ以上あるときに、URI ごとに iframe を置いた画面を返します。
このケースは、この 2 つのコードが、どのクライアントの URI を、どの画面で、いつ開くかを決めます。

URI に `iss` と `sid` を付けるかは、[iframe の URI に付ける iss と sid](../iss-and-sid-parameters/) が決めます。
どの場面でセッションを終えて知らせるかは、問い 6 のケース [ログアウトを知らせる場面](../../logged-in-clients/notification-trigger/) が決めます。

## したこと

OP は、次のことをするようになりました。

- ログアウトのエンドポイントがセッションを終えたときに、そのセッションに記録したクライアントのうち、`frontchannel_logout_uri` を登録したクライアントのすべてについて、その URI を iframe で開きます。ログアウトを求めた RP も、ほかの RP と同じに含めます。
- 一つのクライアントの URI は、一度だけ開きます。セッションの記録は、同じクライアントを一つとして持つからです。
- 確認なしでログアウトしたとき（`processEndSessionRequest()`）と、確認画面で承認されたとき（`approveLogout()`）の、どちらでも開きます。承認のときは、ブラウザにセッションがあったときだけ開きます。
- `post_logout_redirect_uri` へ戻すときは、302 を返す代わりに、iframe を置いた画面を 200 で返します。その画面は、ウィンドウの `load`（すべての iframe を読み終えた後）か、5 秒のどちらか早いほうで、`state` を付けた戻す先へ `location.replace()` で移ります。スクリプトが動かないブラウザのために、`noscript` の中に戻す先へのリンクも置きます。
- 戻す先がないときは、完了画面と同じ文言（「Logged out」）に、iframe を並べた画面を返します。戻す先のスキームが `javascript:`、`data:`、`file:`、`vbscript:`、`blob:` のどれかのときも、戻さずに同じ画面を返します。
- iframe は `hidden` にし、RP の応答をエンドユーザーに見せません。画面に送信のボタンは置きません。
- 見つからないクライアントと、`https` と `http` のほかのスキームの URI は飛ばし、ほかのクライアントの URI は開きます。
- 画面の応答には `Referrer-Policy: no-referrer` を付けます。画面の URL が `id_token_hint` を含むときに、その URL が `Referer` で iframe の RP や戻す先へ届かないようにするためです。
- 開く URI が一つもないとき（フロントチャネルの機能を有効にしていない OP、または URI を登録したクライアントがいないとき）は、これまでと同じに、302 か完了画面を返します。

## 根拠

実装したのは、セッションを終えたときに、ログインした RP のログアウトの URI を iframe で開く画面です。
これを決めるには、次の 4 つを仕様で確かめる必要がありました。

1. どの RP の URI を開くか
2. URI をどう開くか
3. ログアウトを求めた RP も含めるか、`post_logout_redirect_uri` へ戻すのはいつか
4. iframe の中の RP がログアウトできないときに、OP が何をするか

**なぜこの条文を引くか**：どの RP の URI を開くかは、OP の側の振る舞いを書いた Front-Channel Logout 1.0 の §3 が、最初の文で書いています。

> OPs supporting HTTP-based logout need to keep track of the set of
> logged-in RPs so that they know what RPs to contact at their logout
> URIs to cause them to log out.
>
> — OIDC Front-Channel Logout 1.0 §3

**この条文から決まること**：OP は、ログインした RP の集まりを覚え、その RP のログアウトの URI に連絡します。
連絡する先は、ログインした RP のすべてで、一部を選ぶことは書かれていません。
集まりの覚え方は、[セッションにログインしたクライアントを記録する](../../logged-in-clients/) の実装方針が決めています。
この段落の次の文は、ログインした RP のそれぞれのログアウトの URI を描く iframe のタグを並べたページを動的に作り、RP に並列に連絡すると書いています。
その文は HTML のタグをそのまま含み、台帳のサイトではタグとして描かれてしまうので、ここには引いていません。
引用の最後の行から、原文の同じ節へ移れます。

**なぜこの条文を引くか**：URI をどう開くかは、RP の側の振る舞いを書いた §2 が、OP が iframe にログアウトの URI を描くことと一緒に書いています。
RP がその要求を受けたときに何をするかも、同じ段落にあります。

> Upon receiving a request to render the logout URI
> in an iframe, the RP clears state associated with the logged-in
> session, including any cookies and HTML5 local storage.  If the End-
> User is already logged out at the RP when the logout request is
> received, the logout is considered to have succeeded.
>
> — OIDC Front-Channel Logout 1.0 §2

**この条文から決まること**：OP は、RP のログアウトの URI を iframe に描いて、RP にログアウトを求めます。
RP は、その要求を受けて、ログインしたセッションの Cookie などの状態を消します。
RP ですでにログアウトしていても、ログアウトは成功したものとされるので、OP は RP の応答の中身を確かめません。
iframe を見えなくするか、画面に何を書くかは、書かれていません。
この段落の最初の文は、OP が登録されたログアウトの URI を `src` にした iframe を描くと書いていますが、HTML のタグを含むので引いていません。

**なぜこの条文を引くか**：ログアウトを求めた RP も知らせる先に含めるかは、RP-Initiated Logout 1.0 の §2 が、ログアウトのエンドポイントの説明の中で書いています。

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

**この条文から決まること**：OP は、エンドユーザーをログアウトさせるときに、RP が登録した方式で、そのエンドユーザーとしてログインした RP に知らせます。
ログアウトを求めた RP も知らせる先に含め、`post_logout_redirect_uri` へ戻す前に知らせます。
そのため、ログアウトを求めた RP を、iframe を開く先から外しません。
RP がフロントチャネルの方式を登録したかは、`frontchannel_logout_uri` を登録したかで見分けます。

**なぜこの条文を引くか**：戻すのを知らせ終えた後にするかは、戻し方を定める同じ仕様の §3 が書いています。

> The post-logout
> redirection is performed after the OP has finished notifying the RPs
> that logged in with the OP for that End-User that they are to log out
> the End-User.
>
> — OIDC RP-Initiated Logout 1.0 §3

**この条文から決まること**：`post_logout_redirect_uri` へ戻すのは、RP に知らせ終えた後です。
フロントチャネルでは、ブラウザが iframe で RP の URI を読み込むことが、知らせることにあたります。
302 ですぐに戻すと、ブラウザは iframe を読み込む前に RP へ移ってしまいます。
そのため、iframe を置いた画面を返し、iframe を読み終えてから戻します。
読み終えたことを何で見分けるかと、RP が応答しないときにいつまで待つかは、書かれていません。
実装では、ページの中の iframe を読み終えた後に起きるウィンドウの `load` で見分け、5 秒で待つのをやめるようにしました。

**なぜこの条文を引くか**：最後に、iframe の中の RP が、ブラウザの制限で自分の状態を消せないときに、OP が何をするかを確かめます。
Front-Channel Logout 1.0 の §4.1 が、サードパーティのコンテンツを拒むブラウザについて書いています。

> This can prevent the ability for notifications from the OP at the RP
> from being able to access the RP's User Agent state to implement
> local logout actions.  In particular, the "frontchannel_logout_uri"
> might not be able to access the RP's login state when rendered by the
> OP in an iframe because the iframe is in a different origin than the
> OP's page.  Therefore, deployments of this specification are
> recommended to include defensive code to detect this situation, and
> if possible, notify the End-User that the requested RP logouts could
> not be performed.  The details of the defensive code needed are
> beyond the scope of this specification; it may vary per User Agent
> and may vary over time, as the User Agent tracking prevention
> situation is fluid and continues to evolve.
>
> — OIDC Front-Channel Logout 1.0 §4.1

**この条文から決まること**：サードパーティのコンテンツを拒むブラウザでは、iframe に描かれた RP が、自分のログインの状態を読めないことがあります。
仕様は、それを見つけてエンドユーザーに知らせるコードを入れることを勧めていますが、そのコードの中身は仕様の範囲の外としています。
このコードは作りませんでした。
OP は iframe の中の RP の Cookie を読めず、RP がログアウトできたかを OP が確かめる方法も、仕様は定めていないからです。

引いた条文を合わせて読むと、ログインした RP のすべての URI を iframe で開くこと、ログアウトを求めた RP も含めること、開き終えてから戻すことは、仕様が書いていて、ほかのやり方は書かれていません。
そのため、この 3 点に選ぶ余地はないと見立てました。
画面の作り（iframe を見えなくすること、`load` の後のスクリプトで戻すこと、5 秒で待つのをやめること、戻す先がないときの画面）と、ブラウザの制限を見つけるコードを作らないことは、仕様が決めていないところを実装で決めました。
開く URI のスキームを確かめること、危険なスキームの戻す先へ移らないこと、`Referrer-Policy` を付けることも、引いた条文には書かれておらず、OP のオリジンでスクリプトが動くことと、ID Token を含む URL がほかの RP へ届くことを防ぐために足しました。
どれも「判断してほしいこと」で確かめてもらいます。

## 確かめ方

先頭の `tests` 欄に挙げたテストで確かめています。

- `frontchannel-logout/logout-uris.test.ts` の `frontchannelLogoutUrisOf`：静的なクライアントと動的クライアント登録のクライアントの両方の URI を、セッションの順に返すこと、見つからないクライアントと URI を持たないクライアントを飛ばすこと、`javascript:` と相対の URI を飛ばしてほかのクライアントの URI を返すこと、クライアントのいないセッションでは空の配列を返すことを確かめます。
- `frontchannel-logout/client-metadata.test.ts` の `isOpenableFrontchannelLogoutUri`：`https` と `http` の URI を通し、相対の URI、`javascript:`、`data:`、ほかのスキーム、空の文字列を通さないことを確かめます。
- `frontchannel-logout/feature.test.ts` の `frontchannelLogout`：`frontchannel_logout_uri` と `post_logout_redirect_uris` を登録したクライアントにログインしたブラウザで、`GET /logout` に有効な `id_token_hint`、`post_logout_redirect_uri`、`state` を送ると、302 ではなく 200 の画面が返り、iframe が一つ置かれ、スクリプトが `state` を付けた戻す先へ移ることを確かめます。戻す先がない POST では、完了画面の文言と iframe が返ること、そのクライアントにログインしていないセッションでは、いまと同じ 302 が返ることも確かめます。
- `rp-initiated-logout/endpoints/logout/page.test.tsx` の `logoutPage` と `renderLogoutNotificationPage`：URI を返す機能を置いたときに、200 の HTML で、`Location`、`Refresh`、`Content-Security-Policy`、`X-Frame-Options` のヘッダーがなく、`Referrer-Policy: no-referrer` があり、セッションの Cookie を消すこと、URI ごとに iframe があり、`load` で移るスクリプトと `noscript` のリンクがあり、meta refresh と送信のボタンがないことを確かめます。戻す先がないときの画面と、`javascript:` の戻す先で `location.replace` もリンクも出さないこと、アプリが差し替えたビューでも `Referrer-Policy` が付くことも確かめます。機能を置かないときに 302 が返ることは、既にあるテストが確かめます。
- `rp-initiated-logout/views.test.tsx` の `logoutViews`：既定のビューが、iframe の `src` とリンクの `href` で URI をエスケープすることと、戻す先がないときにスクリプトを置かないことを確かめます。
- `rp-initiated-logout/redirect-script.test.ts`：スクリプトが `load` の後と 5 秒後の早いほうで一度だけ移ること、`</script>` などの文字で要素や文字列が壊れないこと、ES5 の構文だけで書かれていること、`scriptRedirectTargetOf()` が `https`、ループバックの `http`、ネイティブアプリの独自スキームを返し、大文字や空白やタブを含む `javascript:` と、`data:`、`file:`、`vbscript:`、`blob:`、読めない値で `undefined` を返すことを確かめます。
- `process-end-session-request.test.ts` と `approve-logout.test.ts`：確認なしでログアウトしたときと承認されたときの両方で、機能が返した URI がログアウトの結果に入ることを確かめます。
- Next.js の `screens.test.ts`：`respond()` と `logoutNotificationScreen()` で、Hono の画面と同じことを確かめます。

この記録を書くときに、上のテストを含む Hono と Next.js のテストファイルを走らせ、通ることを確かめました。
tests/e2e には、フロントチャネルのログアウトのテストはありません。
HtmlUnit のブラウザが iframe を読み込んでから戻す先へ移ることは、リポジトリのテストでは確かめていません。
下の OIDF Conformance Suite のモジュールを手元で走らせたときに、Suite のブラウザで確かめただけです。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-frontchannel-rp-initiated-logout`：認可のフローでログインした後、`id_token_hint`、`post_logout_redirect_uri`、`state` を付けて、ブラウザをログアウトのエンドポイントへ送ります。Suite は、登録した `frontchannel_logout_uri`（Suite の `/frontchannel_logout`）へのリクエストと、`post_logout_redirect_uri` への戻りの両方が届くまで待ちます。両方が届いたら、戻りの `state` が送った値と同じであること（FAILURE）と、戻りに余計なパラメータがないこと（WARNING）を確かめ、最後に `prompt=none` の認可リクエストで、エンドユーザーの操作が要るエラーが返ることを確かめます。iframe の要求の `iss` と `sid` の検査は、[iframe の URI に付ける iss と sid](../iss-and-sid-parameters/) に書きました。

2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、このモジュールは、6 つの `response_type` のどれでも PASSED になりました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
