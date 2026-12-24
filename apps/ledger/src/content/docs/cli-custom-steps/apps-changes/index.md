---
title: "差し込んだ関数の応答を返せるように、apps を変える"
description: 認可エンドポイントと画面の結果に種類 response を足し、画面のファイルのステップをブロックで示し、ディスカバリーと認可サーバーのメタデータの処理を非同期にし、2 つのステップの produces を実際のコードに合わせる。
status: implemented
focus: [ apps, reply ]
---

## このページを読む目的

CLI の元になるアプリ（`apps/hono` と `apps/nextjs`）を、なぜ、どこだけ変えるかをコードで確かめるページです。
`apps/` に差し込む処理は入れず、CLI が呼び出しを入れたときに型と動きが合うようにするための変更だけをします。
読んだ後は、この方針から出てきたケース [`/authorize` に差し込んだ関数が応答を返したとき](./authorize-response-of-a-function/) へ進んでください。

## 判断してほしいこと

- `AuthorizationOutcome`、`LoginOutcome`、`ConsentOutcome`、`GoogleLoginOutcome` に種類 `response` を足す形でよいか。`apps/` の中には、この種類を返すコードがありません。生成したコードで、これらの型を `switch` などで網羅している利用者は、この種類を扱うように直すことになります。
- Next.js に `/login/answer` と `/consent/answer` のルートを足す形でよいか。関数を差し込まない利用者の OP にも、この 2 つのパスが増えます。差し込んでいない OP で開くと、`/login` か `/consent` へ戻します。
- ディスカバリーと認可サーバーのメタデータの処理を、差し込まない利用者の生成物でも非同期にする形でよいか。

`/authorize` で関数の応答をどう返すかは、[ケース](./authorize-response-of-a-function/) で決めました。

## いま見ているところ

図の「エンドポイントの pipeline.ts、画面のファイル、ステップ」と「関数の応答を返し、処理を終える」です。
手前の [関数の呼び出しとルートを、生成するコードに入れる](../insert-calls-and-routes/) で、ステップの後に `await runSteps(...)` と、その応答を返す文を入れました。
`/token` などのエンドポイントは、もともと非同期で `EndpointResponse` を返すので、そのまま動きます。
このページでは、そうでない `/authorize`、画面のエンドポイント、ディスカバリー、認可サーバーのメタデータを変えます。

## 実装

### /authorize の結果に、種類 response を足す

`/authorize` の `pipeline.ts` は、`EndpointResponse` ではなく `AuthorizationOutcome` を返します。
ログイン画面へ進む、クライアントへ返す、といった結果を種類（`kind`）で分け、`page.ts` の `respond()` が HTTP の応答にするためです。
関数の応答をそのまま運ぶ種類 `StepAnswer` を `endpoints/response.ts` に書き、結果の種類に足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/outcome.ts"
   /** OIDC Core 1.0 §3.1.2.2: the error cannot be redirected and stays on the OP. */
   | { kind: 'error'; error: string; errorDescription?: string }
+  /** The response a function of steps.config.ts answered with. */
+  | StepAnswer
   /** An unexpected failure: OAuth error JSON (500). */
   | { kind: 'server_error' };
```

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/authorize/page.ts"
     return respondToClient(views, outcome.response, outcome.cookies);
   }
+  if (outcome.kind === 'response') return toResponse(outcome.response);
   if (outcome.kind === 'login') {
```

CLI は、`/authorize` の呼び出しを、応答をそのまま返す形ではなく `return { kind: 'response', response: ... }` にします。

種類 `response` を CLI が生成するときだけ足す形は採りませんでした。
CLI は `apps/` のコードを写す道具で、型の宣言を書き足す処理を持たないためです。
この種類を返すステップは `apps/` に無いので、`/authorize` のテストは、足した 1 行を通りません。
動きは、生成した Hono の OP にリクエストを送る CLI のテスト（`steps-runtime.test.ts`）で確かめています。

### ログイン画面と同意画面の結果に、種類 response を足す

`/login`、`/login/google`、`/consent` も、`pipeline.ts` が結果の種類を返し、画面のファイルが画面やリダイレクトにします。
`/authorize` と同じ種類を足しました。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/login/page.tsx"
+  if (screen.kind === 'response') return toResponse(screen.response);
```

`pipeline.ts` では、最後のステップの結果を変数で受けてから返す形にしました。
`return describeLoginScreen(...)` のように書くと、ステップの直後に呼び出しを入れる場所がないためです。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/login/pipeline.ts"
-  return describeLoginScreen(deps, loaded.transactionId, loaded.transaction);
+  const screen = await describeLoginScreen(deps, transactionId, transaction);
+
+  return screen;
```

### 画面のファイルのステップを、ブロックで示す

