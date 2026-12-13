---
title: "openid-configuration と同じ文書を返す"
description: RFC 8414 のパスで受けたリクエストに、openid-configuration と同じステップで組み立てたメタデータを、要素が 0 の配列を除いて返す実装。
status: proposed
focus: [collect, build, features, omit, respond]
---

## このページを読む目的

[方針 1](../endpoint/) で受けたリクエストに、どのメタデータを、どう組み立てて返すかを、コードで確かめるためのページです。

## 判断してほしいこと

- 返す文書を `openid-configuration` と同じにするかは、[openid-configuration と同じ項目と応答で返す](./same-as-discovery/)のケースで判断を求めます（実装の前に相談します）。
- 要素が 0 の配列を除くのを、RFC 8414 のエンドポイントだけにし、`openid-configuration` の応答は変えないことでよいか。

## いま見ているところ

図の真ん中の 3 つの箱（署名アルゴリズムを集める、組み立てる、機能の値を足す）と、「要素が 0 の配列を除く」「キャッシュ可能な JSON で応答する」です。
方針 1 で、リクエストのパスが issuer から決まるパスと一致したことは確かめてあります。
この方針で、返す文書を組み立てて応答します。

## 実装

まだ実装していません。
選ぶ余地がある[openid-configuration と同じ項目と応答で返す](./same-as-discovery/)のケースで形が変わるので、その答えを待ってから実装します。
下は、推す案（同じステップを使い回す）で実装するときの形です。

### openid-configuration のステップを呼ぶ

`openid-configuration` のパイプラインは、3 つのステップを順に呼びます。

```ts title="apps/hono/src/oidc-provider/endpoints/discovery/pipeline.ts（いまのコード）"
function discovery(deps: ProviderDependencies): EndpointResponse {
  // [collect-signing-algorithms] 公開する署名アルゴリズムを集める — OIDC Core 1.0 §15.1 / §5.3.2
  const { idTokenSigningKeys, userinfoSigningAlgValues } = collectAdvertisedSigningKeys(deps);

  // [build-metadata] OP のメタデータを組み立てる — OIDC Discovery 1.0 §3 / RFC 8414
  const metadata = buildDiscoveryMetadata(deps, { idTokenSigningKeys, userinfoSigningAlgValues });

  // [respond] キャッシュ可能な JSON で応答する — RFC 8414 §3.2
  return respondDiscovery(metadata);
}
```

RFC 8414 のエンドポイントのパイプラインも、この 3 つの関数を同じ順に呼び、`respondDiscovery()` の前に、要素が 0 の配列を除くステップを挟みます。
`buildDiscoveryMetadata()` は、有効な機能の値（`discoveryOf()`）を足すので、機能が載せる値（WAG のプロファイルなど）も、同じように載ります。
`respondDiscovery()` は、200 と `Cache-Control: public, max-age=3600` で応答するので、キャッシュの扱いも同じになります。

採らなかった形は、RFC 8414 の文書を別に組み立てる形です。
2 つの文書の項目を別々に保つことになり、機能を足すたびに両方へ書く必要があります。

### 要素が 0 の配列を除く

```ts title="apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/omit-empty-arrays.ts（予定）"
/**
 * メタデータから、要素が 0 の配列の項目を除いた新しいオブジェクトを返す。
 *
 * @spec RFC 8414 §3.2
 */
export function omitEmptyArrays(metadata: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(metadata).filter(([, value]) => !(Array.isArray(value) && value.length === 0)),
  );
}
```

いまのメタデータで要素が 0 になりうるのは、設定から作る配列です（`request-object` の機能の `request_object_signing_alg_values_supported` など）。
`openid-configuration` の応答は、この対応では変えません。
OIDC Discovery 1.0 の文書として、これまでと同じ値を返し続けるためです。

## 検討事項

読む順に、次の 3 つです。

- [openid-configuration と同じ項目と応答で返す](./same-as-discovery/)：「openid-configuration のステップを呼ぶ」で、使い回すかを決めるところから出てきた検討です。仕様は OIDC Discovery の項目を載せることを許すだけなので、選ぶ余地があるケースとして、実装の前に相談します。推す案は、同じステップで組み立て、同じ応答で返すことです。
- [issuer に、設定の issuer をそのまま載せる](./issuer-identical/)：前のケースで使い回す `buildDiscoveryMetadata()` が載せる `issuer` が、RFC 8414 の求める値かの検討です。仕様どおりのケースとして実装します。
- [要素が 0 の配列を載せない](./omit-empty-arrays/)：「要素が 0 の配列を除く」の `omitEmptyArrays()` から出てきた検討です。仕様どおりのケースとして実装します。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、この記録を足した。
