---
title: "JARM の response_mode がリクエストオブジェクトにあるとき"
description: リクエストオブジェクトの中に JARM の response_mode（query.jwt、jwt）があるときに、OP が JARM で応答するか。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §6.3.3
tests:
  - 'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.test.ts › processAuthorizationRequest › response_mode in the Request Object › should answer in the JARM response JWT when only the request object asks for query.jwt'
  - 'apps/nextjs/src/app/authorize/route.test.ts › GET /authorize › response_mode in the Request Object › should answer in the JARM response JWT when only the request object asks for query.jwt'
agreed: { on: 2026-12-06, how: individual, where: chat, timing: before, chose: 案 A }
---

## したこと

JARM の機能（実験的）が有効なとき、検証できたリクエストオブジェクトの `response_mode` が `query.jwt` か `jwt` なら、認可レスポンスを JARM の JWT で返します。`form_post` や `fragment` と同じく、クエリにも `response_mode` があればリクエストオブジェクトの値を使います（[response_mode がリクエストオブジェクトにあるとき](../response-mode-in-request-object/)）。

リクエストオブジェクトの値で JARM の判定が変わるだけで、JARM の判定の規則は変わりません。トークンを返すレスポンスタイプ（インプリシットフローとハイブリッドフロー）では JARM で応答せず、実装していない JWT のモード（`fragment.jwt`、`form_post.jwt`）は `invalid_request` で拒否します。

これまでの OP は、JARM の判定にクエリの `response_mode` しか使わず、リクエストオブジェクトの `query.jwt` を無視していました。

## 根拠

> If the same parameter exists both in the
> Request Object and the OAuth Authorization Request parameters, the
> parameter in the Request Object is used.
>
> — OIDC Core 1.0 §6.3.3

§6.3.3 はパラメータを区別せずに、リクエストオブジェクトの値を使うと定めています。JARM（JWT Secured Authorization Response Mode for OAuth 2.0）はリクエストオブジェクトに触れていないので、JARM の値もこの規則に従うと読めます。ただ、この OP は JARM を実験的な機能として扱っているので、これまでの振る舞いを保つために規則の例外にする道もあり、そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：JARM も、リクエストオブジェクトの `response_mode` を使う。core が上書きするパラメータに `response_mode` を足すだけで、`form_post`、`fragment`、`query.jwt` がどれも §6.3.3 の同じ規則に従う。JARM の主な使い道の FAPI 1.0 Advanced では、OP は署名付きのリクエストオブジェクトの中のパラメータだけを使うので、そうしたクライアントにも JARM で応答できる。失うもの：リクエストオブジェクトに `query.jwt` を置いたリクエストへの応答が、通常のクエリから JWT に変わる。
- **案 B**：`.jwt` で終わる値だけは、リクエストオブジェクトから使わない。JARM の振る舞いは変わらない。失うもの：§6.3.3 に例外ができ、JARM の判定の前にリクエストオブジェクトの値を除く処理が要る。

## 実装

JARM のステップも、リクエストオブジェクトで上書きした後のパラメータを読みます。JARM のための例外は置いていません。

- `packages/core/src/authorization-request.ts` の `mergeRequestObjectParams()` が、クエリの `response_mode` をリクエストオブジェクトの値で上書きします（[response_mode がリクエストオブジェクトにあるとき](../response-mode-in-request-object/) と同じ関数です）。
- `apps/hono/src/oidc-provider/endpoints/authorize/pipeline.ts` の `processAuthorizationRequest()` が、上書きした後のパラメータ（`effectiveParams`）を、ブロック `[resolve-jarm-response-mode]` の `resolveJarmResponseContext()` に渡します。`form_post` とフラグメントのブロックより前にあります。
- `apps/hono/src/oidc-provider/features/jarm/steps/resolve-jarm-response-mode.ts` の `resolveJarmResponseContext()` が、受け取ったパラメータの `response_mode` が `query.jwt` か `jwt` のときに、JARM のレスポンスモードを返します。判定の規則（トークンを返すレスポンスタイプでは JARM で応答しない、実装していない JWT のモードは `invalid_request`）は変えていません。
- Next.js は、同じステップを `apps/nextjs/src/app/_oidc-provider/features/jarm/steps/resolve-jarm-response-mode.ts` に持ち、`apps/nextjs/src/app/authorize/route.ts` の同じブロックから呼びます。

## 確かめ方

- apps/hono の認可エンドポイントのテスト（先頭の `tests` 欄）で、リクエストオブジェクトの中だけに `response_mode=query.jwt` を置いた `prompt=none` のリクエストに、`login_required` を JARM の JWT で返すことを確かめています。
- apps/nextjs の認可エンドポイントのテストでも、同じことを確かめています。
- OIDF Conformance Suite の JARM の検査（FAPI のプラン）は、このリポジトリでは実行していません。

## 合意

- 2026-12-06：会話で個別に「案 A」で合意した。JARM の response_mode も Request Object から使うようにしてほしい。使わない理由は特にないのでは。互換性は無視してよい。

## 経緯

- リクエストオブジェクトの `response_mode` を使うようにした PR で、この記録を足した。core が上書きするパラメータに `response_mode` を足すと JARM の判定にも効くので、実装の前に合意を取った。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