`/logout`、`/device`、`/ciba`、`/session/check` には `pipeline.ts` がなく、画面のファイルがステップを直接呼びます。
CLI が位置を見つけられるように、`pipeline.ts` と同じ印を付け、結果を変数で受けるようにしました。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx"
-  return respond(views, await approveLogout(deps, await logoutApprovalOf(request)));
+  // [approve-logout] 確認済み: セッションを終える — RP-Initiated Logout 1.0 §2
+  const outcome = await approveLogout(deps, await logoutApprovalOf(request));
+
+  return respond(views, outcome);
```

これらのステップは、入力の確認から保存までを 1 つで行います。
関数が動くのはその後なので、たとえばデバイスの承認を、保存する前に断ることはできません。
断れるようにするにはステップを分ける必要があり、この対応ではしていません。

### 印の無かった処理にも、ステップの印を付ける

次の 2 つは、ステップの印が無いために関数が動かない場所でした。

`GET /device`（ユーザーコードの入力フォームの表示）は、画面のファイルがフォームを直接作っていて、ステップがありませんでした。
フォームを用意する処理を、ステップ `prepare-user-code-form` にしました。
クエリの `user_code` を結果に入れるだけで、何も調べず、何も書き換えません。

```ts title="apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx（抜粋）"
  // [prepare-user-code-form] ユーザーコードの入力フォームを用意する — RFC 8628 §3.3.1
  const outcome = prepareDeviceUserCodeForm(deviceUserCodeQueryOf(request));

  return respond(views, outcome);
```

`POST /login` は、ログインに失敗すると、`describe-login-screen` をもう一度呼んでフォームを出し直します。
この呼び出しには印が無く、差し込んだ関数が、最初の表示では動くのに、出し直しでは動きませんでした。

```ts title="apps/hono/src/oidc-provider/endpoints/login/pipeline.ts（抜粋）"
    if (failure.canRetry) {
      // [describe-login-screen] ログイン画面の表示内容を組み立てる — OIDC Core 1.0 §3.1.2.1 (login_hint)
      const screen = await describeLoginScreen(deps, transactionId, transaction);

      return { kind: 'invalid_credentials', screen, remainingAttempts: failure.remainingAttempts };
    }
    return { kind: 'locked_out' };
```

Next.js では、ログインに失敗すると `GET /login` へリダイレクトして画面を出し直すので、この位置の関数は、フォームを受けたときと画面を表示するときの 2 回動きます。

### 関数の応答の Set-Cookie を、cookies に移す

応答を送る値（`ProviderResponse`）では、Cookie を `cookies` という別の項目に入れます。
関数の応答の `headers` に `Set-Cookie` があると、Hono では、アプリのミドルウェアが付けた Cookie が消えていました。
`toResponse()` が、`Set-Cookie` を `cookies` に移すようにしました。

### Next.js のページから、応答を送るルートへ移す

Next.js のページは、ステータスもヘッダーも本文も決められません。
ログイン画面と同意画面のページは、関数が応答を返したときに、同じクエリを付けて `/login/answer` か `/consent/answer` へリダイレクトします。

```diff lang="ts" title="apps/nextjs/src/app/_oidc-provider/endpoints/login/pages.tsx"
+  if (screen.kind === 'response') return redirectFromPage(deps.config.issuer, '/login/answer', request);
```

```ts title="apps/nextjs/src/app/_oidc-provider/endpoints/login/pages.tsx（抜粋）"
async function answerLoginPage({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const screen = await prepareLogin(deps, loginRequestOf(request));
  if (screen.kind === 'response') return toResponse(screen.response);
  return redirectWithCookies(pageUrl(deps.config.issuer, '/login', request), [], 303);
}
```

ルートは、ページと同じステップと関数をもう一度動かします。
関数が今度は応答を返さなければ、画面へ戻します。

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
サンプルごとに `steps.config.ts` と `step-values.ts` が増え、Next.js のサンプルには 2 つのルートも増えています。

関数ごとの意図は、変更メモ `apps/map/changes/cli-custom-steps.md` にあります。

## 検討事項

- [`/authorize` に差し込んだ関数が応答を返したとき](./authorize-response-of-a-function/) — 種類 `response` を `respond()` がどう HTTP の応答にするかから出てきた検討です。そのままブラウザに返すか、クライアントへのエラーのリダイレクトに変えるかを人に尋ね、そのまま返す案 A に決まりました。

## 合意

人の確認はまだです。

## 経緯

- この方針を、実装の前に計画として書き、同じ形で実装しました。
- 2026-12-24 の会話で、画面のエンドポイントにも差し込めるようにすることになり、ログイン画面と同意画面の結果に種類 `response` を足し、`/logout`、`/device`、`/ciba`、`/session/check` のステップをブロックで示し、Next.js に応答を送るルートを足しました。
- その後、地図の検査が落ちたことから `GET /device` にステップが無いことに気づき、`prepare-user-code-form` を足しました。レビューで見つかった、ログインに失敗したときの `describe-login-screen` の印と、`Set-Cookie` の扱いも直しました。
