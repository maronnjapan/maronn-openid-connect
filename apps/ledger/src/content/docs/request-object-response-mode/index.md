---
title: "リクエストオブジェクトの response_mode を使う"
description: リクエストオブジェクトの中の response_mode で認可レスポンスを返すようにした対応の、全体像と読む順。
status: implemented
started: 2026-12-06
prs: [295]
---

## このページを読む目的

この対応が OP の何を変えたのかと、なぜ変えたのかを掴むためのページです。
認可エンドポイントの処理の流れを図にし、変えた部分に印を付けました。
実装のしかたは 3 つの実装方針のページに分けたので、ここでは、どのページが図のどの部分を扱うかを確かめてください。

## 判断してほしいこと

- 対応の範囲が、「したこと」と、「実装方針」の最後に書いた「しないこと」でよいか。
- 実装方針の 3 つの分け方に、抜けている作業がないか。

コードとケースの判断は、それぞれのページで求めます。
このページでは、そこまで読まなくて構いません。

## 全体像

この対応には、2 つの用語が出てきます。
**リクエストオブジェクト**は、認可リクエストのパラメータを 1 つの JWT にまとめたものです。
クライアントは、`request` パラメータで JWT そのものを渡すか、`request_uri` パラメータで JWT の置き場所を渡します。
**レスポンスモード**は、認可レスポンスのパラメータをクライアントへ届ける方法で、`response_mode` パラメータが指定します。
クエリに付ける、フラグメントに付ける、フォームで POST させる（`form_post`）、1 つの JWT に入れる（JARM）といった方法があります。

認可エンドポイントは、リクエストを次の順に処理します。

```mermaid
flowchart TD
  request["認可リクエストを受ける<br>クエリと、request か request_uri"]
  verify{"リクエストオブジェクトを<br>検証できたか"}
  opError["OP でエラーを返す<br>エラー画面か JSON、リダイレクトしない"]
  merge["クエリとリクエストオブジェクトを合わせる<br>response_mode もリクエストオブジェクトの値にする"]:::changed
  mode["レスポンスモードを決める<br>JARM、form_post、フラグメントの順に見る"]
  validate["パラメータを検証し、認証と同意へ進む"]
  respond["決めたモードで認可レスポンスを返す<br>成功もエラーも同じモード"]

  request --> verify
  verify -- できない --> opError
  verify -- できた --> merge
  merge --> mode
  mode --> validate
  validate --> respond
```

この対応がコードの振る舞いを変えたのは、「クエリとリクエストオブジェクトを合わせる」だけです。
その先の「レスポンスモードを決める」は、合わせた結果を前から読んでいたので、コードを変えなくても振る舞いが変わります。
リクエストオブジェクトが無いリクエストでは、合わせる処理はクエリの値をそのまま返すので、何も変わりません。

## したこと

リクエストオブジェクトの中の `response_mode` で、認可レスポンスを返すようにしました。
クエリにも `response_mode` があるときは、リクエストオブジェクトの値を使います。
`form_post`、フラグメント、JARM の `query.jwt` と `jwt` のどれにも、同じ規則が当たります。

リクエストオブジェクトを検証できないときのエラーは変えていません。
これまでどおり、リダイレクトせずに OP で返します（図の「できない」の分かれ道）。

## 背景

リクエストオブジェクトとクエリの両方にパラメータがあるときの扱いは、リクエストオブジェクトの検証を定める OIDC Core 1.0 §6.3.3 にあります。

> The Authorization Server MUST assemble the set of Authorization
> Request parameters to be used from the Request Object value and the
> OAuth 2.0 Authorization Request parameters (minus the "request" or
> "request_uri" parameters). If the same parameter exists both in the
> Request Object and the OAuth Authorization Request parameters, the
> parameter in the Request Object is used.
>
> — OIDC Core 1.0 §6.3.3

リクエストオブジェクトとクエリのパラメータを合わせ、両方にあるパラメータにはリクエストオブジェクトの値を使う、という定めです。
条文はパラメータを区別していません。
ところが、これまでの OP は、`response_mode` だけをクエリからしか読んでいませんでした。

この食い違いが表に出るのが、OIDF Conformance Suite の Form Post OP の 3 つのプランです。
これらのプランは、Request Object の 2 つの module（`oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported` と `oidcc-ensure-request-object-with-redirect-uri`）で、`response_mode=form_post` をリクエストオブジェクトの中にだけ置きます。
OP は response type の既定のモードで応答していたので、この 2 つの module がどのプランでも FAILED になっていました。

## 実装方針

実装は 3 つの方針に分けました。
上から順に読むと、変えた部分、変えずに済んだ部分、確かめ方の順に、図の流れに沿って追えます。

1. [core で response_mode を上書きする](./merge-in-core/)：図の「クエリとリクエストオブジェクトを合わせる」を扱います。この対応でコードの振る舞いを変えたのは、ここだけです。core の `mergeRequestObjectParams()` が上書きするパラメータに `response_mode` を足しました。仕様が決めるケースと、JARM を例外にするかを選んだケースが、この方針の下にあります。
2. [OP は合わせたパラメータからレスポンスモードを決める](./response-mode-steps/)：方針 1 の結果を受け取る側です。図の「レスポンスモードを決める」と、検証できなかったときの「OP でエラーを返す」を扱います。OP のパイプラインは前から合わせた後のパラメータを読んでいたので、コードは変えず、関数の説明だけを直しました。検証できないリクエストオブジェクトのエラーをどこへ返すかを選んだケースが、この方針の下にあります。
3. [テストと Conformance で確かめ、リリースする](./checks-and-release/)：方針 1 と 2 が決めた振る舞いを、どのテストと検査で確かめたかと、どのパッケージをどう出したかを扱います。OP の振る舞いを新しく決めるところがないので、ケースはありません。

この対応でしないことも、1 つ決めました。
リクエストオブジェクトの中の `registration` は、クエリにあるときと違って拒否されず、無視されます。
この対応では直さず、別の対応で扱います。

## 合意

人の確認はまだです。
相談したのは、選ぶ余地があった 2 つのケースだけです。
ほかの項目は、相談せずに実装しました。

## 経緯

- PR #295 で実装した。関数ごとの意図は、変更メモ `apps/map/changes/request-object-response-mode.md` に書いた。
- 台帳を対応とケースの二段にした PR #296 で、この記録を、PR #295 の本文、コミット、変更メモから書き起こした。3 つのケースの記録は、`authorize/` からこの対応の下へ移した。実装は変えていない。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 で、「実装の計画」の 10 項目を 3 つの実装方針のページに分け、全体像の図を足した。3 つのケースの記録は、扱う実装方針の下へ移した。実装は変えていない。
- 根拠に原文を示すようにした PR #307 で、背景が言い換えていた OIDC Core 1.0 §6.3.3 の定めを、原文の引用にした。実装は変えていない。
