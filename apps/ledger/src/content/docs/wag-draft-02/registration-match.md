---
title: "アサーションに一致する Workload Identity Provider の登録がないとき"
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §6.1
  - WAG draft-02 §6.3
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should accept registrations with dedicated issuers'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should accept registrations that share an issuer and name the same claim with different values'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject registrations that share an issuer when one names no claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject registrations that share an issuer and name different claims'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject registrations that share an issuer and name the same value'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an id used more than once'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an id that holds a colon'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an issuer that is not https'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an issuer with a query or a fragment'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should accept an http issuer only when insecure issuers are allowed'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject a tenant without a claim name or a value'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should return the registration whose issuer equals the iss claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should compare the issuer as a string, without normalizing it'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should pick the registration by the tenant claim when registrations share an issuer'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should not match an assertion that lacks the named claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should not match an assertion that carries another value in the named claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should reject an assertion that matches no registration with invalid_grant for the administrator'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should reject an assertion without iss with invalid_grant for the platform'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should refuse to choose when an assertion matches more than one registration'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Registration › should reject every assertion with invalid_grant while no Workload Identity Provider is registered'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Registration › should match the registration by the tenant claim when registrations share an issuer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Registration › should fail as a server error when two registrations of one issuer could match the same assertion'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenApp › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered'
---

## したこと

アサーションごとに、設定の `wagDraft02Config.registrations` から、一致する Workload Identity Provider の登録を一つ探します。一致するのは、アサーションの `iss` が登録の `issuer` と文字列としてそのまま等しく、登録がクレームを名指ししている（`tenant`）ときは、アサーションがそのクレームを登録した値で持っているときです。

一致する登録がなければ、`invalid_grant` で拒否します。登録の一覧は既定で空なので、登録を足すまでは、どのアサーションも拒否します。

一つのアサーションが二つ以上の登録に一致しないように、登録の一覧を検査します。同じ `issuer` の登録が二つ以上あるときは、そのすべてが同じ名前のクレームを、互いに違う値で名指ししていなければなりません。`id` の重複、`https` でない `issuer`、クエリやフラグメントのある `issuer` も、設定の誤りとして扱います。検査に落ちる設定では、トークンエンドポイントは WAG のリクエストに 500 の `server_error` で応答します。

## 根拠

> On each assertion the Authorization Server finds the Workload
> Identity Provider registration the assertion matches: iss equals the
> registration's issuer identifier by Simple String Comparison
> ([RFC7523], Section 3) and, where the registration names a claim
> (Section 6.3), the assertion carries that claim with the registered
> value.  An Authorization Server MUST ensure that an assertion can
> match at most one of its registrations.
>
> — WAG draft-02 §6.1

> MUST reject an assertion that matches no registration
>
> — WAG draft-02 §6.1

> An assertion that lacks the named claim, or carries
> another value, does not match that registration.
>
> — WAG draft-02 §6.3

一致の条件、一致する登録がないときの拒否、二つ以上に一致させないことは、どれも仕様が決めています。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
