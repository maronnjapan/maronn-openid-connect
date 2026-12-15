---
title: "ログアウトの4つの認定プロファイルに対応する"
description: OIDF のログアウトの認定に出せるように、RP-Initiated Logout の不足を直し、Session Management、Front-Channel Logout、Back-Channel Logout を拡張機能として足し、4 つの機能の処理を各機能のディレクトリに置いた対応の、全体像と読む順。
status: implemented
started: 2026-12-15
prs: [320]
---

## このページを読む目的

この対応が OP の何を変えたのかと、なぜ変えたのかを掴むためのページです。
RP が OP にログインしてからログアウトするまでの流れを図にし、この対応が変えた部分に印を付けました。
実装のしかたは 9 つの実装方針のページに分けたので、ここでは、どのページが図のどの部分を扱うかを確かめてください。

## 判断してほしいこと

実装を終え、記録は人の確認を待っています。
次の点を確かめてください。

- 対応の範囲が、「したこと」と、「実装方針」の最後に書いた「しないこと」でよいか。
- 実装方針の 9 つの分け方に、抜けている作業がないか。
- 3 つの機能を有効にしない OP にも、ストアの変更が及んでよいか。ブラウザのセッションのストアの契約にメソッドが 2 つ加わったので、自前のストアにはその 2 つが要ります。以前の CLI で作った SQL のデータベースでは、`schema.sql` を実行し直さないと、ログアウトと、`prompt=login` や `select_account` のログインがエラーになります。詳しくは、ケース [ログインしたクライアントの記録の置き場所](./logged-in-clients/client-record-store/) にあります。

選ぶ余地がある 13 のケースのうち 12 は、2026-12-15 に会話で 9 つの問いとして尋ね、どれも案 A で合意してから実装しました。
問い 9 は、人が気になる点を返したので、同じ日に案を出し直してから合意しました。
どのケースがどの問いにあたるかは、「実装方針」の各項目に書きました。
残りの 1 つは、ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./cli-features/feature-placement/) です。
実装した後に、人が、ログアウトの機能を実験的な機能にする意義が分からないと返したので足し、同じ日に会話で尋ねました。
人が選んだ案 A に合わせて、4 つの機能を `--enable` で選んだときだけ生成する拡張機能にし、処理を `packages/experimental` から各機能のディレクトリへ移しました。
OP の振る舞いは変えていません。
合意した案の説明に無かった点を実装で決めたケースでは、そのページの「判断してほしいこと」で、合意したときの理解と合っているかを尋ねています。

2026-12-15 の問いに含めなかったことのうち、選ぶ余地があるかもしれない点が残っています。
選ぶ余地があると考えるなら、そのページに返してください。

- CIBA とデバイス認可グラントの ID Token に `sid` を入れず、そのクライアントを記録しないこと。ケース [ID Token に sid を入れる](./session-id/sid-in-id-token/) と、実装方針 [セッションにログインしたクライアントを記録する](./logged-in-clients/) で尋ねています。
- `backchannel_logout_uri` の登録に、OP が送る先の規則も当てるかと、設定やデータベースで登録したクライアントの URI を、使うときにどこまで確かめるか。ケース [登録するログアウトの URI を確かめる](./logout-client-metadata/logout-uri-validation/) で尋ねています。
- `openid` を含まない OAuth 2.0 の認可リクエストへの応答にも `session_state` を付けることと、オリジンの無い redirect_uri（独自のスキームのもの）では、オリジンを文字列 `null` として計算すること。ケース [成功の応答に session_state を付ける](./session-management/session-state-in-response/) で尋ねています。
- check_session_iframe が期待するオリジンを、クライアントの redirect_uri のオリジンにしたこと。ケース [check_session_iframe の応答](./session-management/check-session-iframe/) で尋ねています。

ログアウトの 4 つの認定計画は、実装した OP で手元で走らせ、どれも FAILURE と WARNING を出さずに終わりました。
CI ではまだ走らせていません。
走らせ方と、まだ確かめていない範囲は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](./conformance/) にあります。

計画で直すとしていたのに実装のときに直していなかったコメントと、足していなかったテストは、実装の後に直し、足しました。
どう直し、何を確かめるテストを足したかは、次のページに書きました。

- CLI が 3 つの機能を有効にしたときと、しないときに生成するファイルのテスト：[CLI で選べるログアウトの機能を分ける](./cli-features/) の「実装」の「テストを足した」
- 登録されていない `post_logout_redirect_uri` で確認画面に回る経路に合わせたコメントとドキュメントと、その経路をログアウトのエンドポイントを通して確かめるテスト：[登録されていないリダイレクト先で確認画面を出す](./unregistered-post-logout-redirect/) の「実装」
- `prompt=login` と `select_account` で前のセッションを捨てるときに、ログアウトを知らせないことのテスト：ケース [ログアウトを知らせる場面](./logged-in-clients/notification-trigger/) の「確かめ方」
- iframe で開く URI の並びを書いた JSDoc：[フロントチャネルでログアウトを知らせる](./frontchannel-logout/) の「実装」の「セッションを終えたときに、iframe で開く URI を返す」

