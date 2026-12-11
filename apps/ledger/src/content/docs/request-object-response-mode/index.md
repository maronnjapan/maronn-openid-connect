---
title: "リクエストオブジェクトの response_mode を使う"
description: リクエストオブジェクトの中の response_mode で認可レスポンスを返すようにした対応の、全体と実装の計画。
status: implemented
started: 2026-12-06
prs: [295]
---

## したこと

リクエストオブジェクト（`request`、または `request_uri` から取得したもの）の中の `response_mode` で、認可レスポンスを返すようにしました。クエリにも `response_mode` があるときは、リクエストオブジェクトの値を使います。`form_post`、フラグメント、JARM の `query.jwt` と `jwt` のどれにも、同じ規則が当たります。

リクエストオブジェクトを検証できないときのエラーは変えていません。これまでどおり、リダイレクトせずに OP で返します。

## 背景

OIDC Core 1.0 §6.3.3 は、リクエストオブジェクトとクエリのパラメータを合わせ、両方にあるパラメータにはリクエストオブジェクトの値を使うと定めています。これまでの OP は、`response_mode` をクエリからしか読んでいませんでした。

OIDF Conformance Suite の Form Post OP の 3 つのプランは、Request Object の 2 つの module（`oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported` と `oidcc-ensure-request-object-with-redirect-uri`）で、`response_mode=form_post` をリクエストオブジェクトの中にだけ置きます。OP は response type の既定のモードで応答していたので、この 2 つの module がどのプランでも FAILED になっていました。

## 実装の計画

1. **core が上書きするパラメータに `response_mode` を足す。** `packages/core` の `mergeRequestObjectParams()` は、クエリのパラメータをリクエストオブジェクトのクレームで上書きします。その上書きするパラメータの一覧に `response_mode` を足します。レスポンスモードを決める 3 つの機能（`form_post`、インプリシットフローのフラグメント、JARM）は、どれも上書きした後のパラメータを読むので、機能の側は変えません。機能ごとにリクエストオブジェクトのクレームを読む形（`dpop` が `dpop_jkt` を読む形）は採りません。`response_mode` は OIDC Core 自身のパラメータで、3 つの機能が読み、`scope` や `prompt` と同じ §6.3.3 の規則が当たるからです。この項目が決める振る舞いは、ケース [response_mode がリクエストオブジェクトにあるとき](./response-mode-in-request-object/) に記録しました。
2. **JARM も同じ一覧に従わせる。** 1 の変更は、JARM の判定にも効きます。JARM は実験的な機能なので、これまでの振る舞いを保つ例外にする道もあり、実装の前に相談しました。ケース [JARM の response_mode がリクエストオブジェクトにあるとき](./jarm-response-mode-in-request-object/) で、例外にしない案に合意しています。
3. **検証できないリクエストオブジェクトのエラーは変えない。** 検証できないリクエストオブジェクトの `redirect_uri` と `response_mode` は信用できないので、エラーは OP のエラー画面か JSON で返したままにします。台帳より前から実装していた振る舞いです。この対応がレスポンスモードの決まり方を変えるので、ケース [リクエストオブジェクトを検証できないとき](./unverifiable-request-object/) に記録し、いまの実装のままにすることに合意しました。
4. **上書きするパラメータの一覧を、関数の中へ移す。** 一覧は、モジュールの最上位の定数（`REQUEST_OBJECT_OVERRIDE_KEYS`）でした。地図は PR の変更を関数ごとに数えるので、最上位の定数の変更は「関数の外の変更」になります。そのままでは `mergeRequestObjectParams()` が「JSDoc だけ変えた」と表示され、届く先も、変更メモも、テストも求められませんでした。一覧を読むのはこの関数だけなので、関数の本体へ移します。地図の側で、関数が読む最上位の値の変更をその関数の変更として数える形は採りません。すべての PR の変更の数え方が変わるからです。
5. **レスポンスモードを決める関数の JSDoc を直す。** Hono と Next.js の `resolveFormPostResponseContext()`、`resolveJarmResponseContext()`、`resolveFragmentResponseContext()` の JSDoc は、リクエストオブジェクトの `response_mode` を判定に使わないと書いていました。受け取るパラメータにリクエストオブジェクトの値が入る、という説明に直します。コードは変えません。samples は CLI から再生成します。
6. **テストを足す。** core では、`mergeRequestObjectParams()` が `response_mode` を上書きすること、クエリに無い値を足すこと、配列やオブジェクトの値を無視することを確かめます。Hono の `processAuthorizationRequest()` と Next.js の `GET /authorize` では、リクエストオブジェクトの中だけに置いた `response_mode` で応答すること、検証の後に見つけたエラーも同じモードで返すこと、検証できないリクエストオブジェクトにはどのモードも使わないことを確かめます。
7. **Form Post OP のプランを Conformance のハーネスに足す。** Form Post Basic OP、Form Post Implicit OP、Form Post Hybrid OP の 3 つのプランを `tests/conformance` に足し、`run-conformance` のラベルを付けた PR でも実行します。`samples/hono-cloudflare` では、3 つのプランのすべての module が PASSED になりました。ほかの 3 つのサンプルと、manual review が必要な module は実行していません。
8. **台帳の検査が、OIDC Core 1.0 の引用も確かめるようにする。** この対応のケースは、OIDC Core 1.0 を根拠にします。仕様の写しに OpenID Foundation のテキスト版を足し、台帳の検査（`lint-ledger`）が、RFC と同じように条文と一字一句照らし合わせるようにします。
9. **リリース。** 変更は core と cli の patch で出します。core を上げるので、リリース契約に従い、experimental と google-login の core の peer の下限を `>=0.12.1` に上げ、patch で出します。
10. **しないこと。** リクエストオブジェクトの中の `registration` は、クエリにあるときと違って拒否されず、無視されます。この対応では直さず、別の対応で扱います。

