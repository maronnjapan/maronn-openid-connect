---
title: "関数の呼び出しとルートを、生成するコードに入れる"
description: 関数が書いてある位置だけに、ステップの直後で関数を呼ぶコードを入れる。返した値は後の関数に渡し、canRespond を付けた関数だけが応答を返せる。steps.config.ts のルートは、生成した OP のルートとして登録する。
status: implemented
focus: [ calls, rest ]
---

## このページを読む目的

`steps.config.ts` に書いた関数とルートが、生成するコードのどこに、どんな形で入るかをコードで確かめるページです。
未使用の変数を消す処理との順番と、呼び出しを足せないときの動きも分かります。
読んだ後は、入れた呼び出しに合わせて OP のコードを変える [差し込んだ関数の応答を返せるように、apps を変える](../apps-changes/) へ進んでください。

## 判断してほしいこと

次の点は、相談せずに決めました。確かめてください。

- 応答を返す決まりを、「`canRespond: true` を付けた関数が、`status` を持つオブジェクトを返したとき」とする形でよいか。フラグの名前（`canRespond`）と、後の関数が値を受け取る引数の名前（`results`）も、相談せずに決めました。
- `canRespond` を付けていない関数が `status` を持つオブジェクトを返したとき、例外にしてリクエストを止める形でよいか。
- Next.js で、画面を表示するとき（`GET /login` と `GET /consent`）に関数が応答を返すと、その関数が 2 回動く形でよいか。
- 画面でも、フォームの `csrf_token` を確かめる前の位置（`load-transaction` など）に差し込める形でよいか。クライアント認証より前の位置を許したこと（[ケース](../value-ledger-and-types/position-before-client-authentication/)）に合わせました。
- 関数を呼ぶファイルや、その応答を送るファイルが書き換えられていて、`--update` では要るコードを足せないとき、何も書き込まずに止まる形でよいか。
- 関数が `/logout` で応答を返したとき、OP の Cookie を付けず、クライアントにもログアウトを知らせない形でよいか（下の「わかっている不具合」）。
- 足すルートの HTTP メソッドを `GET` と `POST` だけにし、CORS のヘッダーを付けない形でよいか。
- OP のパスと重なるルートを、起動はする Hono と Express でも断る形でよいか。
- 下の「わかっている不具合」のうち、どれを直すか。

## いま見ているところ

図の「生成するコードに関数の呼び出しを入れ、ルートを登録する」と「だれも読まない変数と import を消す」です。
手前では、[値の台帳から、位置ごとに使える値の型を生成する](../value-ledger-and-types/) で位置と値が決まり、[steps.config.ts を、import 先を読み込まずに読む](../read-steps-config/) で関数の数とルートを取り出しています。
この後は、生成した OP にリクエストが届くと、ステップの直後に関数が動きます。

## 実装

### ステップの直後に呼び出しを入れる

関数が 1 つ以上書いてある位置だけに、ブロックのすぐ後に呼び出しを入れます。

```ts title="endpoints/token/pipeline.ts（生成されるコードの抜粋）"
    // [after-authenticate-client] (custom) steps.config.ts
    const afterAuthenticateClient = await runSteps(steps['/token']?.['authenticate-client'], { grantType: params.grant_type, clientId: tokenClient.clientId, clientScopes: tokenClient.scope }, results);
    if (afterAuthenticateClient) return afterAuthenticateClient;
```

関数は書いた順に動き、応答を返した関数で処理が終わります。
関数が例外を投げると、`pipeline.ts` の `catch` が、そのエンドポイントのエラーの応答にします。
ただし、画面のエンドポイント、ディスカバリー、認可サーバーのメタデータ、足したルートには `catch` がありません。
そこで投げた例外はフレームワークへ伝わり、フレームワークのエラーの応答（500）になります。
Express（`NODE_ENV` が `production` でないとき）と Fastify では、例外のメッセージが応答に入ります。

途中のステップが応答すると、そのステップの直後から先の関数は動きません。
`/token` では、`client_credentials` などの grant のときの `dispatch-client-credentials` などが当たります。
`/authorize` では、`prompt=none` のときの `authenticate-silently` と、有効なセッションがあるときの `reuse-session` が当たります。
すべての認可リクエストを確かめる関数は、`authenticate-silently` より前の位置に置く必要があります。

