---
title: "steps.config.ts を、import 先を読み込まずに読む"
description: 利用者が書いた steps.config.ts を、import した名前を代わりの値に置き換えて評価し、位置ごとの関数の数とルートだけを取り出す。書き換えた設定ファイルは上書きしない。
status: implemented
focus: [ config, read ]
---

## このページを読む目的

利用者が `steps.config.ts` のどの位置に関数を書いたかを、CLI がどう知るかをコードで確かめるページです。
import したファイルのコードを動かさずに読む方法と、書き換えた設定ファイルを生成し直すときの扱いが分かります。
読んだ後は、読み取った結果を使う [関数の呼び出しとルートを、生成するコードに入れる](../insert-calls-and-routes/) へ進んでください。

## 判断してほしいこと

次の点は、相談せずに決めました。確かめてください。

- 書き換えた `steps.config.ts` を、`--force` でも上書きしない形でよいか。`--force` は、`db/instance.ts` を除くほかの生成ファイルは、書き換えたものも上書きします。
- 配列やルートを、import した配列や、そのスプレッドで書くとエラーにする形でよいか。
- ステップの一覧、関数の配列、ルートを、`defineSteps({ ... })` に直接書いたものだけに限る形でよいか。`条件 ? [denyBlocked] : []` のほか、同じファイルの定数にまとめた一覧（`'/token': tokenSteps`）や、ルートを作る関数（`routes: [get('/x', run)]`）も書けません。
- 下の「わかっている不具合」を直すか。
- 書き換えた `steps.config.ts` を読むのに、Node.js 22.13 以上を求める形でよいか。

## いま見ているところ

図の「利用者が、ステップの名前ごとの関数と、足すルートを書く」と「位置ごとの関数の数とルートを取り出す」です。
手前の [値の台帳から、位置ごとに使える値の型を生成する](../value-ledger-and-types/) で、差し込める位置と、関数の引数の型が決まっています。
ここで取り出した関数の数とルートを、次の方針で、呼び出しを入れる位置を決めるのに使います。

## 実装

### 最初の steps.config.ts を書く

`generate` を実行すると、位置をステップが動く順に並べ、どの配列も空にした `steps.config.ts` が生成されます。

```ts title="steps.config.ts（生成されるコードの抜粋）"
import { defineSteps } from './step-values.js';

// ステップの名前の配列に関数を書くと、その関数はそのステップの直後に動く。
// 書いた後に `maronn-oidc generate --update` を実行すると、呼び出しが生成コードに入る。
export default defineSteps({
  '/token': {
    'parse-request': [],
    'authenticate-client': [],
```

### import 先を読み込まずに評価する

CLI は、型の注釈を除いたファイルの中身を、import した名前を代わりの値にして評価します。

```ts title="packages/cli/src/steps/config.ts（抜粋）"
function placeholder(): unknown {
  return new Proxy(function imported() {}, {
    apply: () => placeholder(),
    construct: () => placeholder() as object,
    get: (_target, key) => (key === Symbol.iterator ? fail(WRITE_DIRECTLY) : placeholder()),
  });
}

function evaluate(code: string): unknown {
  const names = parseImports(code).flatMap((declaration) => declaration.names).filter((name) => name !== '');
  const body = removeImports(code, () => true)
    .replace(/^[ \t]*import[ \t]*(['"])[^'"\n]+\1[ \t]*;?/gm, '')
    .replace(/^export default /m, 'return ');
  const values = names.map((name) => (name === 'defineSteps' ? (config: unknown) => config : placeholder()));
  return (new Function(...names, `"use strict";\n${body}`) as (...args: unknown[]) => unknown)(...values);
}
```

