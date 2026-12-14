---
title: "openid-configuration と同じ文書を返す"
description: RFC 8414 のパスで受けたリクエストに、openid-configuration と同じステップで組み立てた同じメタデータを返し、どちらの文書からも要素が 0 の配列の項目を除いた実装。
status: implemented
focus: [ collect, build, features, omit, respond ]
prs: [309]
---

## このページを読む目的

[方針 1](../endpoint/) で受けたリクエストに、どのメタデータを、どう組み立てて返すかを、コードで確かめるためのページです。

## 判断してほしいこと

- 返す文書を `openid-configuration` と同じにするかは、[openid-configuration と同じ項目と応答で返す](./same-as-discovery/)のケースで、実装の前に推す案で合意しました。
- ステップの関数をディスカバリーのものから使い回し、この機能の `steps/` には、それをこのエンドポイントの箱として説明するファイルだけを置いたことでよいか。
- 要素が 0 の配列の項目を除く処理を、ディスカバリーの `buildDiscoveryMetadata()` に置き、`openid-configuration` の応答からも除くようにしたことでよいか。

## いま見ているところ

図の真ん中の箱（署名アルゴリズムを集める、組み立てる、機能の値を足す、要素が 0 の配列の項目を除く）と、「キャッシュ可能な JSON で応答する」です。
方針 1 で、`/.well-known/oauth-authorization-server` へのリクエストを、この方針の処理に渡しました。
この方針で、返す文書を組み立てて応答します。

## 実装

### openid-configuration のステップを呼ぶ

RFC 8414 のエンドポイントの処理本体は、`openid-configuration` と同じ 3 つの関数を同じ順に呼びます。

```ts title="apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts"
export const authorizationServerMetadataApp = new Hono<{ Variables: Record<string, any> }>();

authorizationServerMetadataApp.get('/', (c) => sendResponse(c, authorizationServerMetadata(dependenciesOf(c))));

/** 認可サーバーのメタデータのステップを順に呼び、メタデータを返すレスポンスの記述を返す。 */
function authorizationServerMetadata(deps: ProviderDependencies): EndpointResponse {
  // [collect-signing-algorithms] 公開する署名アルゴリズムを集める — OIDC Core 1.0 §15.1 / §5.3.2
  const { idTokenSigningKeys, userinfoSigningAlgValues } = collectAdvertisedSigningKeys(deps);

  // [build-metadata] OP のメタデータを組み立てる — OIDC Discovery 1.0 §3 / RFC 8414
  const metadata = buildDiscoveryMetadata(deps, { idTokenSigningKeys, userinfoSigningAlgValues });

  // [respond] キャッシュ可能な JSON で応答する — RFC 8414 §3.2
  return respondDiscovery(metadata);
}
```

`buildDiscoveryMetadata()` は、有効な機能の値（`discoveryOf()`）を足し、要素が 0 の配列の項目を除くので、機能が載せる値（WAG のプロファイルなど）も、同じように載ります。
`respondDiscovery()` は、200 と `Cache-Control: public, max-age=3600` で応答するので、キャッシュの扱いも同じになります。
Next.js の Route Handler（`app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts`）にも、同じブロックを同じ順に置きました。

採らなかった形は、RFC 8414 の文書を別に組み立てる形です。
2 つの文書の項目を別々に保つことになり、機能を足すたびに両方へ書く必要があります。

### ディスカバリーのステップを、このエンドポイントの箱として説明する

地図とパイプラインの検査は、機能のパイプラインが、自分の `steps/` のファイルから関数を読むことを求めます。
そこで、`steps/` に、ディスカバリーの関数を export し直し、このエンドポイントの箱としての `meta` を持つファイルを置きました。
ログインの関数を Google のログインのエンドポイントから呼ぶ `google-login` の機能と同じ形です。

```ts title="apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/build-metadata.ts"
import { step } from '../../../../../endpoints/step.js';

export { buildDiscoveryMetadata } from '../../../../../endpoints/discovery/steps/build-metadata.js';

export const meta = step({
  id: 'build-metadata',
  endpoint: 'authorization-server-metadata',
  feature: 'oauth-authorization-server-metadata',
  kind: 'transform',
  label: 'OP のメタデータを組み立てる',
  spec: 'OIDC Discovery 1.0 §3 / RFC 8414',
  function: 'buildDiscoveryMetadata',
  consumes: ['idTokenSigningKeys', 'userinfoSigningAlgValues'],
  produces: ['metadata'],
  removable: false,
});
```