## 実装

変えたコードは、core が上書きするパラメータの一覧だけです。レスポンスモードを決める 3 つの機能のステップは、上書きした後のパラメータを前から読んでいたので、コードは変えていません。

- 上書き：`packages/core/src/authorization-request.ts` の `mergeRequestObjectParams()` が、関数の中の一覧（`overrideKeys`）に `response_mode` を持ちます。同じファイルの `resolveRequestObjectParams()` が、検証できたリクエストオブジェクトのクレームをこの関数に渡し、上書きしたパラメータ（`effectiveParams`）を返します。
- リクエストオブジェクトのステップ：`apps/hono/src/oidc-provider/features/request-object/steps/resolve-request-object.ts` の `resolveRequestObject()` が、`resolveRequestObjectParams()` を呼びます。
- レスポンスモードを決めるステップ：`apps/hono/src/oidc-provider/endpoints/authorize/pipeline.ts` の `processAuthorizationRequest()` が、`effectiveParams` を `resolveJarmResponseContext()`、`resolveFormPostResponseContext()`、`resolveFragmentResponseContext()` に、この順で渡します。
- 3 つのステップのファイル：`apps/hono/src/oidc-provider/features/jarm/steps/resolve-jarm-response-mode.ts`、`apps/hono/src/oidc-provider/features/form-post-response-mode/steps/resolve-form-post-response-mode.ts`、`apps/hono/src/oidc-provider/features/implicit-flow/steps/resolve-fragment-response-mode.ts`。この対応では JSDoc だけを直しました。
- Next.js：`apps/nextjs/src/app/authorize/route.ts` が同じ順で呼び、ステップは `apps/nextjs/src/app/_oidc-provider/features` の下の同じファイルにあります。
- 適合性テスト：Form Post の 3 つのプランを、`tests/conformance/scripts/create-op-config.mjs` に足しました。

## 合意

人の確認はまだです。相談したのは、選ぶ余地があった 2 つのケースだけです。ほかの項目は、相談せずに実装しました。

## 経緯

- PR #295 で実装した。関数ごとの意図は、変更メモ `apps/map/changes/request-object-response-mode.md` に書いた。
- 台帳を対応とケースの二段にした PR #296 で、この記録を、PR #295 の本文、コミット、変更メモから書き起こした。3 つのケースの記録は、`authorize/` からこの対応の下へ移した。実装は変えていない。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