代わりの値は、呼び出しても、値を読んでも、代わりの値を返します。
そのため、`rateLimit({ max: 10 })` のように、import した関数を呼んで作った関数も 1 つと数えられます。
`steps.config.ts` に直接書いた式は評価します。その式から呼んだ、同じファイルの関数も動きます。
配列に並べた関数と、ルートの `run` は呼びません。
配列には、関数のほかに、応答を返せる関数を表す `{ run, canRespond: true }` も並べられます。`run` という関数と `canRespond: true` の両方が無ければ、生成が止まります。`canRespnd` のような書き間違いも、ここで見つかります。

評価した結果から取り出すのは、位置ごとの関数の数と、ルートのパスと HTTP メソッドだけです。
関数そのものは使いません。生成したコードが `steps.config.ts` を import して、関数を読みます。

`import()` で読み込む形は採りませんでした。
`steps.config.ts` の import は `.js` と書いて `.ts` のファイルを指すので、Node.js では解決できません。
解決できたとしても、import したファイルのコードが生成のときに動いてしまいます。

import した配列と、そのスプレッド（`[...list]`）は、代わりの値から数が分かりません。
数え間違えると、書いた関数が動かないので、エラーで止めます。

型の注釈は、Node.js の `stripTypeScriptTypes()` で除きます。
この関数が無い Node.js で CLI 全体が起動しなくなることを避けるため、名前付きで import せず、`node:module` から読み、無ければこのファイルを読むときだけエラーにします。

### 直接書かれていないものを断る

`steps.config.ts` は、生成のときに評価した結果で呼び出しを入れます。
`process.env.NODE_ENV === 'production' ? [denyBlocked] : []` のように書くと、生成したときに条件が成り立たなければ、関数は 0 個と数えられます。
その OP を本番で動かして条件が成り立っても、呼び出しが無いので、関数は動きません。
import したオブジェクトのスプレッド（`'/token': { ...tokenSteps }`）も、代わりの値には中身が無いので、0 個と数えられます。
どちらも、リクエストを断る関数が、だれも気づかないまま動かなくなります。

そこで、評価した結果のほかに、ファイルの書き方も確かめます。
`export default defineSteps({ ... })` の中で、ステップの一覧と、関数の配列と、ルートを、`{ }` と `[ ]` で直接書いていなければ、行番号を示して止めます。
import した配列のスプレッド（`[...list]`）は、その前の評価で止まるので、行番号は出ません。

```ts title="packages/cli/src/steps/literal.ts（抜粋）"
export function readWrittenSteps(code: string, refuse: (line: number) => never): WrittenSteps {
  const reader = new Reader(code, refuse);
  const paths: Record<string, Record<string, boolean>> = {};
  reader.call('defineSteps');
  reader.list('{', '}', () => {
    const path = reader.key();
    if (path === 'routes') {
      reader.list('[', ']', () => reader.literal('{', '}'));
      return;
    }
    const steps: Record<string, boolean> = {};
    reader.list('{', '}', () => {
      const id = reader.key();
      steps[id] = reader.isEmptyArray();
      reader.literal('[', ']');
    });
    paths[path] = steps;
  });
  reader.endCall();
  return paths;
}
```

配列の中には、同じファイルに書いた配列のスプレッドや、条件で足す関数も書けます。
`[audit, ...(条件 ? [denyBlocked] : [])]` は、`audit` があるので呼び出しが入り、OP を動かすときの配列を順に呼ぶので、条件が成り立てば `denyBlocked` も動きます。
生成のときに空になる配列は、`[]` と書いたものだけを通します。

```ts title="packages/cli/src/steps/config.ts（readStepsConfig() の抜粋）"
      if (functions.length === 0 && written[path]?.[id] !== true) {
        fail(`"${id}" of ${path} is empty while the code is generated, so its functions would never be called. List them without a condition, and test the condition inside the function`);
      }
```

配列やオブジェクトの終わりは、JavaScript の構文解析で見つけます。
閉じる括弧までの文字列を `new Function()` に渡し、式として読めれば、そこが終わりです。渡した式は実行しません。
括弧や引用符を自分で数えると、`/^https:\/\//` のような正規表現の `//` をコメントと間違えるためです。

