---
title: "WAG のトークンレスポンスにリフレッシュトークンを含めない"
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §5
tests:
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Access token › should issue neither a refresh token nor an ID Token, even for offline_access and openid'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Access token › should issue a bearer access token for an Agent seen for the first time and store its record'
---

## したこと

WAG のトークンレスポンスには、`access_token`、`token_type`（`Bearer`）、`expires_in` と、発行したスコープがあれば `scope` だけを入れます。リフレッシュトークンは、求められたスコープに `offline_access` があっても発行しません。ID トークンも発行しません。

Agent は、アクセストークンの期限が切れたら、Workload Identity Provider から新しいアサーションを得て、もう一度トークンリクエストを送ります。

## 根拠

> The Authorization Server MUST NOT
> issue refresh tokens for this grant
>
> — WAG draft-02 §5

リフレッシュトークンを発行しないことは、仕様が決めています。

## 確かめ方

apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