関数が書いてない位置には、呼び出しを入れません。
差し込まない利用者のコードを、これまでと同じに保つためです。
その代わり、空だった配列に関数を書いただけでは動かず、`--update` を実行する必要があります。
関数がすでに書いてある配列に足すときは、呼び出しが配列を読むので、生成し直さなくても動きます。

### 返した値を後の関数に渡し、フラグのある関数だけが応答を返す

呼び出しの中で動く `runSteps()` は、`step-values.ts` に生成します。

```ts title="_oidc-provider/step-values.ts（runSteps() の抜粋）"
  for (const entry of functions ?? []) {
    const canRespond = typeof entry !== 'function' && entry.canRespond;
    const returned = await (typeof entry === 'function' ? entry({ ...values, results }) : entry.run({ ...values, results }));
    if (returned === undefined || returned === null) continue;
    if (typeof returned !== 'object') throw new Error('steps.config.ts: a function must return an object or nothing');
    if (!('status' in returned)) Object.assign(results, returned);
    else if (!canRespond) throw new Error('steps.config.ts: a function that returns a response needs canRespond: true');
    else return checkedResponse(returned as EndpointResponse);
  }
  return undefined;
```

`results` は、ステップを呼ぶ関数の先頭に `const results: StepResults = {};` として置きます。
リクエストごとに新しく作られるので、ほかのリクエストの値は混ざりません。
同じ名前の値を 2 つの関数が返すと、後の値になります。

応答かどうかは、`status` という項目があるかで見分けます。値が `undefined` でも、項目があれば応答とみなします。
`canRespond` の無い関数が `status` を持つオブジェクトを返したときは、値として渡さずに例外にします。
リクエストを断るつもりで `canRespond` を付け忘れると、断ったはずのリクエストが先へ進んでしまうためです。
TypeScript で書いていれば、生成や起動の前に、型検査でも見つかります。

応答は、送る前に `checkedResponse()` が確かめます。
`status` が 200 から 599 の整数でないときは、例外にします。
Hono は、`status` が数でない応答を 200 で送るので、断る応答が成功に見えてしまうためです。
Fetch API の `Response` を返したときも例外にします。Express では、そのまま送ろうとするとサーバーのプロセスが落ちるためです。
Hono の `html` が返す HTML は、文字列ではなく String オブジェクトなので、ここで文字列にそろえます。
足したルートの応答も、同じように確かめます。

`results` の項目の型は `unknown` です。
関数ごとの戻り値から型を求めるには `defineSteps()` をジェネリックにする必要があり、ジェネリックにすると、存在しないステップの名前を書いても型検査に通ってしまいます。
型を付けたい利用者は、`declare module './step-values.js'` で `StepResults` に項目を足します。

関数が返した値を、OP のステップには渡しません。
渡せるようにすると、OP が検証した後のスコープやユーザーの ID を、関数が書き換えられることになるためです。
その値まで変えたい利用者は、生成したコードを直接書き換えます。2026-12-24 の会話で、この形に決まりました。

### 画面のエンドポイントに入れる

呼び出しが応答を返す形は、ブロックを持つ関数が何を返すかで 3 つに分けます。

| ブロックがある場所 | 応答の返し方 |
| --- | --- |
| `/token` などの `pipeline.ts` | `return afterAuthenticateClient;` |
| `/authorize`、`/login`、`/login/google`、`/consent` の `pipeline.ts` | `return { kind: 'response', response: afterAuthenticateUser };` |
| `/logout`、`/device`、`/ciba`、`/session/check` の画面のファイル | `return toResponse(afterSubmitDecision);` |

2 つめは、画面のファイルが結果の種類（`kind`）を見て画面やリダイレクトにするので、応答も種類の 1 つとして渡します。
応答は、[`/authorize` の応答](../apps-changes/authorize-response-of-a-function/) と同じように、そのままブラウザに返します。

呼び出しは、ステップの最後の行の後に入れます。
ステップの中に別のステップがあるとき（`authenticate-user` の中の `record-login-failure`）は、外側のステップが終わる行を探してから入れます。
ブロックの最後が `return screen;` のように結果を返す文のときは、その文の前に入れます。

