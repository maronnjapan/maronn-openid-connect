---
title: "機能として、RFC 8414 のパスでメタデータを受ける"
description: 既定で有効な機能 oauth-authorization-server-metadata を足し、オリジンの直下の /.well-known/oauth-authorization-server で、メタデータのリクエストをどのオリジンからも受けるエンドポイントを作った実装。
status: implemented
focus: [ oauth ]
prs: [309]
---

## このページを読む目的

RFC 8414 のメタデータを、OP のどのパスで受け、どう生成するかを、コードで確かめるためのページです。
受けたリクエストに何を返すかは、次の[方針 2](../document/)に書きました。

## 判断してほしいこと

- 機能の名前を `oauth-authorization-server-metadata`（設定のキーは `oauthAuthorizationServerMetadata`）にしたことでよいか。well-known の名前をそのまま使い、何を足す機能かが名前から分かるようにしました。
- 機能のルートの CORS に `'public'` を足し、ディスカバリーと JWKS と同じ CORS を機能のルートでも選べるようにしたことでよいか。
既定で生成するかは、[既定で生成し、--disable で外せるようにする](./default-generation/)のケースで、実装の前に推す案で合意しました。
パスを含む issuer の OP で、それに合わせたパス（`/.well-known/oauth-authorization-server/tenant1`）でも受けるかは、[パスを含む issuer に合わせたパスでも受けるか](./path-issuer/)のケースで、実装の後に推す案 A（置かない）で合意しました。

## いま見ているところ

図の「`GET /.well-known/oauth-authorization-server` で受ける」です。
これまでの OP は、メタデータを `/.well-known/openid-configuration` でだけ受け、`oauth-authorization-server` には 404 を返していました。
この方針で、そのパスで受けるエンドポイントを足し、受けたリクエストを、方針 2 の組み立ての処理へ渡します。

## 実装

### 機能を足し、ルートを登録する

機能は、ほかの機能と同じく `features/<機能>/feature.ts` に書き、ルートを登録しました。

```ts title="apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/feature.ts"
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

`features/enabled.ts` には、stable の機能の最後（`hybrid-flow` の後ろ）に並べました。
CLI の機能の一覧（`registry.ts`）の並びと同じにするためです。

採らなかった形は、`app.ts` の `baseRoutes` に足して、機能にせず常に生成する形です。
依頼は「設定できるように」なので、`--disable` で外せる機能にしました。

### 公開の CORS を機能のルートでも選べるようにする

メタデータは、どのオリジンのブラウザからも読める公開の文書です。
これまで `FeatureRoute.cors` は `'protected'`（トークンエンドポイントと同じく、`corsOrigins` のオリジンだけを許す）しか持たなかったので、`'public'` を足しました。

```ts title="apps/hono/src/oidc-provider/features/feature.ts"
  /**
   * 'protected': the CORS policy of the token endpoint (the origins of
   * OidcProviderOptions.corsOrigins). 'public': the CORS policy of the
   * discovery document and the JWKS (every origin may GET it). Leave it out
   * for a browser-facing page.
   */
  cors?: 'protected' | 'public';
```

`createApp()` は、`'public'` のルートに、`openid-configuration` と JWKS に使っている CORS のミドルウェアを適用します。
Express と Fastify の生成物も、同じ `createApp()` のルーターを使うので、同じ CORS になります。

```ts title="apps/hono/src/oidc-provider/app.ts"
  for (const route of routes) {
    if (route.cors === 'protected') app.use(route.path, protectedCors);
    // 機能が `cors: 'public'` で登録したエンドポイント（RFC 8414 の認可サーバーのメタデータなど）は、ディスカバリーと同じく、どのオリジンからも読める公開の文書として扱う。
    if (route.cors === 'public') app.use(route.path, publicCors);
  }
  for (const path of PUBLIC_DOCUMENT_PATHS) app.use(path, publicCors);
```

Next.js は、Route Handler が CORS のヘッダーを自分で付けるので、`openid-configuration` の `route.ts` と同じく `publicCors` を使いました。

```ts title="apps/nextjs/src/app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts"
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, publicCors, signingKeysUnavailable());
  return withCors(request, publicCors, toResponse(authorizationServerMetadata(deps)));
}

