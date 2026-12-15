---
title: "ログアウトの画面で、RP のログアウトの URI を iframe で開く"
description: ログアウトのエンドポイントがセッションを終えたときに、そのセッションにログインして frontchannel_logout_uri を登録したクライアントの URI を、OP がどの画面で、いつ iframe に開くかを決めるケース。
status: proposed
assessment: spec-defined
specs:
  - OIDC Front-Channel Logout 1.0 §3
  - OIDC Front-Channel Logout 1.0 §2
  - OIDC RP-Initiated Logout 1.0 §2
  - OIDC RP-Initiated Logout 1.0 §3
  - OIDC Front-Channel Logout 1.0 §4.1
focus: [frontchannel]
conformance:
  - oidcc-frontchannel-rp-initiated-logout
---

## このページを読む目的

ログアウトのエンドポイントがセッションを終えたときに、OP が RP のログアウトの URI を、どの画面で、いつ iframe に開くかを、仕様の条文から辿るためのページです。
ログインした RP の URI を iframe で開くこと、ログアウトを求めた RP も含めること、開き終えてから `post_logout_redirect_uri` へ戻すことは、仕様が書いています。
画面の作り（見えない iframe、スクリプトで戻すこと、5 秒で待つのをやめること）は、仕様が書いていないところを計画で決めました。
URI に付ける `iss` と `sid` は、次のケース [iframe の URI に付ける iss と sid](../iss-and-sid-parameters/) が決めます。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、人の合意を待たずに実装します。
ただし、`frontchannel-logout` の機能を足すか（問い 1）と、ログインしたクライアントの記録の置き場所（問い 5）の答えを待っているので、実装はその答えの後にします。
人の確認はまだです。
条文の読み方が合っているかを、次の点で確かめてください。

- セッションに記録したクライアントのうち、`frontchannel_logout_uri` を登録したクライアントのすべての URI を、iframe で開くこと。ログアウトを求めた RP も含めます。
- 確認なしでログアウトしたときと、確認画面で承認されたときの両方で開き、`post_logout_redirect_uri` へ戻すときは、iframe を開き終えてから戻すこと。
- 引いた条文は、どれも Front-Channel Logout の仕組みを説明する文で、要求の強さを表す言葉（RFC 2119 の言葉）を使っていません。この仕組みのほかのやり方を仕様が書いていないので、仕様どおりと見立てました。

次の点は、仕様が書いていないところを、計画で決めたものです。
これでよいかも見てください。
選ぶ余地があると見るなら、選ぶ必要があるケースに分けます。

- iframe を見えなくする（`hidden`）こと。
- 戻す先へは、ウィンドウの `load` の後に、スクリプトの `location.replace()` で移ること。meta refresh と `Refresh` ヘッダーは使いません。
- RP が応答しないときは、5 秒で待つのをやめて戻すこと。
- 戻す先がないときは、完了画面と同じ文言の画面に iframe を並べること。
- サードパーティのコンテンツを拒むブラウザで、RP がログアウトできなかったことを見つけてエンドユーザーに知らせる仕組みは作らないこと。

## いま見ているところ

図の「RP の frontchannel_logout_uri を iframe で開く」の箱です。
手前の「セッションを終える」で、ログアウトのエンドポイントはセッションを削除し、そのセッションに記録したクライアントの ID を、機能の `session.ended` に渡します。
親の実装方針 [フロントチャネルでログアウトを知らせる](../) の `frontchannelLogoutUrisOf()` は、そのフックとして呼ばれ、`frontchannel_logout_uri` を登録したクライアントの URI を返します。
ログアウトのエンドポイントの画面（Hono の `page.tsx` と Next.js の `screens.ts` の `respond()`）は、返った URI が一つ以上あるときに、URI ごとに iframe を置いた画面を返します。
このケースは、この 2 つのコードが、どのクライアントの URI を、どの画面で、いつ開くかを決めます。

URI に `iss` と `sid` を付けるかは、[iframe の URI に付ける iss と sid](../iss-and-sid-parameters/) が決めます。
どの場面でセッションを終えて知らせるかは、問い 6 のケース [ログアウトを知らせる場面](../../logged-in-clients/notification-trigger/) が決めます。

## したこと

まだ実装していません。
OP は、次のことをする計画です。

