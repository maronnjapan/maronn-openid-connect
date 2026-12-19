---
title: "response_mode がリクエストオブジェクトにあるとき"
description: リクエストオブジェクトの中に response_mode があるときに、OP がどのレスポンスモードで認可レスポンスを返すか。
status: implemented
assessment: spec-defined
specs:
  - OIDC Core 1.0 §6.3.3
  - OIDC Core 1.0 §3.1.2.1
  - OIDC Core 1.0 §3.1.2.5
  - OIDC Core 1.0 §3.2.2.5
  - OIDC Core 1.0 §3.3.2.5
  - OIDC Core 1.0 §3.1.2.6
focus: [merge, mode, respond]
tests:
  - 'apps/hono/src/oidc-provider/core/authorization-request.test.ts › mergeRequestObjectParams › response_mode › should take the response_mode of the request object over the one of the query'
  - 'apps/hono/src/oidc-provider/core/authorization-request.test.ts › mergeRequestObjectParams › response_mode › should add the response_mode of the request object to a query without one'
  - 'apps/hono/src/oidc-provider/core/authorization-request.test.ts › mergeRequestObjectParams › response_mode › should keep the response_mode of the query when the claim is an array or an object'
  - 'apps/hono/src/oidc-provider/core/authorization-request.test.ts › resolveRequestObjectParams › superseding query parameters › should let the response_mode of a request object supersede the one of the query'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should post login_required when only the request object asks for form_post'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should post the code in the response_mode of the request object rather than the one of the query'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should record the response_mode of the request object on the transaction it continues on the login screen with'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should post the error of a response_type that differs from the query in the response_mode of the request object'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should post an error of the Implicit Flow when only the request object asks for form_post'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should redirect in the fragment when the request object asks for it over form_post in the query'
  - 'apps/nextjs/src/app/authorize/route.test.ts › GET /authorize › response_mode in the Request Object › should post login_required when only the request object asks for form_post'
conformance:
  - oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported
  - oidcc-ensure-request-object-with-redirect-uri
---

## このページを読む目的

[方針 1](../) の実装が決める OP の振る舞いを、仕様の条文と照らすページです。
リクエストオブジェクトに `response_mode` があるとき、OP がどのレスポンスモードで応答するかを書きました。
この対応の中心になるケースで、ほかの 2 つのケースは、このケースの規則の例外を作るかどうかを扱います。

## 判断してほしいこと

- 「仕様が決めていて、選ぶ余地がない」という見立てでよいか。
- 引いた条文が、この振る舞いの根拠として足りているか。

この記録は、選ぶ余地がないと見立てたので、合意を待たずに実装しました。
選ぶ余地があると思えば、気になる点として返してください。
記録を要相談に戻し、案を比べ直します。

## いま見ているところ

方針 1 が、上書きするパラメータの一覧に `response_mode` を足しました。
その結果、合わせた後のパラメータに、リクエストオブジェクトの `response_mode` が入ります。
このケースは、その値が「レスポンスモードを決める」と「認可レスポンスを返す」にどう効くかを決めます。

## したこと

リクエストオブジェクト（`request`、または `request_uri` から取得したもの）を検証できたら、その中の `response_mode` で認可レスポンスを返します。
どの値を使うかは、次の順に決まります。

1. リクエストオブジェクトに `response_mode` があれば、その値を使います。クエリにも `response_mode` があるときも、リクエストオブジェクトの値を使います。
2. リクエストオブジェクトに無ければ、クエリの値を使います。
3. どちらにも無ければ、response type の既定のモードで返します。`code` はクエリ、インプリシットフローとハイブリッドフローはフラグメントです（根拠の 3 つ目から 5 つ目の条文）。

この記録が扱う値は、`form_post`、`fragment`、`query` です。
JARM の値（`query.jwt`、`jwt`）にも同じ規則を当てるかは、次のケース [JARM の response_mode がリクエストオブジェクトにあるとき](../jarm-response-mode-in-request-object/) で扱います。

