---
title: "値の台帳から、位置ごとに使える値の型を生成する"
description: 関数に渡してよい値だけを人が台帳に書き、その値がどの位置から使えるかは生成するコードを読んで決め、位置ごとの型を step-values.ts に書く。
status: implemented
focus: [ values, positions, types ]
---

## このページを読む目的

利用者の関数を差し込める位置と、そこで使える値を、CLI がどう決めるかをコードで確かめるページです。
値の一覧だけを人が書き、使える位置は生成するコードから求める形にした理由が分かります。
読んだ後は、この方針から出てきたケース [クライアント認証より前の位置に差し込んだ関数](./position-before-client-authentication/) へ進んでください。

## 判断してほしいこと

次の点は、相談せずに決めました。確かめてください。

- 関数に渡す値の一覧と、その名前でよいか（下の「関数に渡す値を台帳に書く」の表）。名前は利用者のコードに残るので、リリースの後に変えると、利用者の関数が型検査に落ちます。
- 最後に応答を返すステップの後には差し込めない形でよいか。
- 値の意味（`meaning`）が古くなっても自動では見つからず、人がレビューで確かめる形でよいか。
- 意味の説明がコードと合っていない 3 つの値（下の「わかっている不具合」）を、どう書き直すか。

## いま見ているところ

図の「関数に渡してよい値の台帳」「差し込める位置と、位置ごとに使える値を決める」「位置ごとに使える値の型」です。
手前では、これまでどおり `generate` が `apps/` の `pipeline.ts` と画面のファイルから、使わない機能のブロックを除き、`--flow` の順に並べ替えています。
ここで決めた位置と値は、次の方針 [steps.config.ts を、import 先を読み込まずに読む](../read-steps-config/) で利用者が書いた位置の検査に、その次の方針で呼び出しの引数に使います。

## 実装

### 関数に渡す値を台帳に書く

値ごとに、公開する名前、型、意味と、生成するコードの中でその値を読む式を書きます。

```ts title="packages/cli/src/steps/values.ts（抜粋）"
export interface StepValue {
  /** The name the function takes it by. It stays when the name in the code changes. */
  name: string;
  /** Its TypeScript type, of basic shapes only (no type of the provider). */
  type: string;
  /** What it is, for the person who writes the function. Printed as the JSDoc of step-values.ts. */
  meaning: string;
  /** The expression that gives it in the code: a variable a step gives, or what is read from one. It starts with the variable. */
  read: string;
}
```

| エンドポイント | 値 |
| --- | --- |
| `/authorize` | `clientId`、`redirectUri`、`scopes`、`loginHint`、`acrValues`、`hintedSubject` |
| `/token` | `grantType`、`clientId`、`clientScopes`、`scopes`、`subject`、`authTime`、`issuesRefreshToken`、`acr`、`amr` |
| `/userinfo` | `clientId`、`subject`、`scopes` |
| `/login` | `clientId`、`redirectUri`、`scopes`、`loginHint`、`acrValues`、`remainingAttempts`、`subject`、`authTime` |
| `/login/google` | `subject`、`clientId`、`redirectUri`、`scopes`、`loginHint`、`acrValues`、`authTime` |
| `/consent` | `clientId`、`redirectUri`、`scopes`、`loginHint`、`acrValues`、`subject`、`authTime`、`grantedScopes` |
| `/logout` | `outcome` |
| `/device`、`/ciba` | `outcome`、`approved` |
| `/session/check` | `isClientOrigin` |

ほかのエンドポイントの位置では、関数は値を受け取りません。
公開する名前を式と分けたので、`apps/` の中の変数の名前を変えても、利用者の関数は変わりません。
型は `string` などの基本の形だけで書きます。内部の型の名前は、差し込む人には意味が分からないためです。

`outcome` は、そのリクエストの結果の種類です。たとえば `/device` では、コードが違ったときに `invalid_user_code` になります。

署名鍵、ストア、クライアントシークレット、トークンは台帳に入れません。
画面では、パスワード、`csrf_token`、セッションの ID も入れません。
OP の外で書かれた関数に渡すと、漏れたときに OP 全体の鍵やトークンを替えることになるためです。

### 使える位置を、生成するコードから求める

値がどの位置から使えるかは、台帳に書きません。
生成する `pipeline.ts` と画面のファイルのブロックを上から読み、ブロックが作る変数を集め、台帳の式の先頭の変数ができたところから、その値を使えるようにします。

```ts title="packages/cli/src/steps/steps.ts（positionsOf() の抜粋）"
  for (const block of blocks) {
    const step = steps.find((candidate) => candidate.id === block.id);
    // Nothing runs after a step that answers the request.
    if (step === undefined || step.kind === 'respond') continue;
    const line = lineAfterStep(lines, block, block.last);
    if (line === undefined) continue;
    // A step that is not over here (this one is nested in it) has given nothing yet.
    const over = blocks.filter(
      (other) => other === block || (other.start === block.start && other.last < block.startLine && block.indent.startsWith(other.indent)),
    );
    const given = new Set(over.flatMap((other) => variablesGivenBy(lines, other)));
    const available = values.filter((value) => given.has(value.read.split('.')[0] ?? ''));
```

`variablesGivenBy()` は、ブロックと同じ字下げにある宣言と、手前の `let` への代入から、変数の名前を取り出します。
機能を外したときに CLI が残す `const <名前> = undefined;` は、値ができた場所と数えません。
数えると、値の無い位置で使えることになるためです。

