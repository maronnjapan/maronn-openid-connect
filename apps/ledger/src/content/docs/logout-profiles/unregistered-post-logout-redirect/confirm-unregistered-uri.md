---
title: "登録されていない post_logout_redirect_uri が送られたとき"
description: いまのセッションのエンドユーザーを示す正しい id_token_hint に、登録されていない post_logout_redirect_uri が付いたログアウトのリクエストに、OP がすぐにログアウトするか、確認画面を出すか、エラーの画面を出すかを決めるケース。
status: agreed
assessment: needs-choice
specs:
  - OIDC RP-Initiated Logout 1.0 §3
  - OIDC RP-Initiated Logout 1.0 §4
  - OIDC RP-Initiated Logout 1.0 §2
focus: [ redirectCheck, confirm ]
conformance:
  - oidcc-rp-initiated-logout-bad-post-logout-redirect-uri
  - oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

正しい `id_token_hint` を伴うログアウトのリクエストに、登録されていない `post_logout_redirect_uri` が付いていたときに、OP が何をするかを決めるためのページです。
仕様は、その値へリダイレクトしないことを決めていますが、リダイレクトしない代わりに画面で何をするかは OP に任せています。
いまの OP は確かめずにログアウトしますが、OIDF の認定の検査は、エラーの画面か確認画面を求めます。
4 つの案を比べ、確認画面を出す案 A に決まりました。
選んだ案を実装するコードは、親の実装方針 [登録されていないリダイレクト先で確認画面を出す](../) の「実装」で示します。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 2 として尋ね、実装の前に「案 A」で合意しています。
選ぶ判断は残っていません。
会話で示したのは案 A と案 B で、案 C と案 D は、比べるためにこの記録で足した案です。

会話の問い 2 には、確認画面に、リダイレクト先が登録されていないことを書かない点を書いていませんでした。
理由を書き添える形は、案 C として比べています。
書かない形は「したこと」に書いた案 A に含まれるので、合意したときの理解と合っているかを確かめてください。

## いま見ているところ

図の「post_logout_redirect_uri が登録されたものか」の分かれ道と、その「登録されていない」の矢印の先にある「ログアウトしてよいかをエンドユーザーに確かめる」の箱です。
この分かれ道に来るのは、`id_token_hint` が OP の発行したもので、いまのセッションのエンドユーザーを示すリクエストだけです。
ヒントが無い、正しくない、ほかのエンドユーザーを示す、セッションが無い、のどれかにあたるリクエストは、手前の分かれ道で、もう確認の箱に進んでいます。

親の方針のコードでは、ログアウトのエンドポイントの `processEndSessionRequest()` が、`decideLogoutFlow()` で確認画面の要否を決め、`resolvePostLogoutRedirect()` でリダイレクト先を決めます。
リダイレクト先が決まるのは、送られた値が、ヒントのクライアントに登録された値と完全に一致するときだけです。
いまは、リダイレクト先が決まらなくても、確認画面の要否は変わりません。
このケースは、送られた値でリダイレクト先が決まらなかったときに、OP が画面で何をするかを決めます。

登録された値をクライアントのどこに置くかは、前の実装方針のケース [ログアウトのメタデータの置き場所](../../logout-client-metadata/client-metadata-location/) が決めます。
そのケースは値の置き場所を決め、このケースは値が一致しないときの振る舞いを決めます。
承認されてセッションを終えたときに、ほかの RP へログアウトを知らせるかは、ケース [ログアウトを知らせる場面](../../logged-in-clients/notification-trigger/) が決めます。

## したこと

選ばれた案 A を、次の形で実装します。
まだ実装を終えていません。

`id_token_hint` が OP の発行したもので、いまのセッションのエンドユーザーを示していても、送られた `post_logout_redirect_uri` が、そのクライアントに登録された値のどれとも完全には一致しなければ、すぐにはログアウトせず、確認画面を出します。
登録された値に `?foo=bar` のようなクエリを足した値も、完全には一致しないので、同じに扱います。
確認画面は、ヒントが無いときと同じ画面です。
リダイレクト先が登録されていないことは、画面に書きません。
確認の Cookie に入れるリダイレクト先は空にします。

