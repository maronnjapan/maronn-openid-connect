---
title: "要素が 0 の配列を載せない"
description: RFC 8414 のパスと openid-configuration で返すメタデータから、機能が加えた配列も含めて、要素が 0 の配列の項目を除くことを決めるケース。
status: implemented
assessment: spec-defined
specs:
  - RFC 8414 §3.2
  - OIDC Discovery 1.0 §4.2
focus: [ omit ]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.test.ts › buildDiscoveryMetadata › Supported values › should omit an array of zero elements that a feature contributes'
  - 'apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.test.ts › buildDiscoveryMetadata › Supported values › should omit userinfo_signing_alg_values_supported when no UserInfo key is registered'
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should leave out a member of zero elements, as the discovery document does'
prs: [309]
---

## このページを読む目的

RFC 8414 のパスと `openid-configuration` で返すメタデータに、要素が 0 の配列を載せるかを、条文から辿るためのページです。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- RFC 8414 のエンドポイントと `openid-configuration` の両方で、機能が加えた配列も含めて、要素が 0 の配列の項目を除くことでよいか。`openid-configuration` の応答も、この対応で変わります。

## いま見ているところ

図の「要素が 0 の配列の項目を除く」の箱です。
[親の実装方針](../)の「要素が 0 の配列を除く」で、ディスカバリーの `buildDiscoveryMetadata()` が、機能の値を足した後に、値が空の配列の項目を除くようにしました。
RFC 8414 のエンドポイントも `openid-configuration` も、この関数で文書を組み立てます。
ほかの項目を `openid-configuration` と同じにするかは、[openid-configuration と同じ項目と応答で返す](../same-as-discovery/)のケースで扱います。

## したこと

`buildDiscoveryMetadata()` が、組み立てたメタデータから、要素が 0 の配列の項目を除いて返すようにしました。
core の `buildProviderMetadata()` は、自分で組み立てる項目では、もともと要素が 0 の配列を載せていません。
いまのメタデータで要素が 0 になりうるのは、機能が設定から作る配列です（`request-object` の機能の `request_object_signing_alg_values_supported` など）。
これまでの `openid-configuration` は、`requestObjectSigningAlgValuesSupported: []` と `allowUnsignedRequestObject: false` の設定で、`request_object_signing_alg_values_supported: []` を返していました。
この対応から、その項目を載せません。

## 根拠

実装しているのは、メタデータの文書の、配列の項目の扱いです。
これを決めるには、2 つのパスの文書それぞれについて、仕様が要素のない配列をどう扱うかを確かめる必要がありました。

**なぜこの条文を引くか**：RFC 8414 のエンドポイントの応答の中の配列の扱いを定めるのは、RFC 8414 §3.2 です。

> Claims that return multiple values are represented as JSON arrays.
> Claims with zero elements MUST be omitted from the response.
>
> — RFC 8414 §3.2

**この条文から決まること**：RFC 8414 のエンドポイントは、複数の値を持つ項目を JSON の配列で表し、要素が 0 の項目を応答から除かなければなりません。

**なぜこの条文を引くか**：`openid-configuration` の応答の中の配列の扱いを定めるのは、OIDC Discovery 1.0 §4.2 です。

> Claims that return multiple values are represented as JSON arrays.
> Claims with zero elements MUST be omitted from the response.
>
> — OIDC Discovery 1.0 §4.2

**この条文から決まること**：`openid-configuration` も、要素が 0 の項目を応答から除かなければなりません。
RFC 8414 §3.2 と一字一句同じ定めです。
これまでの `openid-configuration` が、機能の加えた空の配列を返していたのは、この定めに反していました。

引いた条文を合わせて読むと、どちらのパスの文書でも、要素が 0 の配列の項目を除くことが一つに決まり、選ぶ余地は残りません。

## 確かめ方

`buildDiscoveryMetadata()` のテストで、`request_object_signing_alg_values_supported` が空になる設定のときに、その項目を除き、同じ機能の `request_parameter_supported` は残すことを確かめました。
RFC 8414 のエンドポイントのテストで、同じ設定の OP が、その項目を除いた文書を、`openid-configuration` と同じ形で返すことを確かめました（先頭の `tests` 欄）。
OIDF Conformance Suite には、要素が 0 の配列を返す設定の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #309 で、この記録を足した。
- 実装したとき、したことと確かめ方を実装に合わせて書き直した。
- レビューで、`openid-configuration` の文書にも同じ定め（OIDC Discovery 1.0 §4.2）があり、「この条文は及ばない」として `openid-configuration` を変えなかった理由が誤りだと指摘された。除く処理を RFC 8414 のエンドポイントのステップから `buildDiscoveryMetadata()` に移して、`openid-configuration` からも除くようにし、題の説明、判断してほしいこと、したこと、根拠、確かめ方を書き直した。