レスポンスモードは、リクエストオブジェクトを検証した後に決まります。
そのため、その後に見つけたエラーも同じモードで返します。
例えば、`prompt=none` でセッションが無いときの `login_required`、パラメータの検証のエラー、リクエストオブジェクトの `response_type` か `client_id` がクエリと違うときの `invalid_request` です。
これらのエラーの返し先は、前からリクエストオブジェクトの `redirect_uri` でした。
反対に、検証できないリクエストオブジェクトのエラーにはレスポンスモードを使いません。
その振る舞いは、方針 2 のケース [リクエストオブジェクトを検証できないとき](../../response-mode-steps/unverifiable-request-object/) で扱います。

値の扱いは、リクエストオブジェクトのほかのパラメータと同じです。
文字列ならそのまま使い、数値と真偽値は文字列に直し、配列とオブジェクトは無視します（[方針 1](../) の `mergeRequestObjectParams()` のコード）。

これまでの OP は、リクエストオブジェクトの `response_mode` を無視し、クエリの値か既定のモードで返していました。

## 根拠

実装したのは、クエリとリクエストオブジェクトの両方に置ける `response_mode` の、どちらの値で応答するかです。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
1 つ目は、`response_mode` が、リクエストオブジェクトに入れられる認可リクエストのパラメータなのかです。
2 つ目は、同じパラメータが両方にあるときに、どちらの値を使うと決まっているかです。
3 つ目は、使うと決まった `response_mode` が、成功のレスポンスとエラーレスポンスの返し方をどう変えるかです。

**なぜこの条文を引くか**：`response_mode` が認可リクエストのパラメータでなければ、リクエストオブジェクトのパラメータの規則は当たりません。
そこで、認可リクエストのパラメータを定める §3.1.2.1 から、`response_mode` の定義を引きます。

> response_mode
>
> OPTIONAL. Informs the Authorization Server of the mechanism to be
> used for returning parameters from the Authorization Endpoint.
> This use of this parameter is NOT RECOMMENDED when the Response
> Mode that would be requested is the default mode specified for the
> Response Type.
>
> — OIDC Core 1.0 §3.1.2.1

**この条文から決まること**：`response_mode` は、`scope` や `prompt` と並ぶ認可リクエストのパラメータです。
したがって、リクエストオブジェクトに入れられるパラメータの 1 つです。
後半の NOT RECOMMENDED は、response type の既定と同じモードを、このパラメータでわざわざ求めることを勧めない、という定めです。
値をクエリとリクエストオブジェクトのどちらに置くかには触れていないので、どちらの値を使うかは、この条文からは決まりません。

**なぜこの条文を引くか**：同じパラメータが両方にあるときの扱いは、リクエストオブジェクトの検証を定める §6.3.3 が決めています。
core の `mergeRequestObjectParams()` が実装しているのは、この段落です。

> The Authorization Server MUST assemble the set of Authorization
> Request parameters to be used from the Request Object value and the
> OAuth 2.0 Authorization Request parameters (minus the "request" or
> "request_uri" parameters). If the same parameter exists both in the
> Request Object and the OAuth Authorization Request parameters, the
> parameter in the Request Object is used. Using the assembled set of
> Authorization Request parameters, the Authorization Server then
> validates the request the normal manner for the flow being used, as
> specified in Sections 3.1.2.2, 3.2.2.2, or 3.3.2.2.
>
> — OIDC Core 1.0 §6.3.3

**この条文から決まること**：リクエストオブジェクトとクエリを合わせた集合を使うことが MUST で、両方にあるパラメータにはリクエストオブジェクトの値を使います。
パラメータによる例外は書かれていないので、`response_mode` にも選ぶ余地はありません。
条文は、合わせた集合で通常どおり検証するとも定めています。
そのため、検証で見つけたエラーにも、その集合の `response_mode` が当たります。
エラーをそのモードで返すことは、最後に引く §3.1.2.6 が定めています。

**なぜこの条文を引くか**：使うと決まった `response_mode` が返し方をどう変えるかは、認可レスポンスの節が、フローごとに決めています。
認可コードフローの成功のレスポンスを定めるのは §3.1.2.5 です。

> When using the Authorization Code Flow, the Authorization Response
> MUST return the parameters defined in Section 4.1.2 of OAuth 2.0
> [RFC6749] by adding them as query parameters to the "redirect_uri"
> specified in the Authorization Request using the
> "application/x-www-form-urlencoded" format, unless a different
> Response Mode was specified.
>
> — OIDC Core 1.0 §3.1.2.5

