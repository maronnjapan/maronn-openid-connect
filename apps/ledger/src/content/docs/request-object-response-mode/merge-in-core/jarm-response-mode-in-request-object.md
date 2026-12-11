---
title: "JARM の response_mode がリクエストオブジェクトにあるとき"
description: リクエストオブジェクトの中に JARM の response_mode（query.jwt、jwt）があるときに、OP が JARM で応答するか。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §6.3.3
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
JARM の仕様はリクエストオブジェクトに触れていないので、確かめる先は OIDC Core 1.0 の同じ条文です。

**なぜこの条文を引くか**：JARM を例外にできる根拠が仕様にあるかを見るために、両方にあるパラメータの扱いを定める一文を引きます。
この一文がパラメータを区別していれば、JARM の値を別に扱う余地があります。

> If the same parameter exists both in the
> Request Object and the OAuth Authorization Request parameters, the
> parameter in the Request Object is used.
>
> — OIDC Core 1.0 §6.3.3

**この条文から決まること**：条文はパラメータを区別せずに、リクエストオブジェクトの値を使うと定めています。
したがって、JARM の値もこの規則に従うと読めます。
ただ、この OP は JARM を実験的な機能として扱っているので、これまでの振る舞いを保つために規則の例外にする道もありました。
仕様が禁じていない例外を作るかどうかに、選ぶ余地がありました。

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
