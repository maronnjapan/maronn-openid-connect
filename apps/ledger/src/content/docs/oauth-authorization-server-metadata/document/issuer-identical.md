---
title: "issuer に、設定の issuer をそのまま載せる"
description: RFC 8414 のパスで返すメタデータの issuer に、OP の設定の issuer を、末尾の / も含めて変えずに載せることを決めるケース。
status: implemented
assessment: spec-defined
specs:
  - RFC 8414 §2
  - RFC 8414 §3.3
focus: [ build ]
tests:
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should carry the configured issuer as it is'
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should keep a terminating slash of the configured issuer'
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should answer the same document as the discovery endpoint'
prs: [309]
---

## このページを読む目的

RFC 8414 のパスで返すメタデータの `issuer` に、どの値を載せるかを、条文から辿るためのページです。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- `issuer` には、OP の設定の `issuer` を、そのまま（末尾の `/` があれば、それも含めて）載せることでよいか。メタデータのパスを作るときは末尾の `/` を除きますが（[パスのケース](../../endpoint/well-known-path/)）、`issuer` の値からは除きません。

## いま見ているところ

図の「OP のメタデータを組み立てる」の箱が載せる `issuer` の値の判断です。
[親の実装方針](../)は、`openid-configuration` と同じ `buildDiscoveryMetadata()` で組み立てる形を示しています。
この関数は、設定の `issuer` を、そのまま `issuer` に載せます（`buildProviderMetadata({ issuer, ... })`）。
ほかの項目を `openid-configuration` と同じにするかは、[openid-configuration と同じ項目と応答で返す](../same-as-discovery/)のケースで扱います。

## したこと

`issuer` には、OP の設定の `issuer` を変えずに載せました。
`buildDiscoveryMetadata()` がすでにそうしているので、RFC 8414 のエンドポイントのために変えたコードはありません。
`buildDiscoveryMetadata()` が要素が 0 の配列の項目を除くときも、文字列の `issuer` は変えません。

## 根拠

実装しているのは、RFC 8414 のエンドポイントが返す `issuer` の値です。
これを決めるには、仕様で、`issuer` に何を載せ、クライアントがそれをどう確かめるかを確かめる必要がありました。

**なぜこの条文を引くか**：`issuer` の項目を定めるのは、RFC 8414 §2 です。

> issuer
>    REQUIRED.  The authorization server's issuer identifier, which is
>    a URL that uses the "https" scheme and has no query or fragment
>    components.  Authorization server metadata is published at a
>    location that is ".well-known" according to RFC 5785 [RFC5785]
>    derived from this issuer identifier, as described in Section 3.
>    The issuer identifier is used to prevent authorization server mix-
>    up attacks, as described in "OAuth 2.0 Mix-Up Mitigation"
>    [MIX-UP].
>
> — RFC 8414 §2

**この条文から決まること**：`issuer` は必ず載せ、値は認可サーバーの issuer 識別子です。
https を使い、クエリとフラグメントを持たないことは、OP の設定の検査（`buildProviderMetadata()` の `validateIssuer()`）が、ループバックのホスト以外で確かめています。

**なぜこの条文を引くか**：クライアントが `issuer` をどう確かめるかを定めるのは、RFC 8414 §3.3 です。

> The "issuer" value returned MUST be identical to the authorization
> server's issuer identifier value into which the well-known URI string
> was inserted to create the URL used to retrieve the metadata.  If
> these values are not identical, the data contained in the response
> MUST NOT be used.
>
> — RFC 8414 §3.3

**この条文から決まること**：返す `issuer` は、クライアントがメタデータのパスを作るのに使った issuer 識別子と、同じでなければなりません。
クライアントが知っている issuer は、OP の設定の `issuer` と同じ値（ID トークンの `iss` など）なので、その値を変えずに載せます。

引いた条文を合わせて読むと、載せる値は設定の `issuer` に一つに決まり、選ぶ余地は残りません。

## 確かめ方

apps/hono のエンドポイントのテスト（先頭の `tests` 欄）で、返す `issuer` が設定の `issuer` と同じであることを、末尾に `/` がある `issuer` の OP でも確かめています。
OIDF Conformance Suite には、RFC 8414 のパスの検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #309 で、この記録を足した。
- 実装したとき、したことと確かめ方を実装に合わせて書き直した。
- レビューで、末尾に `/` がある `issuer` を確かめるテストがないと指摘されたので、そのテストを足し、確かめ方に書いた。