**この条文から決まること**：認可コードフローの既定のモードはクエリです。
別のレスポンスモードを求められたときは、クエリではなく、そのモードで返します。
「したこと」の 3 の、`code` の既定のモードは、この条文によります。

**なぜこの条文を引くか**：インプリシットフローの既定のモードは、成功のレスポンスを定める §3.2.2.5 が決めています。

> When using the Implicit Flow, all response parameters are added to
> the fragment component of the Redirection URI, as specified in OAuth
> 2.0 Multiple Response Type Encoding Practices [OAuth.Responses],
> unless a different Response Mode was specified.
>
> — OIDC Core 1.0 §3.2.2.5

**この条文から決まること**：インプリシットフローの既定のモードはフラグメントです。
ここでも、別のレスポンスモードを求められたときは、そのモードで返します。

**なぜこの条文を引くか**：ハイブリッドフローの成功のレスポンスを定める §3.3.2.5 は、インプリシットフローの節を引いて返し方を決めています。

> When using the Hybrid Flow, Authentication Responses are made in the
> same manner as for the Implicit Flow, as defined in Section 3.2.2.5,
> with the exception of the differences specified in this section.
>
> — OIDC Core 1.0 §3.3.2.5

**この条文から決まること**：ハイブリッドフローの返し方は、インプリシットフローと同じです。
したがって、既定のモードはフラグメントで、別のレスポンスモードを求められたときはそのモードで返します。

**なぜこの条文を引くか**：「したこと」では、リクエストオブジェクトを検証した後に見つけたエラーも、同じモードで返すとしました。
認可コードフローのエラーレスポンスの返し方は、§3.1.2.6 が定めています。

> When using the Authorization Code Flow, the error response parameters
> are added to the query component of the Redirection URI, unless a
> different Response Mode was specified.
>
> — OIDC Core 1.0 §3.1.2.6

**この条文から決まること**：エラーレスポンスも、成功のレスポンスと同じく、求められたレスポンスモードで返します。
求められたモードは、§6.3.3 が定める、合わせた後のパラメータの `response_mode` です。
そのため、`login_required` などのエラーも、リクエストオブジェクトの `response_mode` で返します。

## 確かめ方

テストとプランの全体は、[方針 3](../../checks-and-release/) にコードと一緒に示しました。
このケースを支えるのは、次の検査です。

- core のテスト（先頭の `tests` 欄）で、`mergeRequestObjectParams()` がリクエストオブジェクトの `response_mode` でクエリの値を上書きすること、クエリに無い値を足すこと、配列やオブジェクトの値を無視することを確かめています。
- apps/hono の認可エンドポイントのテストで、リクエストオブジェクトの中だけに `response_mode=form_post` を置いたリクエストに、`login_required` をフォームで返すこと、クエリの値よりリクエストオブジェクトの値を使うこと、トランザクションに記録して同意の後も同じモードで返すこと、インプリシットフローでも使うこと、クエリと `response_type` が合わないエラーもそのモードで返すことを確かめています。
- apps/nextjs の認可エンドポイントのテストで、リクエストオブジェクトの中だけに置いた `response_mode=form_post` で `login_required` をフォームで返すことを確かめています。
- OIDF Conformance Suite の Form Post OP の 3 つのプランでは、`oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported` と `oidcc-ensure-request-object-with-redirect-uri` が、`response_mode=form_post` をリクエストオブジェクトの中にだけ置き、認可レスポンスがフォームの POST で届くことを検査します。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- リクエストオブジェクトの `response_mode` を使うようにした PR で、この記録を足した。それまでの OP は、core の `mergeRequestObjectParams()` が上書きするパラメータに `response_mode` が無く、リクエストオブジェクトの値を無視していた。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 で、この記録を実装方針「core で response_mode を上書きする」の下へ移し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞いと引用は変えていない。
- 根拠に原文を示すようにした PR #307 で、§3.1.2.1 の引用を `response_mode` の定義の終わりまで延ばし、既定のモードとエラーの返し方の条文（§3.1.2.5、§3.2.2.5、§3.3.2.5、§3.1.2.6）を足した。振る舞いは変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
