---
title: "WAG に対応する OP のメタデータ"
description: 機能を有効にした OP のメタデータに、WAG のプロファイルの値と jwt-bearer のグラントタイプを載せること。
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §8
focus: [metadata]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › wag-draft-02 constants › should expose the identifiers draft-02 defines'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/feature.test.ts › wagDraft02 › should answer the jwt-bearer grant at the token endpoint'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/feature.test.ts › wagDraft02 › should advertise the WAG grant profile in discovery'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/pipeline.test.ts › discoveryRoute › should answer the metadata of the provider and its enabled features on the configured issuer'
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should answer the same document as the discovery endpoint'
prs: [304, 309]
---

## このページを読む目的

機能を有効にした OP が、メタデータで WAG への対応をどう知らせるかを決めたページです。
メタデータを読む側は、ここで載せる値で、この OP が WAG を受け付けることを知ります。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- `authorization_grant_profiles_supported` に `urn:ietf:params:oauth:grant-profile:wag` を、`grant_types_supported` に jwt-bearer を入れ、どの Workload Identity Provider を信頼しているかは載せないことでよいか。
- メタデータを、`/.well-known/openid-configuration` と、機能 `oauth-authorization-server-metadata`（既定で有効）が返す RFC 8414 の `/.well-known/oauth-authorization-server` の両方に載せることでよいか。2 つのパスは同じ文書を返します。
- 載せる値については、仕様が決めていて選ぶ余地がない、という見立てでよいか。

## いま見ているところ

図の「WAG のプロファイルと jwt-bearer を載せる」です。
[方針 6](../) の「機能の定義に、受け付けるグラントとメタデータの値を書く」で示した、`feature.ts` の `token.grants` と `discovery` から出てきた検討です。
メタデータのエンドポイントは、有効な機能が書いたこの 2 つの値を、メタデータに足して返します。

## したこと

機能 `wag-draft-02` を有効にした OP は、メタデータ（`/.well-known/openid-configuration`）の `authorization_grant_profiles_supported` に `urn:ietf:params:oauth:grant-profile:wag` を、`grant_types_supported` に `urn:ietf:params:oauth:grant-type:jwt-bearer` を入れます。
機能 `oauth-authorization-server-metadata` も有効なら、RFC 8414 の `/.well-known/oauth-authorization-server` も同じ文書を返すので、同じ値が載ります。

どの Workload Identity Provider を信頼しているかは、メタデータに書きません。

## 根拠

実装しているのは、機能を有効にした OP のメタデータに載せる値です。
これを決めるには、仕様で、WAG に対応する認可サーバーがメタデータに何を載せるかを確かめる必要がありました。

**なぜこの条文を引くか**：認可サーバーのメタデータを定めるのは、draft-02 §8 です。

> An Authorization Server that publishes metadata [RFC8414] SHOULD
> include the value urn:ietf:params:oauth:grant-profile:wag
> (Section 11.2) in its authorization_grant_profiles_supported metadata
> parameter ([IDJAG], Section 7.2).  An Authorization Server that
> includes this value MUST also include urn:ietf:params:oauth:grant-type:jwt-bearer
> in grant_types_supported.
>
> — WAG draft-02 §8

**この条文から決まること**：メタデータを公開する認可サーバーは、`authorization_grant_profiles_supported` に `urn:ietf:params:oauth:grant-profile:wag` を入れることが SHOULD で、従う形は一つです。
入れたときは、`grant_types_supported` に jwt-bearer を入れることが MUST です。
どの Workload Identity Provider を信頼しているかを載せる項目は、定められていません。

引いた条文から、載せる値に選ぶ余地は残りません。
条文は RFC 8414 のメタデータを名指ししています。
この OP は、メタデータを OIDC Discovery の `/.well-known/openid-configuration` で公開し、機能 `oauth-authorization-server-metadata` を有効にすれば、RFC 8414 の `/.well-known/oauth-authorization-server` でも同じ文書を公開します（[RFC 8414 の認可サーバーのメタデータを公開する](../../../oauth-authorization-server-metadata/)の対応）。

## 確かめ方

apps/hono の機能のテストと、2 つのメタデータのエンドポイントのテスト（先頭の `tests` 欄）で確かめています。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「機能として、メタデータ、CLI、ドキュメントに載せる」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
- PR #309（RFC 8414 の認可サーバーのメタデータを公開する対応）で、判断してほしいこと、したこと、根拠の結びを直し、テストを足した。この OP が `/.well-known/oauth-authorization-server` を持つようになったからである。載せる値、引用、合意は変えていない。