`collect-signing-algorithms.ts` と `respond.ts` も同じ形です。
関数の本体は 1 か所にしかないので、ディスカバリーの関数を直せば、2 つのエンドポイントの両方に効きます。

### 要素が 0 の配列を除く

ディスカバリーの `buildDiscoveryMetadata()` が、機能の値を足した後に、要素が 0 の配列の項目を除くようにしました。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.ts"
-  // そのうえで、有効な機能の項目を加えて返す。
-  return discoveryOf(
+  // そのうえで、有効な機能の項目を加える。
+  const merged = discoveryOf(
     features,
     { ...metadata, code_challenge_methods_supported: ['S256'] },
     issuer,
     config,
   );
+
+  // 要素が 0 の配列の項目は除く（OIDC Discovery 1.0 §4.2、RFC 8414 §3.2 の MUST）。
+  // `buildProviderMetadata()` は自分で組み立てる項目でそうしているが、機能が設定から作る配列（`request-object` の機能の `request_object_signing_alg_values_supported` など）は、設定によって要素が 0 になる。
+  return Object.fromEntries(
+    Object.entries(merged).filter(([, value]) => !(Array.isArray(value) && value.length === 0)),
+  );
 }
```

core の `buildProviderMetadata()` は、自分で組み立てる項目（`scopes_supported` など）では、要素が 0 の配列を載せていませんでした。
機能が `discoveryOf()` で足す配列は、その後に足されるので、`requestObjectSigningAlgValuesSupported: []` と `allowUnsignedRequestObject: false` の設定では、`request_object_signing_alg_values_supported: []` が `openid-configuration` にも載っていました。
Next.js の `buildDiscoveryMetadata()` も同じに直しました。

除く処理を `buildDiscoveryMetadata()` に置いたので、RFC 8414 のエンドポイントは、`openid-configuration` と同じ文書を返します。
採らなかった形は、RFC 8414 のエンドポイントにだけ、要素が 0 の配列を除くステップを足す形です。
実装の初めはこの形でしたが、`openid-configuration` の文書にも同じ定めがあるので、2 つの文書が食い違う理由がありません。
もう一つ採らなかった形は、機能の値をつなぐ `discoveryOf()` で除く形です。
`dynamic-client-registration` の機能は、`discoveryOf()` の返す `request_object_signing_alg_values_supported` を読んで登録を検査するので、そこで項目が消えると、その検査の振る舞いも変わります。

## 検討事項

読む順に、次の 3 つです。

- [openid-configuration と同じ項目と応答で返す](./same-as-discovery/)：「openid-configuration のステップを呼ぶ」で、使い回すかを決めるところから出てきた検討です。仕様は OIDC Discovery の項目を載せることを許すだけなので、選ぶ余地があるケースとして、実装の前に相談し、推す案（同じステップで組み立て、同じ応答で返す）で合意しました。
- [issuer に、設定の issuer をそのまま載せる](./issuer-identical/)：前のケースで使い回す `buildDiscoveryMetadata()` が載せる `issuer` が、RFC 8414 の求める値かの検討です。仕様どおりのケースとして実装しました。
- [要素が 0 の配列を載せない](./omit-empty-arrays/)：「要素が 0 の配列を除く」で、`buildDiscoveryMetadata()` に足した処理から出てきた検討です。仕様どおりのケースとして実装しました。

## 合意

人の確認はまだです。

## 経緯

- PR #309 で、この記録を足した。
- 実装したとき、「実装」を実際のコードに書き直し、ディスカバリーのステップをこのエンドポイントの箱として説明するファイルの節を足した。
- レビューで、`openid-configuration` の文書にも要素が 0 の配列を除く定め（OIDC Discovery 1.0 §4.2）があると指摘されたので、除く処理を RFC 8414 のエンドポイントのステップ（`omitEmptyArrays()`）から、ディスカバリーの `buildDiscoveryMetadata()` に移した。
