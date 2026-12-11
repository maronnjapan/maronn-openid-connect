---
title: "response_mode がリクエストオブジェクトにあるとき"
description: リクエストオブジェクトの中に response_mode があるときに、OP がどのレスポンスモードで認可レスポンスを返すか。
status: implemented
assessment: spec-defined
specs:
  - OIDC Core 1.0 §6.3.3
  - OIDC Core 1.0 §3.1.2.1
tests:
  - 'packages/core/src/authorization-request.test.ts › mergeRequestObjectParams › response_mode › should take the response_mode of the request object over the one of the query'
  - 'packages/core/src/authorization-request.test.ts › mergeRequestObjectParams › response_mode › should add the response_mode of the request object to a query without one'
  - 'packages/core/src/authorization-request.test.ts › mergeRequestObjectParams › response_mode › should keep the response_mode of the query when the claim is an array or an object'
  - 'packages/core/src/authorization-request.test.ts › resolveRequestObjectParams › superseding query parameters › should let the response_mode of a request object supersede the one of the query'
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

## したこと

リクエストオブジェクト（`request`、または `request_uri` から取得したもの）を検証できたら、その中の `response_mode` で認可レスポンスを返します。クエリにも `response_mode` があるときは、リクエストオブジェクトの値を使います。リクエストオブジェクトに無ければクエリの値を使い、どちらにも無ければ response type の既定のモード（`code` はクエリ、インプリシットフローとハイブリッドフローはフラグメント）で返します。

この記録が扱うのは `form_post`、`fragment`、`query` です。JARM の値（`query.jwt`、`jwt`）は [JARM の response_mode がリクエストオブジェクトにあるとき](../jarm-response-mode-in-request-object/) で扱います。

レスポンスモードはリクエストオブジェクトを検証した後に決まるので、その後に見つけたエラーも同じモードで返します。例えば、`prompt=none` でセッションが無いときの `login_required`、パラメータの検証のエラー、リクエストオブジェクトの `response_type` か `client_id` がクエリと違うときの `invalid_request` です。これらのエラーの返し先は、前からリクエストオブジェクトの `redirect_uri` でした。検証できないリクエストオブジェクトのエラーは [リクエストオブジェクトを検証できないとき](../unverifiable-request-object/) で扱います。

値の扱いは、リクエストオブジェクトのほかのパラメータと同じです。文字列ならそのまま使い、数値と真偽値は文字列に直し、配列とオブジェクトは無視します（core の `mergeRequestObjectParams()`）。

これまでの OP は、リクエストオブジェクトの `response_mode` を無視し、クエリの値か既定のモードで返していました。

## 根拠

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

> response_mode
> OPTIONAL. Informs the Authorization Server of the mechanism to be
> used for returning parameters from the Authorization Endpoint.
>
> — OIDC Core 1.0 §3.1.2.1

`response_mode` は認可リクエストのパラメータの一つです（§3.1.2.1）。§6.3.3 は、リクエストオブジェクトとクエリを合わせた集合を使い、両方にあるパラメータにはリクエストオブジェクトの値を使うと MUST で定めています。パラメータによる例外は書かれていないので、選ぶ余地はありません。合わせた集合で通常どおり検証するので、検証で見つけたエラーも、その集合の `response_mode` で返します。

## 実装

core がクエリの `response_mode` をリクエストオブジェクトの値で上書きし、レスポンスモードを決めるステップが、上書きした後の値を読みます。

- `packages/core/src/authorization-request.ts` の `mergeRequestObjectParams()` が、上書きするパラメータの一覧に `response_mode` を持ちます。クレームの値が文字列ならそのまま使い、数値と真偽値は文字列に直し、配列とオブジェクトは無視します。クレームに無ければ、クエリの値が残ります。
- `apps/hono/src/oidc-provider/features/request-object/steps/resolve-request-object.ts` の `resolveRequestObject()` が、検証できたリクエストオブジェクトで上書きしたパラメータ（`effectiveParams`）を返します。
- `apps/hono/src/oidc-provider/endpoints/authorize/pipeline.ts` の `processAuthorizationRequest()` が、`redirect_uri` を確かめた後に、`effectiveParams` を `resolveFormPostResponseContext()` と `resolveFragmentResponseContext()` に渡し、決まったレスポンスモード（`responseMode`）を、後のステップと、エラーを結果に変える `authorizationErrorOutcome()` に渡します。そのため、検証の後に見つけたエラーも同じモードで返ります。
- `apps/hono/src/oidc-provider/features/form-post-response-mode/steps/resolve-form-post-response-mode.ts` の `resolveFormPostResponseContext()` が `form_post` を、`apps/hono/src/oidc-provider/features/implicit-flow/steps/resolve-fragment-response-mode.ts` の `resolveFragmentResponseContext()` がフラグメントを決めます。どちらも、受け取ったパラメータの `response_mode` だけを読みます。
- Next.js は、`apps/nextjs/src/app/authorize/route.ts` が同じ順で呼びます。

## 確かめ方

- packages/core のテスト（先頭の `tests` 欄）で、`mergeRequestObjectParams()` がリクエストオブジェクトの `response_mode` でクエリの値を上書きすること、クエリに無い値を足すこと、配列やオブジェクトの値を無視することを確かめています。
- apps/hono の認可エンドポイントのテストで、リクエストオブジェクトの中だけに `response_mode=form_post` を置いたリクエストに、`login_required` をフォームで返すこと、クエリの値よりリクエストオブジェクトの値を使うこと、トランザクションに記録して同意の後も同じモードで返すこと、インプリシットフローでも使うこと、クエリと `response_type` が合わないエラーもそのモードで返すことを確かめています。
- apps/nextjs の認可エンドポイントのテストで、リクエストオブジェクトの中だけに置いた `response_mode=form_post` で `login_required` をフォームで返すことを確かめています。
- OIDF Conformance Suite の Form Post OP の3つのプランでは、`oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported` と `oidcc-ensure-request-object-with-redirect-uri` が、`response_mode=form_post` をリクエストオブジェクトの中にだけ置き、認可レスポンスがフォームの POST で届くことを検査します。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- リクエストオブジェクトの `response_mode` を使うようにした PR で、この記録を足した。それまでの OP は、core の `mergeRequestObjectParams()` が上書きするパラメータに `response_mode` が無く、リクエストオブジェクトの値を無視していた。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