export function OPTIONS(request: Request): Response {
  return corsPreflight(request, publicCors);
}
```

Next.js の Route Handler は、機能のルートグループ `app/(oauth-authorization-server-metadata)/` に置きました。
`--disable oauth-authorization-server-metadata` のとき、CLI はこのルートグループごと生成しません。

### オリジンの直下で受ける

ルートは、`openid-configuration` と同じく、オリジンの直下の `/.well-known/oauth-authorization-server` だけです。
パスを含まない issuer の OP では、RFC 8414 の条文から、このパスに一つに決まります（[ケース](./well-known-path/)）。
issuer のパスを読んで受けるパスを変える処理は置いていません。
実装の前は、issuer のパスを後ろに付けたパスでも受ける計画で、そのためのステップ（`isAuthorizationServerMetadataPath()`）と、Next.js の省略できるキャッチオールを置く予定でした。
実装のときに、生成するルートがオリジンの下のパスに組み込む構成に対応していないことが分かったので、置きませんでした。
パスを含む issuer の OP でもそのパスで受けるかは、[パスを含む issuer に合わせたパスでも受けるか](./path-issuer/)のケースで、受けない案 A で合意しました。

### 地図に載せる

エンドポイントは `defineEndpoint()` で地図に載せました。
並びはディスカバリーの次（`order: 15`）で、同じ「メタデータ」のグループに入ります。

```ts title="apps/hono/src/oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/endpoint.ts"
export const endpoint = defineEndpoint({
  id: 'authorization-server-metadata',
  order: 15,
  label: '認可サーバーのメタデータ',
  path: '/.well-known/oauth-authorization-server',
  methods: ['GET'],
  layer: 'metadata',
  group: { id: 'metadata', label: 'メタデータ' },
  spec: 'RFC 8414 §3',
  feature: 'oauth-authorization-server-metadata',
  rearrangeable: true,
  steps: [
    'collect-signing-algorithms',
    'build-metadata',
    'respond',
  ],
  edges: {
    chain: true,
  },
});
```

地図の検査は、エンドポイントごとにリクエストの例を求めるので、`packages/test-catalog` に「認可サーバーのメタデータを取得する」の例を、`packages/live-op` にその例を手元の OP へ送るレシピを足しました。

## 検討事項

読む順に、次の 3 つです。

- [既定で生成し、--disable で外せるようにする](./default-generation/)：「機能を足し、ルートを登録する」で、機能の一覧の `tier` を決めるところから出てきた検討です。仕様は、RFC 8414 のパスで公開するかを決めていないので、選ぶ余地があるケースとして、実装の前に相談し、推す案（stable にして既定で生成する）で合意しました。
- [オリジンの直下の /.well-known/oauth-authorization-server で受ける](./well-known-path/)：前のケースで生成すると決めたエンドポイントが、パスを含まない issuer の OP で、どのパスに応答するかの検討で、「オリジンの直下で受ける」から出てきました。RFC 8414 の条文からパスが一つに決まるので、仕様どおりのケースとして実装しました。
- [パスを含む issuer に合わせたパスでも受けるか](./path-issuer/)：前のケースが扱わない、パスを含む issuer の OP で、それに合わせたパスでも受けるかの検討で、「オリジンの直下で受ける」でそのパスを置かなかったところから出てきました。条文はパスを一つに決めますが、そのような issuer に対応するかは対応の範囲の判断なので、選ぶ余地があるケースとして分け、実装の後に推す案 A（置かない）で合意しました。

## 合意

人の確認はまだです。

## 経緯

- PR #309 で、この記録を足した。
- 実装したとき、「実装」を実際のコードに書き直した。受けるパスをオリジンの直下だけに改め、issuer のパスを読むステップを置かなかった。生成するルートがパスを含む issuer に対応していないと、実装のときに分かったからである。
- レビューの指摘で、パスを含む issuer の扱いを、選ぶ余地があるケース（[パスを含む issuer に合わせたパスでも受けるか](./path-issuer/)）に分け、判断してほしいことと検討事項に足した。要素が 0 の配列を除くステップをディスカバリーの `buildDiscoveryMetadata()` に移したので、エンドポイントのステップから `omit-empty-arrays` を除いた（[方針 2](../document/)）。
- 同じ PR で、人がパスを含む issuer のケースで案 A を選んだので、判断してほしいこと、「オリジンの直下で受ける」、検討事項を、合意したことに書き直した。
