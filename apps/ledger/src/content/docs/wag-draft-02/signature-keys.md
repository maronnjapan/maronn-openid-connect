---
title: "アサーションの署名を検証する鍵"
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §6.1
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should accept a signature made with a key registered for the issuer'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should try every registered key when the header has no kid'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject a signature made with a key that is not registered for the issuer'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject a kid that names no registered key'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject claims changed after signing'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject alg none'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject key material and key locations carried in the assertion'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should return the JWK Set entered in the registration without fetching'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fetch the JWK Set from the jwksUri of the registration'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should reuse a fetched JWK Set for 300 seconds and fetch it again afterwards'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fail for a jwksUri that is not https'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fetch an http jwksUri only when insecure issuers are allowed'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fail for a registration without keys'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fail when the JWK Set cannot be fetched'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fail when the response is not a JWK Set'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Assertion › should reject an assertion signed with a key that is not registered for its issuer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Assertion › should reject an assertion that carries its own key'
---

## したこと

アサーションの署名は、一致した登録の `issuer` に設定した鍵でだけ検証します。鍵は、登録に直接書いた JWK Set（`jwks`）か、登録の JWK Set の URL（`jwksUri`）から OP が取得した JWK Set です。取得した JWK Set は、URL ごとに 300 秒キャッシュします。

アサーションの JOSE ヘッダーに、鍵そのものや鍵の場所（`jwk`、`jku`、`x5c`、`x5u`）があれば、`invalid_grant` で拒否します。ヘッダーの `kid` は、登録の鍵の中から候補を選ぶためにだけ使います。`alg` が `none` のアサーションと、登録のどの鍵でも検証できないアサーションも、`invalid_grant` で拒否します。

## 根拠

> MUST verify
> the signature only under a key configured or retrieved for the
> matched registration's issuer identifier - never under key material
> or key locations carried in the assertion ([RFC8725], Section 3.8 and
> [RFC8725], Section 3.10)
>
> — WAG draft-02 §6.1

検証に使ってよい鍵は、仕様が決めています。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