コードとケースの判断は、それぞれのページで求めます。
このページでは、そこまで読まなくて構いません。

## 全体像

この対応には、3 つの用語が出てきます。
**ブラウザのセッション**は、OP がエンドユーザーを認証したときに作り、`session_id` の Cookie で見分ける記録です。
**`sid`** は、そのセッションを RP に示すための識別子で、ID Token とログアウトの通知に入ります。
**ログアウトの通知**は、OP でセッションが終わったことを RP に知らせることです。
Front-Channel Logout はブラウザの iframe で、Back-Channel Logout は OP から RP への直接の HTTP リクエストで知らせます。
Session Management では、通知を送らずに、RP のページが OP の iframe に変化を尋ねます。

RP は、OP を次の順に使います。

```mermaid
flowchart TD
  discovery["ディスカバリで、ログアウトの方式を知らせる<br>check_session_iframe と各方式の対応"]:::changed
  register["クライアントを登録する<br>ログアウトの URI を持たせる"]:::changed
  authenticate["認可リクエストを受け、エンドユーザーを認証する"]
  record["セッションにログインしたクライアントを記録する"]:::changed
  response["認可レスポンスを返す<br>session_state を付ける"]:::changed
  idtoken["ID Token を発行する<br>sid を入れる"]:::changed
  check["RP が check_session_iframe で<br>セッションが変わったかを確かめる"]:::changed
  logoutRequest["RP がエンドユーザーを<br>ログアウトのエンドポイントへ送る"]
  hint{"id_token_hint が<br>いまのセッションの<br>エンドユーザーを示すか"}
  redirectCheck{"post_logout_redirect_uri が<br>登録されたものか"}:::changed
  confirm["ログアウトしてよいかを<br>エンドユーザーに確かめる"]
  endSession["セッションを終える"]:::changed
  backchannel["RP の backchannel_logout_uri へ<br>logout token を POST する"]:::changed
  frontchannel["RP の frontchannel_logout_uri を<br>iframe で開く"]:::changed
  finish["post_logout_redirect_uri へ戻すか、<br>ログアウトした画面を出す"]

  discovery --> register
  register --> authenticate
  authenticate --> record
  record --> response
  response --> idtoken
  idtoken --> check
  check --> logoutRequest
  logoutRequest --> hint
  hint -- 示さない --> confirm
  hint -- 示す --> redirectCheck
  redirectCheck -- 登録されていない --> confirm
  redirectCheck -- 登録されているか、送られていない --> endSession
  confirm -- 承認した --> endSession
  endSession --> backchannel
  endSession --> frontchannel
  backchannel --> finish
  frontchannel --> finish
```

RP は、まずディスカバリで、OP が対応するログアウトの方式を知ります。
次に、ログアウトの URI を持つクライアントとして登録されます。
エンドユーザーが認可エンドポイントで認証されると、OP はそのセッションにクライアントを記録し、認可レスポンスと ID Token を返します。
Session Management を使う RP は、その後、自分のページに埋め込んだ OP の iframe に、セッションが変わったかを尋ね続けます。
ログアウトするときは、RP がエンドユーザーをログアウトのエンドポイントへ送ります。
OP はセッションを終え、記録したクライアントへ通知を送ってから、RP へ戻すか、ログアウトした画面を出します。

この対応が変えたのは、色を付けた 10 の箱です。
足した 3 つの機能を有効にしない OP では、「post_logout_redirect_uri が登録されたものか」と「クライアントを登録する」のほかの箱は、これまでと同じに動きます。
ただし、ストアの契約の変更は、機能を有効にしない OP にも及びます（「判断してほしいこと」の 3 つ目）。

