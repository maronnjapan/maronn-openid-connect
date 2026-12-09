---
title: "アサーションに nickname があるとき"
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §5.1
  - WAG draft-02 §10
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should accept any nickname without reading it'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › omitWagDraft02Nickname › should hand the policy every claim but the nickname'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Permissions › should hand the policy the claims of the assertion without the nickname'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Permissions › should issue the same token whatever the nickname is'
---

## したこと

アサーションの `nickname` は、認可の判断にも、Agent の識別にも使いません。登録の方針（`permissions`）には、アサーションのクレームから `nickname` を取り除いたものを渡します。発行するアクセストークンと、そのレコードにも入れません。

`nickname` があってもなくても、どんな値でも、アサーションの検証と発行するトークンは変わりません。

## 根拠

> nickname  OPTIONAL - A human-readable nickname for the Agent, for
> display only and never an input to authorization (Section 10).
>
> — WAG draft-02 §5.1

> It MUST NOT be used
> in an authorization decision or as an identifier, by the
> Authorization Server or by any party it passes the nickname to;
>
> — WAG draft-02 §10

`nickname` を認可の判断と識別に使ってはならないことは、仕様が決めています。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