エンドユーザーが承認したら、セッションを終え、完了画面を出します。
送られた値へも、登録された値へも、リダイレクトしません。
エンドユーザーが承認しなければ、セッションは残ります。

ヒントがいまのセッションのエンドユーザーを示し、`post_logout_redirect_uri` を送らないか、登録された値と一致する値を送るリクエストは、これまでどおり、確かめずにログアウトします。
ヒントがいまのセッションのエンドユーザーを示さないリクエストは、これまでどおり確認画面に回ります。

## 根拠

実装しているのは、ログアウトのエンドポイントで、いまのセッションのエンドユーザーを示す正しいヒントに、登録されていない `post_logout_redirect_uri` が付いていたときの振る舞いです。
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
いまの `resolvePostLogoutRedirect()` はこれを満たしていて、どの案でも変えません。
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
尋ねずにログアウトするいまの振る舞いも、この条文は禁じていません。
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
いまの OP は、ヒントが正しくいまのセッションを示すときに尋ねていません（`decideLogoutFlow()` の JSDoc に、確認を省いてよいと解釈したことが書かれています）。
登録されていない値のときに尋ねる案 A は、この SHOULD に従う範囲を広げるもので、ほかの定めとぶつかりません。
エンドユーザーが承認したら、OP はログアウトしなければなりません（MUST）。
案 A で承認の後にセッションを終えることには、選ぶ余地がありません。

引いた条文を合わせて読むと、リダイレクトしないことと、承認されたらログアウトすることは決まっています。
リダイレクトしないときに、エラーを出すか、尋ねるか、尋ねずにログアウトするかは、§4 が OP に任せていて、選ぶ余地が残ります。
OIDF の 2 つの検査は、このうちエラーの画面か確認画面を求めるので、認定に出すなら、尋ねずにログアウトするいまの振る舞い（案 D）は選べません。

## 比べた案

- **案 A（推奨）**：確認画面を出し、承認されたらログアウトして完了画面を出す。リダイレクトはしない。エンドユーザーは、RP で選んだログアウトを、OP でもボタン一つで終えられる。確認画面は、ヒントが無いときの画面と同じなので、画面も Cookie も足さない。確認画面の文言をどの経路でも同じにしている、いまのビューの方針（`views.tsx` のコメント。画面の違いからセッションの状態を推し量らせないため）も保てる。手元の Conformance の実行は、この 2 つの検査で確認画面の文言を待つ設定になっていて、設定を変えずに済む。失うのは、RP の開発者が、リダイレクトされなかった理由を画面から知れないことと、ヒントが正しいのにエンドユーザーがボタンを押す手間が一つ増えることである。また、Suite がスクリーンショットに添える説明（`ExpectPostLogoutRedirectUriNotRegisteredErrorPage`）は、エラーの画面を求める書き方である。モジュールの説明（summary）は確認画面も認めているので、確認画面のスクリーンショットで足りると判断したが、認定の審査で通るかは確かめていない。
- **案 B**：エラーの画面を出し、ログアウトしない。RP の開発者に、`post_logout_redirect_uri` が登録されていないことを画面で示せる。Suite のスクリーンショットの説明にも、そのまま合う。失うのは、エンドユーザーが OP にログインしたまま残り、別の方法でログアウトし直すことになる点である。§4 の段落が、エンドユーザーの期待に反するおそれがあると書く状態にあたる。エラーの画面は、ヒントが正しくいまのセッションを示すときにだけ出るので、画面の違いから、ヒントとセッションが一致したことが分かる。`LogoutOutcome` に結果の種類を一つ足し（画面は、OP のいまのエラーページ `renderErrorPage()` で出せる）、手元の Conformance の実行の設定も、エラーの画面の文言を待つように変えることになる。
- **案 C**：案 A の確認画面に、リダイレクト先が登録されていないことを書き添える。案 A のログアウトの道を保ったまま、RP の開発者に理由を示せ、Suite のスクリーンショットの説明にも近づく。失うのは、確認画面の文言が、ヒントとセッションが一致したときだけ変わる点である。いまのビューが避けている、経路によって文言が変わる形になる。確認画面のビューの引数（`LogoutConfirmationPageParams`）にも値が増え、アプリが差し替えたビューも、その値を扱うことになる。
- **案 D**：いまのまま、確かめずにログアウトし、完了画面を出す。コードを変えずに済み、§4 もこの振る舞いを禁じていない。失うのは認定で、2 つの検査の説明は、エラーの画面か確認画面を求める。2026-12-15 の手元の実行でも、2 つとも FAILED になった。