- 「ディスカバリ」は、有効にした機能に応じて、`check_session_iframe`、`frontchannel_logout_supported` と `frontchannel_logout_session_supported`、`backchannel_logout_supported` と `backchannel_logout_session_supported` を載せます。フロントチャネルかバックチャネルの機能を有効にしたときは、`claims_supported` に `sid` を足します。
- 「クライアントを登録する」は、`post_logout_redirect_uris` と、フロントチャネル・バックチャネルのログアウトの URI と、`frontchannel_logout_session_required`、`backchannel_logout_session_required` を、動的クライアント登録でも受け付けます。設定で登録するクライアントには、同じ値を `RegisteredClient` のメンバーとして書きます。
- 「セッションにログインしたクライアントを記録する」は、この対応で足した箱です。フロントチャネルかバックチャネルの機能を有効にした OP で、グラントを渡したクライアントの ID を、セッションごとに残します。
- 「認可レスポンスを返す」は、Session Management の機能を有効にしたときに、成功の応答に `session_state` を付け、ブラウザ状態の Cookie を置きます。
- 「ID Token を発行する」は、フロントチャネルかバックチャネルの機能を有効にしたときに、ブラウザのセッションで発行する ID Token に `sid` を入れます。
- 「check_session_iframe」は、この対応で足したエンドポイントです。
- 「post_logout_redirect_uri が登録されたものか」は、この対応で足した分かれ道です。変える前の OP は、登録されていない値が送られても、ヒントが正しければ確かめずにログアウトしていました。
- 「セッションを終える」は、セッションを消す前にそのクライアントを読み、消した後に、有効にした機能の `session.ended` フックへ渡します。Session Management の機能は、ここでブラウザ状態の Cookie を上書きします。
- 「logout token を POST する」と「iframe で開く」は、この対応で足した箱です。

「認可リクエストを受け、エンドユーザーを認証する」と、id_token_hint の分かれ道、確認の画面、最後のリダイレクトは変えていません。
確認の画面は、登録されていないリダイレクト先から入る道が増えただけで、画面そのものは同じです。

## したこと

OIDF のログアウトの 4 つの認定計画に出せるように、OP を次のように変えました。

