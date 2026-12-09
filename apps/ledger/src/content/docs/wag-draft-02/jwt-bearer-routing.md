---
title: "typ が oauth-wag+jwt でない jwt-bearer のアサーション"
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §6.1
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should accept a typ that differs in case or carries the application/ prefix'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should reject a typ other than oauth-wag+jwt with invalid_grant for the platform'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should reject a missing typ'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Routing › should leave a request of another grant to the next step'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Routing › should leave a jwt-bearer assertion of another typ to the feature that answers jwt-bearer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Routing › should leave a jwt-bearer request without an assertion to the feature that answers jwt-bearer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Routing › should reject a jwt-bearer assertion of another typ when no other feature answers jwt-bearer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Routing › should reject a jwt-bearer request without an assertion when no other feature answers jwt-bearer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Routing › should answer an assertion whose typ is application/OAUTH-WAG+JWT'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenApp › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should leave a jwt-bearer assertion of another typ to client authentication and the id-jag feature'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should leave a jwt-bearer assertion of another typ to client authentication and the id-jag feature'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
---

## したこと

`grant_type` が `urn:ietf:params:oauth:grant-type:jwt-bearer` のトークンリクエストのうち、アサーションの JOSE ヘッダーの `typ` が `oauth-wag+jwt` のものだけを、WAG として処理します。`typ` は RFC 7515 §4.1.9 の比べ方（大文字と小文字を区別せず、`application/` の接頭辞を省いた形と同じに扱う）で比べます。

`typ` がそれ以外のアサーションは、WAG としては処理しません。有効にした機能の中に jwt-bearer を受けるほかの機能（`id-jag`）があれば、何もせずに次のブロックへ渡します。なければ、`invalid_grant` で拒否します。`assertion` がないリクエストと、JWS として読めないアサーションも、同じ扱いです。

## 根拠

> The Authorization Server
> MUST reject an assertion whose typ header is not oauth-wag+jwt
> (Section 5.1), comparing as described in [RFC7515], Section 4.1.9,
>
> — WAG draft-02 §6.1

WAG のアサーションとして受け付けてはならないことは決まっています。一方、同じ `grant_type` を ID-JAG（`typ` は `oauth-id-jag+jwt`）も使い、一つの OP が両方を受けるときにどう分けるかは、仕様が書いていません。そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：`typ` が `oauth-wag+jwt` のアサーションだけを WAG として処理する。ほかの `typ` は、jwt-bearer を受けるほかの機能があればそこへ渡し、なければ `invalid_grant` で拒否する。`id-jag` と一緒に有効にでき、WAG だけの OP では §6.1 のとおりに拒否する。失うもの：検証の前に、署名を確かめていないヘッダーの `typ` を読んで振り分ける処理が要る。
- **案 B**：WAG を有効にした OP では、jwt-bearer をすべて WAG として処理する。振り分けの処理が要らない。失うもの：`id-jag` と一緒に有効にできない。

## 確かめ方

apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: typ で振り分ける」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
