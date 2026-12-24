---
title: "差し込んだ関数の応答を返せるように、apps を変える"
description: 認可エンドポイントの結果に種類 response を足し、ディスカバリーと認可サーバーのメタデータの処理を非同期にし、2 つのステップの produces を実際のコードに合わせる。
status: implemented
focus: [ apps, reply ]
---

## このページを読む目的

CLI の元になるアプリ（`apps/hono` と `apps/nextjs`）を、なぜ、どこだけ変えるかをコードで確かめるページです。
`apps/` に差し込む処理は入れず、CLI が呼び出しを入れたときに型と動きが合うようにするための変更だけをします。
読んだ後は、この方針から出てきたケース [`/authorize` に差し込んだ関数が応答を返したとき](./authorize-response-of-a-function/) へ進んでください。

## 判断してほしいこと

- `AuthorizationOutcome` に種類 `response` を足す形でよいか。`apps/` の中には、この種類を返すコードがありません。生成したコードで、この型を `switch` などで網羅している利用者は、この種類を扱うように直すことになります。
- ディスカバリーと認可サーバーのメタデータの処理を、差し込まない利用者の生成物でも非同期にする形でよいか。

`/authorize` で関数の応答をどう返すかは、[ケース](./authorize-response-of-a-function/) で決めました。

## いま見ているところ

図の「エンドポイントの pipeline.ts とステップ」と「関数の応答を返し、処理を終える」です。
手前の [関数の呼び出しとルートを、生成するコードに入れる](../insert-calls-and-routes/) で、`pipeline.ts` に `await run(...)` と `return response` を入れました。
ほとんどのエンドポイントは、もともと非同期で `EndpointResponse` を返すので、そのまま動きます。
このページでは、そうでない 3 つのエンドポイントを変えます。

## 実装

### /authorize の結果に、種類 response を足す

`/authorize` の `pipeline.ts` は、`EndpointResponse` ではなく `AuthorizationOutcome` を返します。
ログイン画面へ進む、クライアントへ返す、といった結果を種類（`kind`）で分け、`page.ts` の `respond()` が HTTP の応答にするためです。
関数の応答をそのまま運ぶ種類を 1 つ足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/outcome.ts"
   /** OIDC Core 1.0 §3.1.2.2: the error cannot be redirected and stays on the OP. */
   | { kind: 'error'; error: string; errorDescription?: string }
+  /** The response a step of steps.config.ts answered with. */
+  | { kind: 'response'; response: EndpointResponse }
   /** An unexpected failure: OAuth error JSON (500). */
   | { kind: 'server_error' };
```

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/page.ts"
     return respondToClient(views, outcome.response, outcome.cookies);
   }
+  if (outcome.kind === 'response') return toResponse(outcome.response);
   if (outcome.kind === 'login') {
```

CLI は `/authorize` の呼び出しだけを、`return response` ではなく `return { kind: 'response', response }` にします。

種類 `response` を CLI が生成するときだけ足す形は採りませんでした。
CLI は `apps/` のコードを写す道具で、型の宣言を書き足す処理を持たないためです。
この種類を返すステップは `apps/` に無いので、`apps/` のテストは、足した 1 行を通りません。
動きは、生成した Hono の OP にリクエストを送る CLI のテスト（`steps-runtime.test.ts`）で確かめています。

`respond()` の説明のコメントには、種類 `response` をまだ書き足していません。
結果の種類を並べた最後に「それ以外は 500」とあるので、コメントだけを読むと、この種類も 500 になるように見えます。

### ディスカバリーと認可サーバーのメタデータを非同期にする

この 2 つの `pipeline.ts` は同期の関数だったので、`await` を入れられません。
関数と、それを呼ぶハンドラーを非同期にしました。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/discovery/pipeline.ts"
-function handleDiscoveryRequest({ deps }: EndpointInput): ProviderResponse {
-  return toResponse(discovery(deps));
+async function handleDiscoveryRequest({ deps }: EndpointInput): Promise<ProviderResponse> {
+  return toResponse(await discovery(deps));
 }
 
 /** ディスカバリーのステップを順に呼び、OP のメタデータを返すレスポンスの記述を返す。 */
-function discovery(deps: ProviderDependencies): EndpointResponse {
+async function discovery(deps: ProviderDependencies): Promise<EndpointResponse> {
```

ルートの型（`EndpointHandler`）は `Promise` も受け取るので、ルートの登録は変えません。
応答の中身も変わりません。

### produces を実際のコードに合わせる

`authenticate-silently` と `reuse-session` は、`produces` に `session` を挙げていましたが、`pipeline.ts` に `session` という変数はありません。
どちらも、セッションを含む結果（`silent` と `sso`）を受け取って、その場で応答します。
値の台帳は `produces` を使いませんが、位置ごとに使える値を調べるときに誤解しないように、空の配列に直しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/steps/reuse-session.ts"
-  produces: ['session'],
+  produces: [],
```

### Next.js とサンプル

`apps/nextjs` にも同じ変更をしました。
Next.js では、`page.ts` にあたるファイルが `pages.ts` です。
`samples/` は手で直さず、CLI をビルドしてから生成し直しました。
サンプルごとに `steps.config.ts` と `step-values.ts` が増えています。

関数ごとの意図は、変更メモ `apps/map/changes/cli-custom-steps.md` にあります。

## 検討事項

- [`/authorize` に差し込んだ関数が応答を返したとき](./authorize-response-of-a-function/) — 種類 `response` を `respond()` がどう HTTP の応答にするかから出てきた検討です。そのままブラウザに返すか、クライアントへのエラーのリダイレクトに変えるかを人に尋ね、そのまま返す案 A に決まりました。

## 合意

人の確認はまだです。

## 経緯

- この方針を、実装の前に計画として書き、同じ形で実装しました。
