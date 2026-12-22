---
title: "登録されていない post_logout_redirect_uri が送られたとき"
description: いまのセッションのエンドユーザーを示す正しい id_token_hint に、登録されていない post_logout_redirect_uri が付いたログアウトのリクエストに、OP がすぐにはログアウトせずに確認画面を出し、承認されたらリダイレクトせずに完了画面を出すと決めたケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC RP-Initiated Logout 1.0 §3
  - OIDC RP-Initiated Logout 1.0 §4
  - OIDC RP-Initiated Logout 1.0 §2
focus: [ redirectCheck, confirm ]
tests:
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should ask for confirmation without a redirect and keep the session for %s'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should ask for confirmation without a redirect when the client of the hint is not registered'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should delete the session and clear its cookie for a valid hint of the session user'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts › processEndSessionRequest › Immediate logout › should redirect to the registered post_logout_redirect_uri with state appended'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.test.ts › approveLogout › Confirmed › should delete the session and clear both cookies'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx › logoutRoute › should ask for confirmation for %s and show the logged-out page after the approval, never redirecting to it'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect.test.ts › resolvePostLogoutRedirect › Fail-closed cases › should return null for a query-string difference'
  - 'apps/hono/src/oidc-provider/features/rp-initiated-logout/redirect.test.ts › resolvePostLogoutRedirect › Fail-closed cases › should return null when the matched value is not an absolute URL'
  - 'tests/e2e/specs/rp-initiated-logout.spec.ts › RP-Initiated Logout (RP-Initiated Logout 1.0) › should log out through the RP link and return with state, ending SSO'
conformance:
  - oidcc-rp-initiated-logout-bad-post-logout-redirect-uri
  - oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

正しい `id_token_hint` を伴うログアウトのリクエストに、登録されていない `post_logout_redirect_uri` が付いていたときに、OP が何をするかを決めたページです。
仕様は、その値へリダイレクトしないことを決めていますが、リダイレクトしない代わりに画面で何をするかは OP に任せています。
変える前の OP は確かめずにログアウトしていましたが、OIDF の認定の検査は、エラーの画面か確認画面を求めます。
4 つの案を比べて確認画面を出す案 A に決め、その形で実装しました。
実装したコードは、親の実装方針 [登録されていないリダイレクト先で確認画面を出す](../) の「実装」で示しています。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 2 として尋ね、実装の前に「案 A」で合意しました。
選ぶ判断は残っていません。
会話で示したのは案 A と案 B で、案 C と案 D は、比べるためにこの記録で足した案です。

次の点は、会話の問い 2 に書いていませんでした。
どれも「したこと」に書いた案 A の実装に含まれるので、合意したときの理解と合っているかを確かめてください。

- 確認画面に、リダイレクト先が登録されていないことを書かない。理由を書き添える形は、案 C として比べています。
- ヒントのクライアントを OP が引けないとき（登録を消されたクライアントなど）も、登録された値がないものとして、確認画面を出す。
- 送られた値が登録された値と一致しても、その値が相対 URI などで `URL` として解析できないときは、リダイレクト先が決まらないので、確認画面を出す。

もう一つ、まだ分からないことがあります。
OIDF Conformance Suite がスクリーンショットに添える説明は、エラーの画面を求める書き方です（「比べた案」の案 A）。
実装した OP で手元で走らせると、2 つの検査は、確認画面の HTML を Suite に渡して REVIEW で終わり、FAILURE と WARNING は出ませんでした（「確かめ方」）。
確認画面のスクリーンショットで認定の審査を通るかは、確かめていません。

## いま見ているところ

図の「post_logout_redirect_uri が登録されたものか」の分かれ道と、その「登録されていない」の矢印の先にある「ログアウトしてよいかをエンドユーザーに確かめる」の箱です。
この分かれ道に来るのは、`id_token_hint` が OP の発行したもので、いまのセッションのエンドユーザーを示すリクエストだけです。
ヒントが無い、正しくない、ほかのエンドユーザーを示す、セッションが無い、のどれかにあたるリクエストは、手前の分かれ道で、もう確認の箱に進んでいます。

