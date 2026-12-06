---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードの `_oidc-provider/provider.ts` に `dependencies()` を足す。Hono、Express、Fastify の生成コードと同じ型の依存（`_oidc-provider/dependencies.ts` の `ProviderDependencies`）を返す関数である。設定、ストア、リゾルバ、有効な機能が加える依存は `provider.ts` を読み込んだときに一度だけ組み立て、リクエストごとに `loadSigningKeys()` で読み込む用途ごとの署名鍵を足して返す。署名鍵を読み込めなければ `undefined` を返す。ステップが返す応答の記述（`_oidc-provider/endpoints/response.ts` の `EndpointResponse`）を Route Handler のレスポンスにする `toResponse()` を `http.ts` に足す。

機能の `context` フック（`_oidc-provider/features/feature.ts`）は、`provider.ts` の値（`clientResolver` と `clientKeyResolver`）の代わりに、そこまでに組み立てた依存を `{ deps }` で受け取り、機能が加える依存（`features/<id>/dependencies.ts` で宣言したもの）を返す。`contextOf()` と `ProviderContext` は、`applyContextOf()` と `FeatureContextInput` に置き換わる。`dynamic-client-registration` は `tokenClientResolver` も広げる。`ciba` と `device-authorization-grant` は自分のストアを、`dpop` は環境変数 `OIDC_DPOP_NONCE_SECRET` の値を依存に入れる。`features/ciba/user.ts` の `resolveCibaUser()` は、ユーザーストアを依存（`deps.userStore`）で受け取る。

エンドポイントの振る舞いは変わらない。依存を受け取るように移していない Route Handler とページのために、`provider.ts` のモジュール変数（`clientResolver`、`stores` など）は残る。生成した後で `context` フックや `resolveCibaUser()` に手を加えていたら、新しい形に合わせて書き直す。
