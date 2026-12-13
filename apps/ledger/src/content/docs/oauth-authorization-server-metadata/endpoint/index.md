---
title: "機能として、RFC 8414 のパスでメタデータを受ける"
description: 機能 oauth-authorization-server-metadata を足し、issuer から決まる /.well-known/oauth-authorization-server のパスで、メタデータのリクエストを受けるエンドポイントを作る実装。
status: proposed
focus: [oauth]
---

## このページを読む目的

RFC 8414 のメタデータを、OP のどのパスで受け、どう生成するかを、コードで確かめるためのページです。
受けたリクエストに何を返すかは、次の[方針 2](../document/)で決めます。

## 判断してほしいこと

- 機能の名前を `oauth-authorization-server-metadata`（設定のキーは `oauthAuthorizationServerMetadata`）にすることでよいか。well-known の名前をそのまま使い、何を足す機能かが名前から分かるようにしました。
- 既定で生成するかは、[既定で生成し、--disable で外せるようにする](./default-generation/)のケースで判断を求めます（実装の前に相談します）。
- issuer にパスがあるときのパスは、[issuer のパスを後ろに付けた well-known のパスで受ける](./well-known-path/)のケースで確かめてください。

## いま見ているところ

図の「`/.well-known/oauth-authorization-server` で受ける」です。
いまの OP は、メタデータを `/.well-known/openid-configuration` でだけ受け、`oauth-authorization-server` には 404 を返します。
この方針で、そのパスで受けるエンドポイントを足し、受けたリクエストを、方針 2 が決める組み立ての処理へ渡します。

## 実装

まだ実装していません。
選ぶ余地がある[既定で生成するか](./default-generation/)のケースで形が変わるので、その答えを待ってから実装します。
下は、推す案（既定で生成する機能にする）で実装するときの形です。

### 機能を足し、ルートを登録する

機能は、ほかの機能と同じく `features/<機能>/feature.ts` に書き、ルートを登録します。

```ts title="apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/feature.ts（予定）"
export const oauthAuthorizationServerMetadata = defineFeature({
  id: 'oauth-authorization-server-metadata',
  routes: [
    {
      path: '/.well-known/oauth-authorization-server',
      app: authorizationServerMetadataApp,
      methods: ['GET'],
      cors: 'public',
    },
  ],
});
```

メタデータは、どのオリジンのブラウザからも読める公開の文書なので、`openid-configuration` と同じく、すべてのオリジンを許す CORS にします。
いまの `FeatureRoute.cors` は `'protected'`（トークンエンドポイントと同じ方針）しか持たないので、`'public'` を足し、`app.ts` が `openid-configuration` と JWKS に使っている CORS のミドルウェアを、機能のルートにも使えるようにします。

採らなかった形は、`app.ts` の `baseRoutes` に足して、機能にせず常に生成する形です。
依頼は「設定できるように」なので、`--disable` で外せる機能にしました。

### issuer のパスを読んで応答するかを決める

issuer にパスがあるときにどのパスで受けるかは、[ケース](./well-known-path/)で条文から決めます。
生成する OP は、どのフレームワークでも、アプリの最上位（`/`）に組み込むので、受けるパスは、`/.well-known/oauth-authorization-server` の後ろに、issuer のパスを付けたものです。
issuer は設定（リクエストごとに組み立てる `config.issuer`）で決まるので、ルートは `/.well-known/oauth-authorization-server` とその下を受け、リクエストのパスが issuer から決まるパスと一致したときだけ応答し、ほかは 404 にします。

```ts title="apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/match-issuer-path.ts（予定）"
/**
 * リクエストのパスが、issuer から決まるメタデータのパスかを返す。
 *
 * issuer のパスの末尾の `/` を除き、`/.well-known/oauth-authorization-server` の後ろに付けたパスと比べる。
 *
 * @spec RFC 8414 §3
 * @spec RFC 8414 §3.1
 */
export function isAuthorizationServerMetadataPath(issuer: string, pathname: string): boolean {
  const issuerPath = new URL(issuer).pathname.replace(/\/$/, '');
  return pathname === `/.well-known/oauth-authorization-server${issuerPath}`;
}
```

Next.js は、ファイルの置き場所がパスになるので、`src/app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/[[...issuerPath]]/route.ts` に置き、省略できるキャッチオールで、issuer のパスが付いたリクエストも受けます。
Express と Fastify の `apply.ts` が、このパスの下のリクエストも OP のルーターに渡すかは、実装のときに確かめます。

### 地図に載せる

エンドポイントは `defineEndpoint()` で地図に載せます。
ステップは、パスを確かめるステップのあとに、`openid-configuration` のステップ（署名アルゴリズムを集める、組み立てる、応答する）を並べる予定です。
同じステップを 2 つのエンドポイントから呼べるかは、地図の作りを確かめてから決めます。

## 検討事項

読む順に、次の 2 つです。

- [既定で生成し、--disable で外せるようにする](./default-generation/)：「機能を足し、ルートを登録する」で、機能の一覧の `tier` を決めるところから出てきた検討です。仕様は、RFC 8414 のパスで公開するかを決めていないので、選ぶ余地があるケースとして、実装の前に相談します。推す案は、stable にして既定で生成することです。
- [issuer のパスを後ろに付けた well-known のパスで受ける](./well-known-path/)：前のケースで生成すると決めたエンドポイントが、どのパスに応答するかの検討で、「issuer のパスを読んで応答するかを決める」の `isAuthorizationServerMetadataPath()` から出てきました。RFC 8414 の条文からパスが一つに決まるので、仕様どおりのケースとして実装します。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、この記録を足した。