関数が応答を返しても、それより前のステップが保存したものは残ります。
たとえば `/login` の `establish-session` の後で断ると、セッションの記録は作られていますが、その Cookie はブラウザに届きません。
`hand-off-to-consent` の後で断っても、ログインは済んだことになっているので、ユーザーが `/consent` を開けば認可コードまで進めます。
README とガイドには、断る関数を `authenticate-user` の後に置くように書きました。

Next.js のページ（`page.tsx`）は、ステータスもヘッダーも本文も決められません。
画面を表示するとき（`GET /login` と `GET /consent`）に関数が応答を返すと、ページは `/login/answer` か `/consent/answer` へリダイレクトし、そのルートが同じステップと関数をもう一度動かして、応答を送ります。
ページで得た応答をストアに一度保存して渡す形は、ほかのブラウザに渡さない仕組みと期限の管理が要るので採りませんでした。
ルートで動いた関数が、2 回目には応答を返さなければ、ブラウザは画面へ戻ります。戻った先でまた応答を返す関数だと、リダイレクトが終わりません。README とガイドに、2 回とも同じ応答を返すように書きました。
利用者のアプリの `proxy.ts` で応答を返す形もありますが、`proxy.ts` は CLI の出力先（`src/app`）の外にあるので採りませんでした。

### 未使用の変数を消す前に入れる

`generate` は、機能を外すと、だれも読まなくなった変数を `dropUnusedBindings()` で消します。
呼び出しは、その前に入れます。

```diff lang="ts" title="packages/cli/src/generate.ts（transformPipeline() の抜粋）"
   if (keep !== undefined) result = reorderOwnerBlocks(result, keep);
+  // Before the bindings nothing reads are dropped: a function of steps.config.ts may be the only reader of one.
+  if (withCalls !== undefined && endpoint !== undefined) result = withCalls(result, endpoint, rootPath);
   if (result === source) return source;
   return dropUnusedImports(dropUnusedParameters(dropUnusedBindings(result)));
```

後に入れると、差し込んだ関数だけが読む値が、先に消されてしまいます。

呼び出しの引数は、いったん `'grantType': params.grant_type` のように、名前を引用符で囲んで書きます。
`dropUnusedBindings()` は文字列の中を読まないので、囲まないと、`pipeline.ts` にある同じ名前の変数 `grantType` を読んでいるように見え、未使用の変数が残って型検査に落ちます。
引用符は、変数を消した後に `finishCalls()` で外します。
`steps.config.ts` と `step-values.ts` の import も、`finishCalls()` で足します。
元のアプリにこの 2 つは無いので、import の先を確かめる処理（`mapSpecifiers()`）より前に足すと、エラーになるためです。

### 呼び出しを足せないときは止まる

`--update` を実行しても、利用者が書き換えたファイルは上書きされません。
そのファイルに要る呼び出しが無いときは、何も書き込まずに止まります。
GET と POST の両方で動く位置では、呼び出しが 1 つだけ残っているときも止まります。

```ts title="packages/cli/src/index.ts（抜粋）"
function refuseUncalledSteps(outputDir: string, update: readonly PlannedUpdate[]): void {
  const uncalled = update
    .filter((entry) => entry.action === 'keep-changed')
    .flatMap(({ file }) => {
      const text = readFileSync(join(outputDir, file.path), 'utf-8');
      return [...callsMissingFrom(text, file), ...answersMissingFrom(text, file, files)].map((code) => `  ${file.path}: ${code}`);
    });
  if (uncalled.length === 0) return;
```

続けると、`steps.config.ts` に書いた関数が動かないまま、生成が成功したように見えるためです。
関数の応答を送るファイルも、同じように確かめます（`answersMissingFrom()`）。
`/login` では、`pipeline.ts` に呼び出しが入っても、画面のファイル（`page.tsx`）が前の版のままだと、応答がブラウザに届かないためです。
Next.js では、`nextjs.ts`、`pages/react-page.tsx`、`login/answer/route.ts` と `consent/answer/route.ts` も確かめます。
利用者が、生成されるものと同じ文字の呼び出しを自分で書いていれば、止まりません。

