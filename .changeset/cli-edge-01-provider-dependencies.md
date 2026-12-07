---
'@maronn-openid-connect/cli': minor
---

Hono、Express、Fastify の生成コードで、リクエストの依存を一つの型付きのオブジェクトにまとめる。`setRequestContext()` は、設定、用途ごとの署名鍵、ストア、リゾルバ、機能が加える値を `ProviderDependencies`（`dependencies.ts`）として組み立て、`c.set('provider', deps)` で入れる。エンドポイントは `endpoints/handler.ts` の `dependenciesOf(c)` で取り出す。依存の値は、今までのように名前ごとにはリクエストコンテキストに入らない。生成した後のコードで `c.get('config')` のように名前で値を読んでいたら、`dependenciesOf(c).config` のように依存から読む。

機能の `context` フックは、リクエストコンテキスト `c` の代わりに、そこまでに組み立てた依存（`deps`）を受け取り、`ProviderDependencies` に加える値を返す。機能が加える値の型は、その機能の `features/<id>/dependencies.ts` が `declare module '../../dependencies.js'` で宣言する。自分で書いた機能のフックが `c.get('userStore')` のように値を読んでいたら、`deps.userStore` に書き換える。

あわせて、ステップが返す応答の記述 `EndpointResponse`（`endpoints/response.ts`）と、それをルーターのレスポンスにする `sendResponse()`（`endpoints/handler.ts`）を足す。生成した OP の振る舞いは変わらない。
