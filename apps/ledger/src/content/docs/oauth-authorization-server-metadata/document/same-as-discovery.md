---
title: "openid-configuration と同じ項目と応答で返す"
description: RFC 8414 のパスで返すメタデータに、OIDC Discovery の項目も含めた openid-configuration と同じ項目を載せ、同じキャッシュと CORS で応答するかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - RFC 8414 §2
  - RFC 8414 §3.2
focus: [ collect, build, features, respond ]
agreed: { on: 2026-12-13, how: individual, where: chat, timing: before, chose: 案 A }
tests:
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should answer the same document as the discovery endpoint'
  - 'apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.test.ts › authorizationServerMetadataRoute › should answer 200 with the metadata as JSON cacheable for 3600 seconds'
  - 'apps/hono/src/oidc-provider/app.test.ts › createProvider › CORS › should allow every origin on an endpoint a feature registered as public when corsOrigins is configured'
  - 'apps/nextjs/src/app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.test.ts › GET /.well-known/oauth-authorization-server › should answer the same document as the discovery endpoint'
  - 'apps/nextjs/src/app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.test.ts › GET /.well-known/oauth-authorization-server › should allow every origin'
prs: [309]
---

## このページを読む目的

RFC 8414 のパスで返すメタデータに、どの項目を載せ、どういうヘッダーで応答するかを決めるページです。
案を比べて、どれにするかを選んでもらうために書きました。

## 判断してほしいこと

- 次の 2 つの案のどちらにするかを選んでもらいました。推した案 A で合意し、そのとおり実装しました。
  - 案 A：`openid-configuration` と同じステップで組み立てた文書を、同じ応答（200、`Cache-Control: public, max-age=3600`、どのオリジンからも読める CORS）で返す。OIDC Discovery の項目（`userinfo_endpoint`、`id_token_signing_alg_values_supported` など）も載る。
  - 案 B：OAuth の項目だけに絞った文書を返す。OIDC Discovery だけが定める項目は載せない。

## いま見ているところ

図の真ん中の 3 つの箱（署名アルゴリズムを集める、組み立てる、機能の値を足す）と、「キャッシュ可能な JSON で応答する」を、RFC 8414 のエンドポイントでも使い回すかの判断です。
[親の実装方針](../)の「openid-configuration のステップを呼ぶ」は、`openid-configuration` のパイプラインと同じ 3 つの関数を呼ぶ形を示しています。
`issuer` の値は[issuer に、設定の issuer をそのまま載せる](../issuer-identical/)で、要素が 0 の配列は[要素が 0 の配列を載せない](../omit-empty-arrays/)で扱い、このケースは、それ以外の項目と応答のヘッダーを扱います。

## したこと

合意した案 A のとおり、`openid-configuration` と同じステップ（`collectAdvertisedSigningKeys()`、`buildDiscoveryMetadata()`、`respondDiscovery()`）で組み立てた文書を、同じ応答で返すようにしました。
応答は 200 の JSON で、`Cache-Control: public, max-age=3600` を付け、どのオリジンからも読める CORS にしました。
要素が 0 の配列の項目は、`buildDiscoveryMetadata()` がどちらの文書からも除くので（[要素が 0 の配列を載せない](../omit-empty-arrays/)）、2 つのパスの文書は同じです。

## 根拠

実装するのは、RFC 8414 のエンドポイントが返す文書の項目と、応答のヘッダーです。
これを決めるには、仕様で、RFC 8414 のメタデータに載せてよい項目と、応答の形を確かめる必要がありました。

**なぜこの条文を引くか**：RFC 8414 が定める項目のほかに、どの項目を載せてよいかを書いているのは、RFC 8414 §2 の最後の段落です。

> Additional authorization server metadata parameters MAY also be used.
> Some are defined by other specifications, such as OpenID Connect
> Discovery 1.0 [OpenID.Discovery].
>
> — RFC 8414 §2

**この条文から決まること**：OIDC Discovery 1.0 が定める項目を、RFC 8414 のメタデータに載せてよい（MAY）ことが決まります。
載せなければならないとも、載せてはならないとも決めていません。

**なぜこの条文を引くか**：応答のステータス、形、項目の範囲を定めるのは、RFC 8414 §3.2 です。

> A successful response MUST use the 200 OK HTTP
> status code and return a JSON object using the "application/json"
> content type that contains a set of claims as its members that are a
> subset of the metadata values defined in Section 2.  Other claims MAY
> also be returned.
>
> — RFC 8414 §3.2

**この条文から決まること**：200 で、`application/json` の JSON オブジェクトを返すことが決まります。
`openid-configuration` の `respondDiscovery()` も 200 の JSON で応答するので、使い回しても満たします。
§2 の項目のほかの項目も、返してよい（MAY）ことが重ねて書かれています。
キャッシュ（`Cache-Control`）と CORS は、どちらの条文も決めていません。

引いた条文を合わせて読むと、OIDC Discovery の項目を載せるか、OAuth の項目に絞るかに、選ぶ余地が残ります。
キャッシュと CORS も、仕様からは決まりません。

## 比べた案

- **案 A（推奨）：openid-configuration と同じステップと応答を使う**。得るもの：2 つのパスの文書が食い違いません。機能が載せる値（WAG のプロファイル、PAR のエンドポイントなど）も、どちらのパスにも載ります。OIDC Discovery の項目を載せることは §2 が許しています。キャッシュの期間と CORS も同じなので、クライアントがどちらのパスで見つけても扱いが変わりません。失うもの：OAuth だけのクライアントにも、`userinfo_endpoint` などの OIDC の項目が見えます（`openid-configuration` で、すでに公開している値です）。
- **案 B：OAuth の項目だけに絞る**。得るもの：RFC 8414 と、それを広げる OAuth の仕様が定める項目だけになり、OAuth だけのクライアントには余計な項目がありません。失うもの：項目ごとに、OAuth のものか OIDC だけのものかを振り分ける表を持ち、機能を足すたびに振り分ける必要があります。`scopes_supported` の `openid` のように、両方にまたがる値の扱いも決める必要があります。

## 確かめ方

apps/hono と Next.js のテスト（先頭の `tests` 欄）で、RFC 8414 のエンドポイントと `openid-configuration` の文書が同じであること、`Cache-Control`、どのオリジンにも読ませる CORS を確かめています。
OIDF Conformance Suite には、RFC 8414 のパスの検査がありません。

## 合意

- 2026-12-13：会話で個別に「案 A」で合意した。既定で生成するかと、返す中身の 2 つとも推奨の案でよいと言った。この記録では、openid-configuration と同じステップで組み立てた文書を同じ応答で返す案 A を選んだ。OAuth のメタデータに OpenID Connect の項目を載せてよいことは知らなかったが、実装をある程度共通化できるということだね、とも言った。

## 経緯

- PR #309 で、この記録を足した。
- 実装したとき、判断してほしいこと、したこと、確かめ方を実装に合わせて書き直した。案と合意は変えていない。
- レビューの指摘で、要素が 0 の配列を `openid-configuration` からも除くようにしたので、したことの「違いは、要素が 0 の配列の項目を除くことだけ」を、2 つの文書が同じだという説明に書き直した。案と合意は変えていない。