### ルートを登録する

`steps.config.ts` のルートごとに、`custom-routes.ts` に `ProviderRoute` を書きます。

```ts title="custom-routes.ts（生成されるコードの抜粋）"
async function answer(path: string, { request }: EndpointInput): Promise<ProviderResponse> {
  const route = steps.routes?.find((candidate) => candidate.path === path);
  if (route === undefined) throw new Error(`steps.config.ts has no route ${path}`);
  return toResponse(checkedResponse(await route.run(request)));
}

export const customRoute_acme_status = {
  path: '/acme/status',
  handlers: { GET: (input: EndpointInput) => answer('/acme/status', input) },
} satisfies ProviderRoute;
```

Hono、Express、Fastify では、機能の一覧（`features/enabled.ts`）の最後に、`custom-routes` として足します。
フレームワークのファイルは機能の一覧からルートを登録するので、変えずに済みます。
Next.js では、そのパスに `route.ts` を生成します。

ルートの名前（`customRoute_acme_status`）は、パスだけから作ります。
並び順で名付けると、`steps.config.ts` からルートを消したときに番号が繰り上がり、Next.js で残った古い `route.ts` が、ほかのルートの関数を呼んでしまうためです。
パスから作れば、ほかのルートが残っているときは、古い `route.ts` が import する名前が無くなり、`next build` がそのファイルを示して失敗します。
ルートを一度にすべて消したときは、`custom-routes.ts` も前の生成のファイルとして残るので、ビルドは通り、消したパスは 500 を返します。
どちらのときも、`generate` は、残ったファイルを前の生成のファイルとして最後に表示します。

ルートのパスと HTTP メソッドは、生成のときに次を確かめ、合わなければ何も書き込まずに止まります。

- パスが `/acme/status` のような絶対パスで、区切りごとの名前が英数字、`.`、`~`、`-` で始まる。Next.js では、パスがそのまま出力先のディレクトリになるので、`..` で出力先の外に出ることと、`_` で始まる非公開のディレクトリになることを防ぐ。
- OP のパスと重ならない。重なると、Fastify はサーバーの起動に失敗し、Hono と Express では OP のルートが応答して、利用者の関数が動かないためである。`/par` のようなエンドポイントのパスは、その機能を無効にしていても選べない。Next.js では、生成する `route.ts` と `page.tsx` の場所も OP のパスとして数える。
- 同じパスを 2 回書いていない。
- HTTP メソッドが `GET` か `POST`。生成した OP のルートの型（`ProviderRoute`）が、この 2 つだけを受け取るためである。

足したルートには、CORS のヘッダーを付けません。
付ける設定（`ProviderRoute` の `cors`）は、OP のエンドポイントの方針を選ぶもので、利用者のルートがどちらに当たるかを CLI は決められないためです。
関数が返す応答の `headers` に書けば、`GET` と `POST` の応答には付けられます。
プリフライト（`OPTIONS`）には 405 で応答し、関数は動きません。そのため、プリフライトが要るリクエストは、ほかのオリジンのページからは送れません。

### わかっている不具合

実装の後のレビューで、次の不具合が見つかりました。
OP のパスと重なるルートが通る不具合と、Next.js で消したルートがほかのルートの関数で応答する不具合は、直しました。
次のものは、まだ直していません。`/logout` のものは、画面に差し込めるようにしたときに加わりました。ほかは参照実装のままです。