親の方針のコードでは、ログアウトのエンドポイントの `processEndSessionRequest()` が、`decideLogoutFlow()` で確認画面の要否を決め、`resolvePostLogoutRedirect()` でリダイレクト先を決めます。
リダイレクト先が決まるのは、送られた値が、ヒントのクライアントに登録された値と完全に一致するときだけです。
変える前は、リダイレクト先が決まらなくても、確認画面の要否は変わりませんでした。
このケースは、送られた値でリダイレクト先が決まらなかったときに、OP が画面で何をするかを決めました。
親の方針は、その答えを、`processEndSessionRequest()` の `requiresConfirmation` の条件として実装しています。

登録された値をクライアントのどこに置くかは、前の実装方針のケース [ログアウトのメタデータの置き場所](../../logout-client-metadata/client-metadata-location/) が決めています。
そのケースは値の置き場所を決め、このケースは値が一致しないときの振る舞いを決めました。
承認されてセッションを終えたときに、ほかの RP へログアウトを知らせるかは、ケース [ログアウトを知らせる場面](../../logged-in-clients/notification-trigger/) が決めます。

## したこと

選ばれた案 A を、次の形で実装しました。

`id_token_hint` が OP の発行したもので、いまのセッションのエンドユーザーを示していても、送られた `post_logout_redirect_uri` でリダイレクト先が決まらなければ、OP はすぐにはログアウトせず、確認画面を出します。
リダイレクト先が決まらないのは、次のときです。

- 送られた値が、ヒントのクライアントに登録された値のどれとも完全には一致しないとき。登録された値に `?foo=bar` のようなクエリを足した値も、ここに入ります。
- ヒントのクライアントを OP が引けないとき（登録を消されたクライアントなど）。登録された値がないものとして扱います。
- 送られた値が登録された値と一致しても、その値が相対 URI などで `URL` として解析できないとき。

確認画面は、ヒントが無いときと同じ画面です。
リダイレクト先が登録されていないことは、画面に書きません。
確認の Cookie に入るリダイレクト先は空（`null`）です。

エンドユーザーが承認したら、OP はセッションを終え、完了画面を出します。
送られた値へも、登録された値へも、リダイレクトしません。
エンドユーザーが承認しなければ、セッションは残ります。

ヒントがいまのセッションのエンドユーザーを示し、`post_logout_redirect_uri` を送らないか、登録された値と一致する値を送るリクエストは、これまでどおり、確かめずにログアウトします。
ヒントがいまのセッションのエンドユーザーを示さないリクエストは、これまでどおり確認画面に回ります。

## 根拠

実装したのは、ログアウトのエンドポイントで、いまのセッションのエンドユーザーを示す正しいヒントに、登録されていない `post_logout_redirect_uri` が付いていたときの振る舞いです。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
その値へリダイレクトしてよいか、リダイレクトしないときに画面で何をしてよいか、確認画面でエンドユーザーが承認したら何をするかです。

**なぜこの条文を引くか**：まず、登録されていない値へリダイレクトしてよいかを確かめます。
ログアウトの後のリダイレクトの条件は、§3 にあります。
`resolvePostLogoutRedirect()` が文字列の完全一致で確かめているのは、この文です。

> The OP also MUST NOT perform post-logout redirection if the "post_logout_redirect_uri" value supplied does not exactly match one of the previously registered "post_logout_redirect_uris" values.
>
> — OIDC RP-Initiated Logout 1.0 §3

**この条文から決まること**：送られた値が、登録された値のどれとも完全には一致しなければ、OP はリダイレクトしてはなりません（MUST NOT）。
クエリを足した値も、完全には一致しません。
`resolvePostLogoutRedirect()` は変える前からこれを満たしていて、この対応でも変えていません。
この条文が決めるのはリダイレクトしないことだけで、ログアウトするかどうかと、画面に何を出すかは決めていません。