- ログアウトのエンドポイントがセッションを終えたときに、そのセッションに記録したクライアントのうち、`frontchannel_logout_uri` を登録したクライアントのすべてについて、その URI を iframe で開きます。ログアウトを求めた RP も、ほかの RP と同じに含めます。
- 一つのクライアントの URI は、一度だけ開きます。セッションの記録は、同じクライアントを一つとして持つからです。
- 確認なしでログアウトしたとき（`processEndSessionRequest()`）と、確認画面で承認されたとき（`approveLogout()`）の、どちらでも開きます。
- `post_logout_redirect_uri` へ戻すときは、302 を返す代わりに、iframe を置いた画面を 200 で返します。その画面は、ウィンドウの `load`（すべての iframe を読み終えた後）か、5 秒のどちらか早いほうで、`state` を付けた戻す先へ `location.replace()` で移ります。スクリプトが動かないブラウザのために、戻す先へのリンクも置きます。
- 戻す先がないときは、完了画面と同じ文言（「Logged out」）に、iframe を並べた画面を返します。
- iframe は `hidden` にし、RP の応答をエンドユーザーに見せません。
- 開く URI が一つもないとき（フロントチャネルの機能を有効にしていない OP、または URI を登録したクライアントがいないとき）は、いまと同じに、302 か完了画面を返します。

## 根拠

実装するのは、セッションを終えたときに、ログインした RP のログアウトの URI を iframe で開く画面です。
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
集まりの覚え方は、[セッションにログインしたクライアントを記録する](../../logged-in-clients/) の実装方針が決めます。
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
計画では、ページの中の iframe を読み終えた後に起きるウィンドウの `load` で見分け、5 秒で待つのをやめます。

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
計画では、このコードを作りません。
OP は iframe の中の RP の Cookie を読めず、RP がログアウトできたかを OP が確かめる方法も、仕様は定めていないからです。

引いた条文を合わせて読むと、ログインした RP のすべての URI を iframe で開くこと、ログアウトを求めた RP も含めること、開き終えてから戻すことは、仕様が書いていて、ほかのやり方は書かれていません。
そのため、この 3 点に選ぶ余地はないと見立てました。
画面の作り（iframe を見えなくすること、`load` の後のスクリプトで戻すこと、5 秒で待つのをやめること、戻す先がないときの画面）と、ブラウザの制限を見つけるコードを作らないことは、仕様が決めていないところを計画で決めたので、「判断してほしいこと」で確かめてもらいます。

## 確かめ方

テストは、実装するときに書く予定です。

- `apps/hono/src/oidc-provider/features/frontchannel-logout/logout-uris.test.ts`（新しいファイル）：`frontchannelLogoutUrisOf()` が、渡したクライアントのうち `frontchannel_logout_uri` を登録したクライアント（`RegisteredClient` のメンバーで持つ静的なクライアントと、`registrationMetadata` で持つ動的クライアント登録のクライアント）の URI だけを返すこと、登録されていないクライアントと URI を持たないクライアントを飛ばすこと、クライアントごとに一つずつ返すことを確かめます。
- `apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx`：結果に URI がある `redirect` が、302 ではなく 200 の画面になり、URI ごとに `hidden` の iframe を置き、戻す先へのリンクとウィンドウの `load` で移るスクリプトを持ち、送信のボタンを持たないことを確かめます。URI がある `completed` では、完了画面の文言と iframe を持ち、スクリプトを持たないことを確かめます。URI がないときは、いまと同じに 302 と完了画面を返すことも確かめます。
- `apps/hono/src/oidc-provider/features/rp-initiated-logout/views.test.tsx`：iframe の `src` と戻す先のリンクの `href` で、URI の `&` と `"` がエスケープされることを確かめます。
- `apps/nextjs/src/app/(rp-initiated-logout)/logout/screens.test.ts`（新しいファイル）：Next.js の画面で、上の 2 つと同じことを確かめます。
- 2 つのステップが、セッションを終えたときに機能の返した URI を結果に入れることは、[セッションにログインしたクライアントを記録する](../../logged-in-clients/) の実装方針が直すステップのテストで確かめます。

OIDF Conformance Suite では、次のモジュールで確かめます。

- `oidcc-frontchannel-rp-initiated-logout`：認可のフローでログインした後、`id_token_hint`、`post_logout_redirect_uri`、`state` を付けて、ブラウザをログアウトのエンドポイントへ送ります。Suite は、登録した `frontchannel_logout_uri`（Suite の `/frontchannel_logout`）へのリクエストと、`post_logout_redirect_uri` への戻りの両方が届くまで待ちます。両方が届いたら、戻りの `state` が送った値と同じであること（FAILURE）と、戻りに余計なパラメータがないこと（WARNING）を確かめ、最後に `prompt=none` の認可リクエストで、エンドユーザーの操作が要るエラーが返ることを確かめます。iframe の要求の `iss` と `sid` の検査は、[iframe の URI に付ける iss と sid](../iss-and-sid-parameters/) に書きました。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- この対応の PR で、記録を足した。