ログイン画面と同意画面では、1 つの `pipeline.ts` に、画面を表示する関数（GET）とフォームを受ける関数（POST）があります。
使える値は関数ごとに求め、GET で作った変数を POST の位置では使えないようにしました。
`load-transaction` のように両方が呼ぶステップは、`steps.config.ts` では 1 つの位置にし、両方で使える値だけを渡します。
`steps.config.ts` には、GET の順と POST の順のどちらとも食い違わない順に位置を並べます。
たとえば `/login` では、POST だけが先に動かす `reject-cross-origin-post` が、`load-transaction` より上に来ます。
ほかのステップの中にあるステップ（ログインの失敗を数える `record-login-failure` など）では、外側のステップがまだ終わっていないので、外側のステップの値は使えません。

この形にしたので、使える位置は、機能の有無と `--flow` での並べ替えに自動で合います。
たとえば `issuesRefreshToken` は、`refresh-token` を外した生成には出てきません。

ステップの `meta` にある `produces`（そのステップが作る値の一覧）から求める形は採りませんでした。
`produces` は人が書くので、実際のコードと違っていても気づけないためです。
実際に、`/authorize` の `authenticate-silently` と `reuse-session` の `produces` は、作らない `session` を挙げていました。
この 2 つは、[apps の変更](../apps-changes/) で直しました。

### 位置ごとの型を step-values.ts に書く

値が増える位置ごとに interface を 1 つ書き、前の位置の interface を `extends` します。

```ts title="_oidc-provider/step-values.ts（生成されるコードの抜粋）"
/** `/token` の `parse-request` の後で使える値。 */
export interface TokenAfterParseRequest {
  /** リクエストの `grant_type`。まだ検証していない。 */
  grantType: string;
}

/** `/token` の `authenticate-client` の後で使える値。 */
export interface TokenAfterAuthenticateClient extends TokenAfterParseRequest {
  /** 認証したクライアントの ID。 */
  clientId: string;
  /** そのクライアントが要求してよいスコープ。制限がなければ undefined。 */
  clientScopes: readonly string[] | undefined;
}
```

まだ使えない値を関数が読むと、型検査で落ちます。エディターの補完にも、その位置で使える値だけが出ます。

`defineSteps()` は、`StepConfig` をそのまま受け取る関数にし、ジェネリックにしません。
ジェネリックにすると、存在しないステップの名前を書いても型検査に通るためです。

### 台帳とコードがずれていないことを確かめる

- `packages/cli/src/__tests__/steps.test.ts` の `describe('the values of each position')` で、すべての機能を有効にした Hono と Next.js の生成物について、台帳のすべての値に、作るステップが見つかることを確かめています。画面のエンドポイントについては、応答を返すステップを除くすべてのステップの後が、差し込める位置になることも確かめています。
- `packages/cli/scripts/test-matrix.mjs` で、すべての位置に、使える値をすべて読む関数を書いた生成物を型検査しています。台帳の `type` が、`read` の式の型と合わなくなると落ちます。`clientScopes` の型を `string` に変えると落ちることを、手元で確かめました。

`meaning` がコードと合っているかは、どちらの検査でも分かりません。
台帳のファイルの先頭に、値を作るコードを変えたら `meaning` を読み直すように書きました。

### わかっている不具合

実装の後のレビューで、次の値の `meaning` がコードと合わないことが分かりました。
`/token` の `acr` は直しました。「ユーザーの認証の強さ」と書いていましたが、`acrResolver` を渡していない OP では、クライアントが求めた値がそのまま入ります。
この値でリクエストを断る関数は、クライアントが `acr_values` を書くだけで通り抜けられるので、認証の強さを確かめるのには使えないと書きました。
次のものは参照実装の文のままで、まだ直していません。

- `/token` の `clientScopes`：「制限がなければ undefined」と書いていますが、`client_credentials` では、undefined のクライアントはスコープを要求できず、`invalid_scope` で断られます。
- `/authorize` の `scopes`：「クライアントが求めたスコープ」と書いていますが、`offline_access` を認めない条件では、この位置より前で除かれています。`/login`、`/login/google`、`/consent` の `scopes` には、除いてあることを書きました。
- `/token` の `grantType`：「まだ検証していない」と書いていますが、`validate-grant-type` より後の位置では、検証が済んでいます。

## 検討事項

- [クライアント認証より前の位置に差し込んだ関数](./position-before-client-authentication/) — `positionsOf()` は、最後に応答を返すステップのほかはすべて位置にするので、`authenticate-client` より前のステップの直後も位置になります。そこに差し込むことを許すかを人に尋ね、許す案 A に決まりました。

## 合意

人の確認はまだです。

## 経緯

- この方針を、実装の前に計画として書き、同じ形で実装しました。
- 2026-12-24 の会話で、`acr` の意味の説明を直すことになり、`acrResolver` を渡していないときの値を書きました。
- 同じ日の会話で、画面のエンドポイントにも差し込めるようにすることになり、画面で使える値を台帳に足し、使える値を関数ごとに求めるようにしました。
- その後のレビューで、`steps.config.ts` の並びが POST で動く順と違うこと、画面の `scopes`、`/logout` の `outcome`、`/device` の `approved` の意味の説明が正しくないことが見つかり、直しました。