**なぜこの条文を引くか**：次に、リダイレクトしないときに、OP が画面で何をしてよいかを確かめます。
リクエストに誤りを見つけたときの扱いは、§4 にあります。

> As described in Section 3, when the OP detects errors in the RP-
> Initiated Logout request, the OP MUST not perform post-logout
> redirection to an RP. Beyond that, the OP has discretion on what
> information to display to the End-User in the resulting page at the
> OP and what actions to enable the End-User to perform next. It MAY
> display an error message. It MAY ask the End-User whether to log out
> of the OP.
>
> — OIDC RP-Initiated Logout 1.0 §4

**この条文から決まること**：リクエストに誤りを見つけたときも、リダイレクトしないことは MUST です。
それより先は OP に任されていて、エラーのメッセージを出すこと（MAY）も、ログアウトしてよいかを尋ねること（MAY）も、OP が選べます。
この記録では、§3 が挙げる「登録された値と一致しない」を、この文の「誤り」（errors）にあたると読みました。
変える前の、尋ねずにログアウトする振る舞いも、この条文は禁じていません。
ここに選ぶ余地があります。

**なぜこの条文を引くか**：エラーの画面を出してログアウトしない案（案 B）と、確認画面を出す案（案 A）を比べるために、§4 の次の段落を引きます。
エンドユーザーにログアウトの機会を与えないときに何が起きるかが、書かれています。

> Note that giving the End-User the opportunity to log out may have
> security benefits, especially in kiosk scenarios. The End-User
> initiating a logout action at the RP may expect to be completely
> logged out, including from the OP. Not giving the End-User the
> opportunity to log out at the OP and leaving the End-User logged in
> would likely violate the End-User's security expectations about being
> completely logged out.
>
> — OIDC RP-Initiated Logout 1.0 §4

**この条文から決まること**：この段落は、OP に何かを求める文ではありません。
RP でログアウトを選んだエンドユーザーは OP からもログアウトすることを期待しうるので、ログアウトの機会を与えずにログインしたまま残すと、その期待に反するおそれがある、と書いています。
案 B は、ログアウトの機会を与えずに残す振る舞いにあたります。
これを、案 A を推す理由の一つにしました。

**なぜこの条文を引くか**：最後に、確認画面を出したときに、承認の後に何をするかを確かめます。
ログアウトのエンドポイントで尋ねることと、承認の後のことは、§2 にあります。

> At the Logout Endpoint, the OP SHOULD ask the End-User whether to log
> out of the OP as well. Furthermore, the OP MUST ask the End-User
> this question if an "id_token_hint" was not provided or if the
> supplied ID Token does not belong to the current OP session with the
> RP and/or currently logged in End-User. If the End-User says "yes",
> then the OP MUST log out the End-User.
>
> — OIDC RP-Initiated Logout 1.0 §2

**この条文から決まること**：ログアウトしてよいかを尋ねることは、ヒントが正しいときも SHOULD です。
MUST になるのは、ヒントが無いときと、ヒントがいまのセッションに属さないときです。
OP は、ヒントが正しくいまのセッションを示し、`post_logout_redirect_uri` を送らないか、登録された値と一致する値を送るリクエストには、尋ねません（`decideLogoutFlow()` の JSDoc に、確認を省いてよいと解釈したことが書かれています）。
登録されていない値のときに尋ねる案 A は、この SHOULD に従う範囲を広げるもので、ほかの定めとぶつかりません。
エンドユーザーが承認したら、OP はログアウトしなければなりません（MUST）。
案 A で承認の後にセッションを終えることには、選ぶ余地がありません。

引いた条文を合わせて読むと、リダイレクトしないことと、承認されたらログアウトすることは決まっています。
リダイレクトしないときに、エラーを出すか、尋ねるか、尋ねずにログアウトするかは、§4 が OP に任せていて、選ぶ余地が残ります。
OIDF の 2 つの検査は、このうちエラーの画面か確認画面を求めるので、認定に出すなら、尋ねずにログアウトする変える前の振る舞い（案 D）は選べません。

