---
title: "リクエストオブジェクトを検証できないとき"
description: 署名や形式を検証できないリクエストオブジェクトを受けたときに、OP がエラーをどこへ、どのレスポンスモードで返すか。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §6.3.2
  - OIDC Core 1.0 §3.1.2.6
  - RFC 6749 §4.1.2.1
tests:
  - 'packages/core/src/authorization-request.test.ts › resolveRequestObjectParams › error redirectability › should throw without a redirect uri when the request object cannot be parsed'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › Errors › should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for'
  - 'apps/nextjs/src/app/authorize/route.test.ts › GET /authorize › response_mode in the Request Object › should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for'
agreed: { on: 2026-12-06, how: individual, where: chat, timing: after, chose: 案 A }
---

## したこと

リクエストオブジェクトを検証できないときは、エラーをクライアントへリダイレクトせず、OP で返します。ブラウザには OP のエラー画面を、`Accept: application/json` の呼び出し元には JSON の OAuth のエラーレスポンスを返します。リダイレクトしないので、レスポンスモードは使いません。クエリやリクエストオブジェクトが `response_mode=form_post` を求めていても同じです。

検証できないのは、次のときです。

- 形式が JWT でない、`alg` が受け付けるものでないかクライアントが登録したものと違う、鍵が見つからない、署名が合わない（`invalid_request_object`）。
- `request_uri` が登録されていない、または取得できない（`invalid_request_uri`）。
- `request` と `request_uri` を両方送った（`invalid_request`）。

検証できないリクエストオブジェクトの `redirect_uri` と `response_mode` は信用できないので使いません。クエリの値も、リクエスト全体を確かめられないので、リダイレクトには使いません。

検証できた後に見つけたエラー（`response_type` か `client_id` がクエリと違うときなど）は、リクエストオブジェクトの `redirect_uri` へ、その `response_mode` で返します（[response_mode がリクエストオブジェクトにあるとき](../response-mode-in-request-object/)）。

## 根拠

> The Authorization Server MUST return an error if signature validation
> fails.
>
> — OIDC Core 1.0 §6.3.2

> invalid_request_object
> The "request" parameter contains an invalid Request Object.
>
> — OIDC Core 1.0 §3.1.2.6

> If the request fails due to a missing, invalid, or mismatching
> redirection URI, or if the client identifier is missing or invalid,
> the authorization server SHOULD inform the resource owner of the
> error and MUST NOT automatically redirect the user-agent to the
> invalid redirection URI.
>
> — RFC 6749 §4.1.2.1

§6.3.2 はエラーを返すことを MUST で定めていますが、どこへ返すかは書いていません。§3.1.2.6 は `invalid_request_object` を、クライアントへ返す認証エラーレスポンスのエラーコードとして定めているので、リダイレクトで返す読み方もできます。一方で、検証できないリクエストオブジェクトの `redirect_uri` は正しいと確かめられないので、RFC 6749 §4.1.2.1 に沿ってリダイレクトしない読み方もできます。ここに選ぶ余地があります。

## 比べた案

- **案 A（推奨・いまの実装）**：リダイレクトせず、OP のエラー画面か JSON で返す。検証できないリクエストの値で、ブラウザをどこかへ送ることがない。失うもの：クライアントはエラーをリダイレクトで受け取れず、エンドユーザーが OP の画面でエラーを見る。
- **案 B**：クエリに `redirect_uri` があり、クライアントの登録と一致すれば、クエリの `response_mode`（無ければ response type の既定のモード）で、`invalid_request_object` をリダイレクトで返す。§3.1.2.6 に沿い、クライアントがエラーを受け取れる。失うもの：検証できなかったリクエストの値（`redirect_uri`、`response_mode`、`state`）でリダイレクトする。`redirect_uri` や `response_mode` をリクエストオブジェクトにだけ置くクライアント（OIDF Conformance Suite もそうする）には、エラーを返せないか、求めたのと違うモードで返る。

## 確かめ方

- packages/core のテスト（先頭の `tests` 欄）で、解析できないリクエストオブジェクトに、リダイレクト先も `state` も持たない `invalid_request_object` を投げることを確かめています。
- apps/hono の認可エンドポイントのテストで、署名のないリクエストオブジェクトを受け付けない設定のとき、クエリとリクエストオブジェクトが `response_mode=form_post` を求めていても、リダイレクトもフォームも返さずに OP で `invalid_request_object` を返すことを確かめています。
- apps/nextjs の認可エンドポイントのテストでも、同じことを確かめています。

## 合意

- 2026-12-06：実装の後に、会話で個別に「案 A」で合意した。Request Object の検証に失敗したエラーは、リダイレクトせず、OP のエラー画面か JSON で返す。

## 経緯

- リクエストオブジェクトの `response_mode` を使うようにした PR で、台帳より前から実装していた振る舞いを記録した。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