- RP-Initiated Logout で、送られた `post_logout_redirect_uri` でリダイレクト先が決まらないときは、`id_token_hint` が現在のセッションのエンドユーザーを示していても、確認画面を出すようにしました。承認されたらログアウトし、リダイレクトせずに完了画面を出します。
- ログアウトの 5 つのクライアントメタデータを、値を使う機能が `RegisteredClient` に足すメンバーに置き、動的クライアント登録でも受け付けるようにしました。これまでの設定 `rpInitiatedLogoutConfig.postLogoutRedirectUris` と、環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` は消しました。
- 拡張機能として、`backchannel-logout`、`frontchannel-logout`、`session-management` を足しました。どれも `rp-initiated-logout` を前提にし、既定では生成されず、`--enable` で選んだときだけ生成されます。
- `rp-initiated-logout` を、実験的な機能から拡張機能に移しました。4 つの機能の処理は、`@maronn-openid-connect/experimental` に置かず、生成する各機能のディレクトリ（`features/<機能名>/`、Next.js は `_oidc-provider/features/<機能名>/`）に置きました。そのため、`@maronn-openid-connect/experimental` の `/rp-initiated-logout` の公開を終えました。
- ログアウトの機能が使う土台として、base に、ID Token の `sid` と、セッションにログインしたクライアントの記録を足しました。この 2 つは、`backchannel-logout` か `frontchannel-logout` を有効にした OP でだけ使われます。ログアウトのエンドポイントは、セッションを終えるときに、記録したクライアントを機能の `session.ended` フックに渡します。
- OIDF Conformance Suite のログアウトの 4 つの認定計画を、サンプル `hono-cloudflare` で走らせられるようにしました。サンプル `hono-cloudflare` は、ログアウトの 4 つの機能を有効にして生成し直しました。
- そのサンプルの ID Token に `sid` が入るので、同じサンプルで走らせる FAPI 2.0 の認定計画では、Suite が `sid` に出す WARNING を予期するようにしました。前の対応の記録 [FAPI 2.0 のプランとサンプルで確かめ、ドキュメントを揃える](../fapi-2-0-foundation/checks-and-release/) は、その計画で確かめることを書いたページなので、そこも書き換えました。

## 背景

OIDF は、ログアウトの仕様に従う OP を認定しています。
認定には、RP-Initiated Logout OP のプロファイルと、Session OP、Front-Channel OP、Back-Channel OP の少なくとも一つを、OP が対応するすべての response type で出す必要があります。
この対応では、その人の求めに沿って、4 つすべてを取れるようにしました。

変える前の OP には RP-Initiated Logout だけがあり、ほかの 3 つの仕様は実装されていませんでした。
RP-Initiated Logout にも、認定の検査に落ちるところがありました。
手元で `oidcc-rp-initiated-logout-certification-test-plan` を `response_type=code` で走らせたところ、`oidcc-rp-initiated-logout-bad-post-logout-redirect-uri` と `oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri` が落ちました。
どちらも、登録されていない `post_logout_redirect_uri` を送り、OP がリダイレクトせず、エラーの画面を出すか、ログアウトしてよいかを確かめることを求める検査です。
変える前の OP は、ヒントが正しければ確かめずにログアウトしていました。

仕様は、登録されていない値へのリダイレクトを禁じています。

> The OP also MUST NOT perform post-logout redirection if the "post_logout_redirect_uri" value supplied does not exactly match one of the previously registered "post_logout_redirect_uris" values.
>
> — OIDC RP-Initiated Logout 1.0 §3

変える前の OP も、リダイレクトはしていませんでした。
足りなかったのは、確かめずにログアウトしてしまうところです。

## 実装方針

実装は、変わる仕組みごとに 9 つに分けました。
最初の 3 つで、機能の分け方を決め、RP-Initiated Logout の不足を直しました。
次の 2 つで、ログアウトの機能が使う土台を作りました。
その次の 3 つで、仕様ごとの機能を足しました。
最後の 1 つで、認定の計画を走らせました。
土台を仕様ごとのページから分けたのは、`sid` とクライアントの記録が 2 つの通知の機能から使われ、一つの機能のページに書くと、ほかの機能から読むときに辿りにくいからです。

- [CLI で選べるログアウトの機能を分ける](./cli-features/)：3 つの仕様を、`rp-initiated-logout` を前提にする 3 つの拡張機能として CLI に足し、`rp-initiated-logout` も含めた 4 つの機能の処理を各機能のディレクトリに置き、`sid` とクライアントの記録を base に置いて、機能とは `Feature` の `session` フックでつないだページです。ほかのページは、ここで決めた機能の単位で書いています。問い 1 と、実装の後に足したケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./cli-features/feature-placement/) にあたります。
- [ログアウトのメタデータをクライアントに持たせる](./logout-client-metadata/)：機能の単位を受けて、`post_logout_redirect_uris` とログアウトの URI を、値を使う機能が `RegisteredClient` に足すメンバーに置き、動的クライアント登録のときに機能ごとのステップで確かめるようにしました。問い 3 にあたります。
- [登録されていないリダイレクト先で確認画面を出す](./unregistered-post-logout-redirect/)：前のページの置き場所から登録された値を読み、送られた値でリダイレクト先が決まらないときは、確認画面を出すようにしました。問い 2 にあたります。
- [ID Token に sid を入れる](./session-id/)：ここから土台です。ブラウザのセッション ID の SHA-256 から `sid` を作り、フロントチャネルかバックチャネルの機能を有効にした OP で、ID Token に入れるようにしました。問い 4 にあたります。
- [セッションにログインしたクライアントを記録する](./logged-in-clients/)：`sid` と同じセッションに、グラントを渡したクライアントを記録し、ログアウトのエンドポイントがセッションを終えるときに、その一覧を機能に渡すようにしました。問い 5 と 6 にあたります。
- [バックチャネルでログアウトを知らせる](./backchannel-logout/)：前のページが渡すクライアントのうち `backchannel_logout_uri` を登録したものへ、`sid` を入れた logout token を署名して POST するようにしました。問い 7 にあたります。
- [フロントチャネルでログアウトを知らせる](./frontchannel-logout/)：同じクライアントの `frontchannel_logout_uri` に `iss` と `sid` を付け、ログアウトの画面の見えない iframe で開くようにしました。問い 8 にあたります。
- [check_session_iframe と session_state を出す](./session-management/)：通知の代わりに、成功の認可レスポンスに `session_state` とブラウザ状態の Cookie を付け、RP が尋ねるための iframe を出すようにしました。この機能は、`sid` もクライアントの記録も使いません。問い 9 の前半と後半にあたります。
- [ログアウトの認定計画を手元と CI で走らせる](./conformance/)：ここまでの機能を、4 つの認定計画とすべての response type で確かめる仕組みです。実装した OP で、手元で 4 つの計画が通りました。

しないこと：

- エンドユーザーが OP で別の操作をしてセッションが切り替わったとき（`prompt=login` で入り直したときなど）に、前のセッションのログアウトを通知することはしません。ケース [ログアウトを知らせる場面](./logged-in-clients/notification-trigger/) で、問い 6 の案 A として決めました。
- RP 側のログアウトの受け口は作っていません。この OP は RP を含まないからです。

## 合意

人の確認はまだです。
選ぶ余地がある 13 のケースだけを実装の前に相談して合意し、対応、実装方針、仕様どおりと見立てたケースは、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、人が、ログアウトの機能を実験的な機能にする意義が分からないと気になる点を返した。ケース [ログアウトの 4 つの機能の処理を各機能のディレクトリに置き、--enable で選ばせる](./cli-features/feature-placement/) で人が選んだ案 A に合わせて、4 つの機能を拡張機能にし、処理を `packages/experimental` から各機能のディレクトリへ移した。関数ごとの意図は、変更メモ `apps/map/changes/logout-profiles.md` にある。