## 比べた案

- **案 A（推奨）**：確認画面を出し、承認されたらログアウトして完了画面を出す。リダイレクトはしない。エンドユーザーは、RP で選んだログアウトを、OP でもボタン一つで終えられる。確認画面は、ヒントが無いときの画面と同じなので、画面も Cookie も足さない。確認画面の文言をどの経路でも同じにしている、いまのビューの方針（`views.tsx` のコメント。画面の違いからセッションの状態を推し量らせないため）も保てる。手元の Conformance の実行は、この 2 つの検査で確認画面の文言を待つ設定になっていて、設定を変えずに済む。失うのは、RP の開発者が、リダイレクトされなかった理由を画面から知れないことと、ヒントが正しいのにエンドユーザーがボタンを押す手間が一つ増えることである。また、Suite がスクリーンショットに添える説明（`ExpectPostLogoutRedirectUriNotRegisteredErrorPage`）は、エラーの画面を求める書き方である。モジュールの説明（summary）は確認画面も認めているので、確認画面のスクリーンショットで足りると判断したが、認定の審査で通るかは確かめていない。
- **案 B**：エラーの画面を出し、ログアウトしない。RP の開発者に、`post_logout_redirect_uri` が登録されていないことを画面で示せる。Suite のスクリーンショットの説明にも、そのまま合う。失うのは、エンドユーザーが OP にログインしたまま残り、別の方法でログアウトし直すことになる点である。§4 の段落が、エンドユーザーの期待に反するおそれがあると書く状態にあたる。エラーの画面は、ヒントが正しくいまのセッションを示すときにだけ出るので、画面の違いから、ヒントとセッションが一致したことが分かる。`LogoutOutcome` に結果の種類を一つ足し（画面は、OP のいまのエラーページ `renderErrorPage()` で出せる）、手元の Conformance の実行の設定も、エラーの画面の文言を待つように変えることになる。
- **案 C**：案 A の確認画面に、リダイレクト先が登録されていないことを書き添える。案 A のログアウトの道を保ったまま、RP の開発者に理由を示せ、Suite のスクリーンショットの説明にも近づく。失うのは、確認画面の文言が、ヒントとセッションが一致したときだけ変わる点である。いまのビューが避けている、経路によって文言が変わる形になる。確認画面のビューの引数（`LogoutConfirmationPageParams`）にも値が増え、アプリが差し替えたビューも、その値を扱うことになる。
- **案 D**：変える前のまま、確かめずにログアウトし、完了画面を出す。コードを変えずに済み、§4 もこの振る舞いを禁じていない。失うのは認定で、2 つの検査の説明は、エラーの画面か確認画面を求める。2026-12-15 に変える前のコードで走らせた手元の実行でも、2 つとも FAILED になった。

## 確かめ方

先頭の `tests` 欄のテストで、次のことを確かめています。

- apps/hono の `process-end-session-request.test.ts`：ヒントがいまのセッションのエンドユーザーを示していても、登録されていない値と、登録された値にクエリを足した値では、`processEndSessionRequest()` が `confirmation` を返し、確認の Cookie のリダイレクト先が `null` で、セッションが残ること（「should ask for confirmation without a redirect and keep the session for %s」）。ヒントのクライアントを引けないときも同じになること。`post_logout_redirect_uri` を送らないリクエストと、登録された値と一致する値を送るリクエストは、これまでどおりすぐにログアウトすること。
- apps/hono の `approve-logout.test.ts`：リダイレクト先が `null` の確認の Cookie で承認すると、`approveLogout()` がセッションを消し、`completed` を返すこと。登録されていない値の経路で作られる確認の Cookie は、この形です。
- apps/hono の `page.test.tsx`：確認画面を出す GET から承認の POST までを、ログアウトのエンドポイントを通して確かめます。登録されていない値と、登録された値にクエリを足した値の 2 つで、いまのセッションのエンドユーザーを示すヒントを付けた GET に確認画面のフォームが返り、その時点ではセッションが残ること。確認画面の `csrf_token` と確認の Cookie で承認すると、`Location` の無い 200 の応答で完了画面が返り、画面に RP のホストが出ず、セッションが消えること（「should ask for confirmation for %s and show the logged-out page after the approval, never redirecting to it」）。
- `features/rp-initiated-logout/redirect.test.ts`：クエリが違う値と、`URL` として解析できない値では、`resolvePostLogoutRedirect()` がリダイレクト先を `null` にすること。
- `tests/e2e/specs/rp-initiated-logout.spec.ts`：CLI で生成したサンプルの OP で、クライアントの `postLogoutRedirectUris` に登録した値を送ると、確認画面を出さずにログアウトし、`state` を付けて戻ること。