- **ルートのファイルが残されたことに、生成のときには気づかない**：要るコードが足りないことを確かめるのは、関数を呼ぶファイル、その応答を送るファイル、`features/enabled.ts` だけです。利用者が書き換えた `custom-routes.ts` が残ると、`--update` は成功し、足したルートの名前が無いので、型検査か起動のときに失敗します。`features/enabled.ts` を書き換えていて、ルートを消したときも、`--update` は成功します。ほかのルートが残っていれば、消したルートの名前が `custom-routes.ts` から無くなるので、同じように失敗し、ルートを一度にすべて消したときは、消したパスが 500 を返します。Next.js で、足すパスに利用者の `route.ts` が既にあると、`--update` は成功しますが、そのファイルが応答し、`steps.config.ts` の関数は動きません。
- **`/logout` で応答を返すと、クライアントにログアウトが伝わらない**：`/logout` のステップは、セッションを消してから結果を返します。その後で関数が応答を返すと、OP の Cookie を消す `Set-Cookie` も、フロントチャネルログアウトの iframe も送られません。セッションはサーバーで消えているので、残った Cookie でログインはできません。ただし、`check_session_iframe` は「変わっていない」と答え続け、フロントチャネルログアウトを待つクライアントにも知らせが届きません。関数の応答をそのまま返す決まりに合わせてこの形にし、README とガイドに書きました。直すなら、`/logout` だけ、関数の応答に OP の Cookie を足します。
- **引用符を変えた `pipeline.ts` で止まる**：フォーマッターで呼び出しの引用符が二重引用符に変わると、呼び出しがあっても無いと判断し、`--update` が止まります。
- **Express で、大文字と小文字だけが違うパスが通る**：Express は大文字と小文字を区別しないので、`/Token` のルートを書いても、`/token` が応答します。
- **Next.js で、同じ名前のファイルがあると途中で止まる**：`robots.txt` というファイルがあるところに `/robots.txt` のルートを書くと、ほかのファイルを書いた後にエラーになります。

### テスト

- `packages/cli/src/__tests__/steps.test.ts` で、呼び出しが入る場所と引数、未使用の変数が残らないこと、断るルート、`--update` で止まることを確かめています。
- `packages/cli/src/__tests__/steps-runtime.test.ts` で、関数とルートを書いた Hono の OP を生成し、リクエストを送って応答を確かめています。返した値が後の関数に渡ること、`canRespond` の無い関数が応答を返すと 500 になること、ログイン、同意、ログアウトの画面の代わりに応答が返ること、`status` が数でない応答や `Response` を返すと 500 になることも確かめています。
- Express、Fastify、Next.js には、リクエストを送る自動テストがありません。`test:matrix` で型検査し、4 つのフレームワークの OP を手元で起動して、`/token`、`/authorize`、ディスカバリー、足したルートの応答を確かめました。画面については、Express、Fastify、Next.js の OP を起動し、認可リクエストからログイン、同意、認可コードまで進むことと、`/login`、`/consent`、`/device`、`/ciba` で関数の応答がそのまま届くことを確かめました。

## 検討事項

ケースはありません。
差し込んだ関数の応答をどう返すかは、次の方針のケース [`/authorize` に差し込んだ関数が応答を返したとき](../apps-changes/authorize-response-of-a-function/) で扱います。
ほかのエンドポイントでは、呼び出しが応答をそのまま返すので、OP の振る舞いとして決めることは残っていません。

## 合意

- 2026-12-24：気になる点が返された。undefined を返せば次へ進み、値を返せばそこで応答になる決まりについて。返した値を後続で使いたいこともあるので厳しい。フラグを立て、フラグが有効なときに、一定の決まりを満たせばそこで返す形にしてほしい

## 経緯

- この方針を、実装の前に計画として書き、同じ形で実装しました。
- 2026-12-24 の会話で、レビューで見つかった不具合のうち 2 つを直しました。OP のパスと重なるルートは、「アプリが動かなくなるなら直す。動作に影響がないなら許容してよい」という答えでした。Fastify が起動に失敗することを確かめたので、断るようにしました。Hono と Express は起動しますが、足したルートの関数が動かないので、相談せずに、同じように断る形にしました。ルートの名前は、並び順ではなくパスから作るようにしました。
- 同じ日の会話で、返した値を後続で使えるようにしてほしい、応答はフラグを付けたときだけ返してほしいという指摘を受け、`results` と `canRespond` を足しました。それまでは、値を返した関数がそのまま応答を返していました。
- 画面のエンドポイントにも差し込めるようにすることになり、画面のファイルにも呼び出しを入れるようにしました。Next.js には、関数の応答を送るルートを 2 つ足しました。
- その後のレビューで見つかった不具合を直しました。`status` の値が `undefined` のとき、断ったはずのリクエストが先へ進むこと。`this` を使う `run` が動かないこと。書き換えた画面のファイルが残ると、`--update` が成功しても応答が届かないこと。interface で型を付けた値や `null` を返す関数が、型検査に落ちること。
