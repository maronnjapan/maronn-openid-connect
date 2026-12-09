---
title: "WAG に対応する OP のメタデータ"
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §8
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › wag-draft-02 constants › should expose the identifiers draft-02 defines'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/feature.test.ts › wagDraft02 › should answer the jwt-bearer grant at the token endpoint'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/feature.test.ts › wagDraft02 › should advertise the WAG grant profile in discovery'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryApp › should answer the metadata of the provider and its enabled features on the configured issuer'
---

## したこと

機能 `wag-draft-02` を有効にした OP は、メタデータ（`/.well-known/openid-configuration`）の `authorization_grant_profiles_supported` に `urn:ietf:params:oauth:grant-profile:wag` を、`grant_types_supported` に `urn:ietf:params:oauth:grant-type:jwt-bearer` を入れます。

どの Workload Identity Provider を信頼しているかは、メタデータに書きません。

## 根拠

> An Authorization Server that publishes metadata [RFC8414] SHOULD
> include the value urn:ietf:params:oauth:grant-profile:wag
> (Section 11.2) in its authorization_grant_profiles_supported metadata
> parameter ([IDJAG], Section 7.2).  An Authorization Server that
> includes this value MUST also include urn:ietf:params:oauth:grant-type:jwt-bearer
> in grant_types_supported.
>
> — WAG draft-02 §8

プロファイルの値を入れること（SHOULD）に従う形は一つで、入れたときに `grant_types_supported` に jwt-bearer を入れることは MUST です。

## 確かめ方

apps/hono の機能のテストと、メタデータのエンドポイントのテスト（先頭の `tests` 欄）で確かめています。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