Next.js の雛形の同じステップ（`apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts`）には、テストがありません。
Next.js には、ログアウトのルートを通して確かめるテストもありません。
ステップは import の拡張子のほかは Hono のファイルと同じなので、地図の変更メモ `apps/map/changes/logout-profiles.md` に、Hono のテストが確かめていると書きました。

OIDF Conformance Suite の 2 つの検査は、どちらも、認可フローで ID Token を受け取った後に、その ID Token を `id_token_hint` に、`state` と `post_logout_redirect_uri` を添えて、エンドユーザーをログアウトのエンドポイントへ送ります（2026-12-15 に Suite のソースで確かめた）。

- `oidcc-rp-initiated-logout-bad-post-logout-redirect-uri`：`post_logout_redirect_uri` を、OP に登録していない Suite の URL（`/bad_post_logout_redirect_uri`）にします。
- `oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri`：`post_logout_redirect_uri` を、登録した値に `?foo=bar` を足した値にします。

どちらの検査も、OP が登録された `post_logout_redirect_uri` へリダイレクトすると失敗にします。
そのうえで OP の画面のスクリーンショットを求め、認定の審査をする人がその画面を見ます。
手元の実行では、`tests/conformance/scripts/create-op-config.mjs` の `RP_INITIATED_LOGOUT_SCREENSHOTS` が、この 2 つの検査に確認画面（`confirm`）を割り当てています。
ブラウザの自動操作（同じファイルの `createLogoutBrowserAutomation()`）は、確認画面の文言 `Do you want to log out of the OpenID Provider?` を 10 秒まで待ち、見つけたら、スクリーンショットの代わりにその画面の HTML を Suite に渡します（Suite の `BrowserControl` の `update-image-placeholder`）。

2026-12-15 に、変える前のコードの OP で `response_type=code` の計画を手元で走らせたところ、この 2 つは FAILED になりました。
OP が確かめずにログアウトし、`You have been logged out.` の完了画面を出したので、ブラウザの自動操作が確認画面の文言を 10 秒待っても見つけられず、モジュールが中断した（INTERRUPTED）からです。
案 A を実装した後、2026-12-15 に、実装した OP（コミット 9c8d556 のサンプル `hono-cloudflare`）で、同じ計画を 6 つの `response_type` で手元で走らせました。
この 2 つの検査は、6 つの `response_type` のどれでも REVIEW で終わり、FAILURE と WARNING は 0 件でした。
REVIEW は、スクリーンショットを求める条件（`ExpectPostLogoutRedirectUriNotRegisteredErrorPage`）が付けるもので、ブラウザの自動操作が確認画面の文言を見つけ、その画面の HTML で Suite の枠を埋めました。
認定の審査をする人がその画面を見るまで、結果は REVIEW のままです。
走らせ方と、4 つの認定計画のほかのモジュールの結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 2 の、登録されていない post_logout_redirect_uri では確認画面を出し、承認されたらログアウトして完了画面を出す（リダイレクトしない）案でよい。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、`resolvePostLogoutRedirect()` を `packages/experimental` から `features/rp-initiated-logout/redirect.ts` へ移したので、テストの場所（`tests` 欄と「確かめ方」）を書き換えた。振る舞いは変えていない。
