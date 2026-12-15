---
title: "ログアウトの4つの認定プロファイルに対応する"
description: OIDF のログアウトの認定に出せるように、RP-Initiated Logout の不足を直し、Session Management、Front-Channel Logout、Back-Channel Logout を実験的な機能として足す対応の、全体像と読む順。
status: proposed
started: 2026-12-15
---

## このページを読む目的

この対応が OP の何を変えるのかと、なぜ変えるのかを掴むためのページです。
RP が OP にログインしてからログアウトするまでの流れを図にし、この対応が変える部分に印を付けました。
実装のしかたは 9 つの実装方針のページに分けたので、ここでは、どのページが図のどの部分を扱うかを確かめてください。

## 判断してほしいこと

- 対応の範囲が、「したこと」と、「実装方針」の最後に書いた「しないこと」でよいか。
- 実装方針の 9 つの分け方に、抜けている作業がないか。
- 選ぶ余地がある 11 のケースは、2026-12-15 に会話で 9 つの問いにまとめて尋ねました。答えはまだです。どのケースがどの問いにあたるかは、「実装方針」の各項目に書きました。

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

この対応が変えるのは、色を付けた 10 の箱です。
足した 3 つの機能を有効にしないときは、「post_logout_redirect_uri が登録されたものか」と「クライアントを登録する」のほかは、これまでと同じに動きます。

- 「ディスカバリ」は、有効にした機能に応じて、`check_session_iframe`、`frontchannel_logout_supported`、`backchannel_logout_supported` などを載せます。
- 「クライアントを登録する」は、`post_logout_redirect_uris` と、フロントチャネル・バックチャネルのログアウトの URI を、クライアントのメタデータとして受け付けます。
- 「セッションにログインしたクライアントを記録する」は、この対応で足す箱です。通知の宛先を後で引けるように、クライアントの ID をセッションごとに残します。
- 「認可レスポンスを返す」は、Session Management を有効にしたときに、`session_state` を付けます。
- 「ID Token を発行する」は、足した機能のどれかを有効にしたときに、`sid` を入れます。
- 「check_session_iframe」は、この対応で足すエンドポイントです。
- 「post_logout_redirect_uri が登録されたものか」は、この対応で足す分かれ道です。いまは、登録されていない値が送られても、ヒントが正しければ確かめずにログアウトします。
- 「セッションを終える」は、終える前にセッションのクライアントを読み、有効にした機能に通知を任せます。
- 「logout token を POST する」と「iframe で開く」は、この対応で足す箱です。

「認可リクエストを受け、エンドユーザーを認証する」と、id_token_hint の分かれ道、確認の画面、最後のリダイレクトは変えません。
確認の画面は、登録されていないリダイレクト先から入る道が増えるだけで、画面そのものは同じです。

## したこと

まだ実装していません。
次のことをする提案です。

- RP-Initiated Logout で、登録されていない `post_logout_redirect_uri` が送られたときに、確認の画面を出します。
- ログアウトのメタデータを、クライアントの設定から読み、動的クライアント登録でも受け付けます。
- 実験的な機能として、`session-management`、`frontchannel-logout`、`backchannel-logout` を足します。
- 3 つの機能に共通する土台として、ID Token の `sid` と、セッションにログインしたクライアントの記録を足します。
- OIDF Conformance Suite のログアウトの 4 つの認定計画を、手元と CI で走らせられるようにします。

## 背景

OIDF は、ログアウトの仕様に従う OP を認定しています。
認定には、RP-Initiated Logout OP のプロファイルと、Session OP、Front-Channel OP、Back-Channel OP の少なくとも一つを、OP が対応するすべての response type で出す必要があります。
この対応では、その人の求めに沿って、4 つすべてを取れるようにします。

いまの OP には RP-Initiated Logout だけがあり、ほかの 3 つの仕様は実装されていません。
RP-Initiated Logout にも、認定の検査に落ちるところがあります。
手元で `oidcc-rp-initiated-logout-certification-test-plan` を `response_type=code` で走らせたところ、`oidcc-rp-initiated-logout-bad-post-logout-redirect-uri` と `oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri` が落ちました。
どちらも、登録されていない `post_logout_redirect_uri` を送り、OP がリダイレクトせず、エラーの画面を出すか、ログアウトしてよいかを確かめることを求める検査です。
いまの OP は、ヒントが正しければ確かめずにログアウトします。

仕様は、登録されていない値へのリダイレクトを禁じています。

> The OP also MUST NOT perform post-logout redirection if the "post_logout_redirect_uri" value supplied does not exactly match one of the previously registered "post_logout_redirect_uris" values.
>
> — OIDC RP-Initiated Logout 1.0 §3

いまの OP もリダイレクトはしていません。
足りないのは、確かめずにログアウトしてしまうところです。

## 実装方針

実装は、変わる仕組みごとに 9 つに分けました。
最初の 3 つで、機能の分け方と、RP-Initiated Logout の不足を直します。
次の 2 つで、3 つの機能が共通して使う土台を作ります。
その次の 3 つで、仕様ごとの機能を足します。
最後の 1 つで、認定の計画を走らせます。
土台を仕様ごとのページから分けたのは、`sid` とクライアントの記録が 3 つの機能のどれからも使われ、一つの機能のページに書くと、ほかの機能から読むときに辿りにくいからです。

- [CLI で選べるログアウトの機能を分ける](./cli-features/)：足す機能を CLI でどう選ばせるかを決めます。ほかのページは、ここで決めた機能の単位で書きます。問い 1 にあたります。
- [ログアウトのメタデータをクライアントに持たせる](./logout-client-metadata/)：機能の単位を受けて、`post_logout_redirect_uris` とログアウトの URI をどこに置き、登録のときにどう確かめるかを決めます。問い 3 にあたります。
- [登録されていないリダイレクト先で確認画面を出す](./unregistered-post-logout-redirect/)：前のページで決めた置き場所から登録された値を読み、送られた値が一致しないときの振る舞いを決めます。問い 2 にあたります。
- [ID Token に sid を入れる](./session-id/)：ここから土台です。ブラウザのセッションから `sid` を作り、ID Token に入れます。問い 4 にあたります。
- [セッションにログインしたクライアントを記録する](./logged-in-clients/)：`sid` と同じセッションに、通知の宛先になるクライアントを記録し、通知を送る場面を決めます。問い 5 と 6 にあたります。
- [バックチャネルでログアウトを知らせる](./backchannel-logout/)：記録したクライアントへ、`sid` を入れた logout token を送ります。問い 7 にあたります。
- [フロントチャネルでログアウトを知らせる](./frontchannel-logout/)：記録したクライアントのログアウトの URI を、`iss` と `sid` を付けて iframe で開きます。問い 8 にあたります。
- [check_session_iframe と session_state を出す](./session-management/)：通知の代わりに、RP が尋ねるための iframe と `session_state` を出します。問い 9 にあたります。
- [ログアウトの認定計画を手元と CI で走らせる](./conformance/)：ここまでの機能を、4 つの認定計画とすべての response type で確かめます。

しないこと：

- エンドユーザーが OP で別の操作をしてセッションが切り替わったとき（`prompt=login` で入り直したときなど）に、前のセッションのログアウトを通知することはしません。[通知を送る場面](./logged-in-clients/notification-trigger/)のケースで扱います。
- RP 側のログアウトの受け口は作りません。この OP は RP を含まないからです。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- この対応の PR で、記録を足した。
