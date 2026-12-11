---
title: "リクエストオブジェクトを検証できないとき"
description: 署名や形式を検証できないリクエストオブジェクトを受けたときに、OP がエラーをどこへ、どのレスポンスモードで返すか。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §6.3.2
  - OIDC Core 1.0 §3.1.2.6
  - RFC 6749 §4.1.2.1
focus: [verify, opError]
tests:
  - 'packages/core/src/authorization-request.test.ts › resolveRequestObjectParams › error redirectability › should throw without a redirect uri when the request object cannot be parsed'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › Errors › should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for'
  - 'apps/nextjs/src/app/authorize/route.test.ts › GET /authorize › response_mode in the Request Object › should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for'
agreed: { on: 2026-12-06, how: individual, where: chat, timing: after, chose: 案 A }
---

## このページを読む目的

リクエストオブジェクトを検証できないときに、エラーをどこへ返すかを決めたページです。
この対応は、リクエストオブジェクトの `response_mode` を使うようにしました。
そこで、検証できないリクエストオブジェクトの `response_mode` は使わない、という境目をここに残します。
振る舞いは台帳より前から実装していたもので、この対応では変えていません。

## 判断してほしいこと

このケースは、実装の後に「案 A」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 検証できないリクエストオブジェクトのエラーは、リダイレクトせず、OP のエラー画面か JSON で返す。
- クエリやリクエストオブジェクトが `response_mode` を求めていても、そのモードは使わない。

## いま見ているところ

リクエストオブジェクトを検証できなかったときの分かれ道と、その先の「OP でエラーを返す」です。
この分かれ道は、「レスポンスモードを決める」より前にあります。
検証できないとレスポンスモードが決まる前に処理を抜けることは、[方針 2](../) のコードで示しました。

## したこと

リクエストオブジェクトを検証できないときは、エラーをクライアントへリダイレクトせず、OP で返します。
ブラウザには OP のエラー画面を、`Accept: application/json` の呼び出し元には JSON の OAuth のエラーレスポンスを返します。
リダイレクトしないので、レスポンスモードは使いません。
クエリやリクエストオブジェクトが `response_mode=form_post` を求めていても同じです。

検証できないのは、次のときです。

- 形式が JWT でない、`alg` が受け付けるものでないかクライアントが登録したものと違う、鍵が見つからない、署名が合わない（`invalid_request_object`）。
- `request_uri` が登録されていない、または取得できない（`invalid_request_uri`）。
- `request` と `request_uri` を両方送った（`invalid_request`）。

検証できないリクエストオブジェクトの `redirect_uri` と `response_mode` は信用できないので使いません。
クエリの値も、リクエスト全体を確かめられないので、リダイレクトには使いません。

検証できた後に見つけたエラーは、扱いが違います。
`response_type` か `client_id` がクエリと違うときなどのエラーは、リクエストオブジェクトの `redirect_uri` へ、その `response_mode` で返します。
その振る舞いは、方針 1 のケース [response_mode がリクエストオブジェクトにあるとき](../../merge-in-core/response-mode-in-request-object/) で扱います。

## 根拠

実装しているのは、検証できないリクエストオブジェクトのエラーを、どこへ返すかです。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
エラーを返すことが決まっているか、そのエラーをクライアントへ返すと決まっているか、信用できないリダイレクト先をどう扱うと決まっているかです。

**なぜこの条文を引くか**：まず、検証できないときに OP が何をしなければならないかを確かめます。
リクエストオブジェクトの署名の検証を定めるのは §6.3.2 です。

> The Authorization Server MUST return an error if signature validation
> fails.
>
> — OIDC Core 1.0 §6.3.2

**この条文から決まること**：エラーを返すことは MUST です。
どこへ返すかは、この条文には書かれていません。

**なぜこの条文を引くか**：次に、返すエラーがどう定義されているかを確かめます。
`invalid_request_object` を定めるのは、認証エラーレスポンスの §3.1.2.6 です。

> invalid_request_object
> The "request" parameter contains an invalid Request Object.
>
> — OIDC Core 1.0 §3.1.2.6

**この条文から決まること**：エラーコードは `invalid_request_object` です。
§3.1.2.6 は、このコードを、クライアントへ返す認証エラーレスポンスのコードとして定めています。
そのため、リダイレクトで返す読み方ができます。

**なぜこの条文を引くか**：一方で、検証できないリクエストオブジェクトに入っていた `redirect_uri` は、正しいと確かめられていません。
確かめられないリダイレクト先の扱いは、OAuth 2.0 の認可エンドポイントのエラーを定める RFC 6749 §4.1.2.1 にあります。

> If the request fails due to a missing, invalid, or mismatching
> redirection URI, or if the client identifier is missing or invalid,
> the authorization server SHOULD inform the resource owner of the
> error and MUST NOT automatically redirect the user-agent to the
> invalid redirection URI.
>
> — RFC 6749 §4.1.2.1

**この条文から決まること**：正しくないリダイレクト先へは、自動でリダイレクトしてはなりません。
この条文に沿えば、リダイレクトせずに OP で返す読み方ができます。
§3.1.2.6 に沿う読み方と、この条文に沿う読み方のどちらを採るかに、選ぶ余地があります。

## 比べた案

- **案 A（推奨・いまの実装）**：リダイレクトせず、OP のエラー画面か JSON で返す。検証できないリクエストの値で、ブラウザをどこかへ送ることがない。失うもの：クライアントはエラーをリダイレクトで受け取れず、エンドユーザーが OP の画面でエラーを見る。
- **案 B**：クエリに `redirect_uri` があり、クライアントの登録と一致すれば、クエリの `response_mode`（無ければ response type の既定のモード）で、`invalid_request_object` をリダイレクトで返す。§3.1.2.6 に沿い、クライアントがエラーを受け取れる。失うもの：検証できなかったリクエストの値（`redirect_uri`、`response_mode`、`state`）でリダイレクトする。`redirect_uri` や `response_mode` をリクエストオブジェクトにだけ置くクライアント（OIDF Conformance Suite もそうする）には、エラーを返せないか、求めたのと違うモードで返る。

## 確かめ方

- packages/core のテスト（先頭の `tests` 欄）で、解析できないリクエストオブジェクトに、リダイレクト先も `state` も持たない `invalid_request_object` を投げることを確かめています。
- apps/hono の認可エンドポイントのテストで、署名のないリクエストオブジェクトを受け付けない設定のとき、クエリとリクエストオブジェクトが `response_mode=form_post` を求めていても、リダイレクトもフォームも返さずに OP で `invalid_request_object` を返すことを確かめています。このテストのコードは、[方針 3](../../checks-and-release/) に示しました。
- apps/nextjs の認可エンドポイントのテストでも、同じことを確かめています。

## 合意

- 2026-12-06：実装の後に、会話で個別に「案 A」で合意した。Request Object の検証に失敗したエラーは、リダイレクトせず、OP のエラー画面か JSON で返す。

## 経緯

- リクエストオブジェクトの `response_mode` を使うようにした PR で、台帳より前から実装していた振る舞いを記録した。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 で、この記録を実装方針「OP は合わせたパラメータからレスポンスモードを決める」の下へ移し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
