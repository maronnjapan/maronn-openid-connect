---
title: "JARM の response_mode がリクエストオブジェクトにあるとき"
description: リクエストオブジェクトの中に JARM の response_mode（query.jwt、jwt）があるときに、OP が JARM で応答するか。
status: implemented
assessment: needs-choice
specs:
  - JARM §2
  - OIDC Core 1.0 §6.3.3
  - FAPI 1.0 Advanced §5.2.2
focus: [merge, mode]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should answer in the JARM response JWT when only the request object asks for query.jwt'
  - 'apps/nextjs/src/app/authorize/route.test.ts › GET /authorize › response_mode in the Request Object › should answer in the JARM response JWT when only the request object asks for query.jwt'
agreed: { on: 2026-12-06, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

前のケース [response_mode がリクエストオブジェクトにあるとき](../response-mode-in-request-object/) の規則を、JARM の値にも当てるかを決めたページです。
[方針 1](../) の実装は、何もしなければ JARM にも効きます。
JARM を例外にする道と比べて、例外にしないことを選んだ経緯を残しました。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- JARM も、リクエストオブジェクトの `response_mode` を使う。
- リクエストオブジェクトに `query.jwt` を置いたリクエストへの応答が、通常のクエリから JWT に変わる。

## いま見ているところ

「クエリとリクエストオブジェクトを合わせる」で `response_mode` が上書きされ、その値を「レスポンスモードを決める」が読みます。
レスポンスモードを決めるときに最初に見る機能が JARM です（[方針 2](../../response-mode-steps/) のコード）。
そのため、合わせる処理を変えると、JARM の判定が最初に影響を受けます。

## したこと

**JARM**（JWT Secured Authorization Response Mode for OAuth 2.0）は、認可レスポンスのパラメータを 1 つの署名付きの JWT に入れて返すレスポンスモードです。
この OP は、JARM を実験的な機能として持っています。

JARM の機能が有効なとき、検証できたリクエストオブジェクトの `response_mode` が `query.jwt` か `jwt` なら、認可レスポンスを JARM の JWT で返します。
`form_post` や `fragment` と同じく、クエリにも `response_mode` があればリクエストオブジェクトの値を使います。

変わるのは、JARM の判定が読む値だけです。
JARM の判定の規則は変わりません。
トークンを返すレスポンスタイプ（インプリシットフローとハイブリッドフロー）では JARM で応答せず、実装していない JWT のモード（`fragment.jwt`、`form_post.jwt`）は `invalid_request` で拒否します。

これまでの OP は、JARM の判定にクエリの `response_mode` しか使わず、リクエストオブジェクトの `query.jwt` を無視していました。

## 根拠

実装したのは、リクエストオブジェクトの `response_mode` が JARM の値のときに、JARM で応答するかどうかです。
前のケースで引いた §6.3.3 の規則が、JARM の値にも当たるのかを確かめる必要がありました。
そこで、JARM の値がどのパラメータの値なのかを JARM の仕様で確かめ、そのパラメータの扱いを OIDC Core 1.0 の条文で確かめました。
JARM の仕様は、リクエストオブジェクトに触れていません。

**なぜこの条文を引くか**：JARM の値が、`form_post` や `fragment` と同じ `response_mode` パラメータの値なら、そのパラメータの規則がそのまま当たります。
JARM が自分の値をどう定めているかは、JWT で応答するモードを導入する §2 にあります。

> This document defines a new JWT-based [RFC7519] mode to encode OAuth
> [RFC6749] authorization response parameters. All response parameters
> defined for a given response type are conveyed in a JWT along with
> additional claims used to further protect the transmission. Since
> there are different techniques to encode the JWT itself in the
> response to the client, namely query URI parameter, fragment
> component and form post, this document defines a set of response mode
> values in accordance with [OIDM] corresponding to these techniques.
>
> — JARM §2

**この条文から決まること**：JARM の `query.jwt` や `jwt` は、[OIDM]（OAuth 2.0 Multiple Response Type Encoding Practices）に沿って定めたレスポンスモードの値です。
つまり、`form_post` や `fragment` と同じ `response_mode` パラメータの値で、JARM のための別のパラメータではありません。

**なぜこの条文を引くか**：JARM を例外にできる根拠が仕様にあるかを見るために、両方にあるパラメータの扱いを定める段落を引きます。
この段落がパラメータを区別していれば、JARM の値を別に扱う余地があります。

> The Authorization Server MUST assemble the set of Authorization
> Request parameters to be used from the Request Object value and the
> OAuth 2.0 Authorization Request parameters (minus the "request" or
> "request_uri" parameters). If the same parameter exists both in the
> Request Object and the OAuth Authorization Request parameters, the
> parameter in the Request Object is used.
>
> — OIDC Core 1.0 §6.3.3

**この条文から決まること**：条文はパラメータを区別せずに、リクエストオブジェクトの値を使うと定めています。
したがって、JARM の値もこの規則に従うと読めます。
ただ、この OP は JARM を実験的な機能として扱っているので、これまでの振る舞いを保つために規則の例外にする道もありました。
仕様が禁じていない例外を作るかどうかに、選ぶ余地がありました。

**なぜこの条文を引くか**：比べた案 A は、JARM の主な使い道を FAPI 1.0 Advanced とし、そこで OP がリクエストオブジェクトの中のパラメータだけを使うことを、推す理由にしています。
FAPI 1.0 Advanced が認可サーバーに求めることは、§5.2.2 に番号を付けて並んでいます。
まず、JARM を使う項目です。

> 2. shall require
>     1. the response_type value code id_token, or
>     2. the response_type value code in conjunction with the
>        response_mode value jwt;
>
> — FAPI 1.0 Advanced §5.2.2

**この条文から決まること**：FAPI 1.0 Advanced の認可サーバーは、`code id_token` か、`code` と `response_mode=jwt` の組を求めます。
`jwt` は JARM のレスポンスモードなので、FAPI 1.0 Advanced のクライアントの一部は JARM で応答を受けます。

**なぜこの条文を引くか**：同じ §5.2.2 には、認可サーバーがどこからパラメータを読むかを決める項目もあります。

> 10. shall only use the parameters included in the signed request
>     object passed via the request or request_uri parameter;
>
> — FAPI 1.0 Advanced §5.2.2

**この条文から決まること**：FAPI 1.0 Advanced の認可サーバーは、署名付きのリクエストオブジェクトの中のパラメータだけを使います。
そのため、JARM を求めるクライアントは、`response_mode=jwt` をリクエストオブジェクトに置きます。
案 B のように JARM の値をリクエストオブジェクトから使わないと、こうしたクライアントに JARM で応答できません。

## 比べた案

- **案 A（推奨）**：JARM も、リクエストオブジェクトの `response_mode` を使う。core が上書きするパラメータに `response_mode` を足すだけで、`form_post`、`fragment`、`query.jwt` がどれも §6.3.3 の同じ規則に従う。JARM の主な使い道の FAPI 1.0 Advanced では、OP は署名付きのリクエストオブジェクトの中のパラメータだけを使うので、そうしたクライアントにも JARM で応答できる。失うもの：リクエストオブジェクトに `query.jwt` を置いたリクエストへの応答が、通常のクエリから JWT に変わる。
- **案 B**：`.jwt` で終わる値だけは、リクエストオブジェクトから使わない。JARM の振る舞いは変わらない。失うもの：§6.3.3 に例外ができ、JARM の判定の前にリクエストオブジェクトの値を除く処理が要る。

## 確かめ方

- apps/hono の認可エンドポイントのテスト（先頭の `tests` 欄）で、リクエストオブジェクトの中だけに `response_mode=query.jwt` を置いた `prompt=none` のリクエストに、`login_required` を JARM の JWT で返すことを確かめています。
- apps/nextjs の認可エンドポイントのテストでも、同じことを確かめています。
- OIDF Conformance Suite の JARM の検査（FAPI のプラン）は、このリポジトリでは実行していません。確かめていない範囲の全体は、[方針 3](../../checks-and-release/) にまとめました。

## 合意

- 2026-12-06：会話で個別に「案 A」で合意した。JARM の response_mode も Request Object から使うようにしてほしい。使わない理由は特にないのでは。互換性は無視してよい。

## 経緯

- リクエストオブジェクトの `response_mode` を使うようにした PR で、この記録を足した。core が上書きするパラメータに `response_mode` を足すと JARM の判定にも効くので、実装の前に合意を取った。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 で、この記録を実装方針「core で response_mode を上書きする」の下へ移し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
- 根拠に原文を示すようにした PR #307 で、§6.3.3 の引用を一文から段落に延ばし、JARM の値が `response_mode` の値であることを示す JARM §2 と、案 A が推す理由にした FAPI 1.0 Advanced §5.2.2 の項目を足した。振る舞い、比べた案、合意は変えていない。