## 確かめ方

テストは、どれもまだありません。
次のテストを書く計画です。

- `apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.test.ts`：いまのテスト「should show the completed screen instead of redirecting to an unregistered URI」を、登録されていない値が送られたら `confirmation` を返し、セッションを消さず、確認の Cookie のリダイレクト先が空であることを確かめるテストに書き換えます。登録された値に `?foo=bar` を足した値でも、同じになることを確かめるテストを足します。`post_logout_redirect_uri` を送らないリクエストと、登録された値と一致するリクエストがすぐにログアウトすることは、いまのテスト（「should delete the session and clear its cookie for a valid hint of the session user」「should redirect to the registered post_logout_redirect_uri with state appended」）で確かめ続けます。
- `apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.test.tsx`：登録されていない値を送った GET に確認画面が返り、その画面の `csrf_token` と Cookie で承認すると、302 ではなく完了画面が返ることを確かめます。
- Next.js の雛形の同じステップ（`apps/nextjs/src/app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts`）には、いまテストがありません。テストを足すかは、実装のときに決めます。

OIDF Conformance Suite の 2 つの検査は、どちらも、認可フローで ID Token を受け取った後に、その ID Token を `id_token_hint` に、`state` と `post_logout_redirect_uri` を添えて、エンドユーザーをログアウトのエンドポイントへ送ります（2026-12-15 に Suite のソースで確かめた）。

- `oidcc-rp-initiated-logout-bad-post-logout-redirect-uri`：`post_logout_redirect_uri` を、OP に登録していない Suite の URL（`/bad_post_logout_redirect_uri`）にします。
- `oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri`：`post_logout_redirect_uri` を、登録した値に `?foo=bar` を足した値にします。

どちらの検査も、OP が登録された `post_logout_redirect_uri` へリダイレクトすると失敗にします。
そのうえで OP の画面のスクリーンショットを求め、認定の審査をする人がその画面を見ます。
手元の実行（`tests/conformance/scripts/create-op-config.mjs` の `createLogoutBrowserAutomation()`）では、ブラウザの自動操作が、確認画面の文言 `Do you want to log out of the OpenID Provider?` を 10 秒まで待ち、見つけたら、スクリーンショットの代わりにその画面の HTML を Suite に渡します（Suite の `BrowserControl` の `update-image-placeholder`）。
2026-12-15 に、いまのコードの OP で `response_type=code` の計画を手元で走らせたところ、この 2 つは FAILED になりました。
OP が確かめずにログアウトし、`You have been logged out.` の完了画面を出したので、ブラウザの自動操作が確認画面の文言を 10 秒待っても見つけられず、モジュールが中断した（INTERRUPTED）からです。
案 A を実装したら、同じ計画を走らせ、2 つが、人が画面を見て判断する REVIEW の結果で終わることを確かめる計画です。
4 つの認定計画を手元と CI で走らせる方法は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) が決めます。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 2 の、登録されていない post_logout_redirect_uri では確認画面を出し、承認されたらログアウトして完了画面を出す（リダイレクトしない）案でよい。

## 経緯

- この対応の PR で、記録を足した。