条件で動きを変えたいときは、関数を条件なしで並べ、条件を関数の中で調べて、何も返さずに終えます。

### 書き換えた設定ファイルの扱い

`.maronn-openid-connect.json` に記録したハッシュと比べ、生成したままか、書き換えたかを見分けます。

```ts title="packages/cli/src/index.ts（抜粋）"
function editedStepsConfig(outputDir: string, framework: string, recorded: Readonly<Record<string, string>>): string | undefined {
  const path = stepsConfigPathOf(framework);
  const fullPath = join(outputDir, path);
  if (!existsSync(fullPath)) return undefined;
  const text = readFileSync(fullPath, 'utf-8');
  return Object.hasOwn(recorded, path) && recorded[path] === fileHashOf(text) ? undefined : text;
}
```

| 状態 | 動き |
| --- | --- |
| 生成したまま | ほかの生成ファイルと同じで、`--update` で新しいステップの一覧に作り直す |
| 書き換えた | `--update` でも `--force` でも上書きしない。ステップが増減していれば、足す行と消す行を最後に表示する |
| 書き換えた後で、無くなったステップに関数が残っている | エラーで止まり、何も書き込まない |
| 書き換えた後で、無くなったステップの配列が空 | 続ける。消す行として表示する |

書き換えたファイルは、利用者が書いたファイル（`db/instance.ts` と同じ `userOwned`）として扱います。
`--force` でも上書きしないのは、上書きすると、利用者が書いた関数の一覧が消えるためです。

無くなったステップに関数が残っているときに止めるのは、続けると、その関数が知らないうちに動かなくなるためです。
差し込んだ関数はリクエストを断る処理のことがあるので、動かなくなったことに気づけるようにします。

ハッシュの記録が無いときは、書き換えたものとして扱います。
書き換えたかどうかが分からないファイルを上書きしないためです。

### わかっている不具合

実装の後のレビューで、次の書き方の扱いに不具合が見つかりました。
書いた関数が数えられないまま `generate --update` が成功する不具合は、上の形で直しました。
次のものは型検査に通りますが、生成が終わらないか、生成のときにリクエストが送られるか、生成がエラーで止まります。参照実装のままで、まだ直していません。

- ファイルの先頭の階層に `setInterval()` などを書くと、`generate` は書き終えた後も終了しません。`fetch()` を書くと、生成のときにリクエストが送られます。
- import の行の後や `{ }` の中にコメントがある、`with { type: 'json' }` が付いている、1 行に import が 2 つある、`export default` のほかにも export がある、といったファイルは、読めないというエラーになります。表示される理由は、実際の原因と違います。
- import した配列を、先頭の階層で `new Set(blocked)` のように展開すると、ステップを直接書いていても、直接書くように求めるエラーになります。import した値を文字列や数として使ったとき（`${PREFIX}/help` など）も、止まります。どちらも、関数の中で使えば止まりません。

### テスト

`packages/cli/src/__tests__/steps.test.ts` の `describe('readStepsConfig')` で、無いパッケージを import した設定ファイルから関数の数を取り出せることと、読めない書き方と、直接書いていないものを断ることを確かめています。
`describe('generate --update with steps.config.ts')` で、上の表の動きを、`generate` を実行して確かめています。

## 検討事項

ケースはありません。
CLI が設定ファイルをどう読むかの方針で、OP の振る舞いは決めないためです。

## 合意

人の確認はまだです。

## 経緯

- この方針を、実装の前に計画として書き、同じ形で実装しました。
- 2026-12-24 の会話で、書いた関数が動かないまま生成が成功する不具合を直すことになりました。はじめは、ファイルに書いたステップの名前の数と、評価した結果の数を比べました。レビューで、抜けを見逃す書き方と、正しいファイルを断る書き方が見つかったので、`defineSteps({ ... })` に直接書いたかどうかを確かめる形に変えました。
