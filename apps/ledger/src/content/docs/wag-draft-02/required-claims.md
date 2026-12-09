---
title: "必須のクレームが欠けた、または期限の切れたアサーション"
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §5.1
  - WAG draft-02 §7
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should return the claims of a valid assertion, further claims included'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an assertion that lacks a required claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an expired assertion'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should accept an assertion that expired within the clock skew'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an iat in the future'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an nbf that has not come'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject a scope claim that is not a string'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should return the header, the claims and the signing input of a WAG'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should reject a value that is not a compact JWS'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should reject segments that are not base64url JSON objects'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Assertion › should reject an expired assertion'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Assertion › should reject an assertion without jti'
---

## したこと

アサーションに必須のクレームがないとき、または期限が切れているときは、`invalid_grant` で拒否します。確かめるのは次のことです。

- `iss` と `sub` が、空でない文字列である。
- `aud` がある（受け付ける値は [アサーションの aud がトークンエンドポイントの URL のとき](../assertion-audience/)）。
- `exp` と `iat` が数値で、`exp` を過ぎておらず、`iat` が未来でない。`nbf` があれば、その時刻になっている。時刻のずれは 60 秒まで許します。
- `jti` が、空でない文字列である。
- `scope` があれば、文字列である。

## 根拠

> sub  REQUIRED - The Agent Identifier (Section 4).
>
> — WAG draft-02 §5.1

> exp, iat, jti  REQUIRED - As defined in [RFC7519].
>
> — WAG draft-02 §5.1

> An untrusted
> Workload Identity Provider or an invalid assertion yields
> invalid_grant ([RFC7523], Section 3.1)
>
> — WAG draft-02 §7

必須のクレームと、正しくないアサーションのエラーコードは、仕様が決めています。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
