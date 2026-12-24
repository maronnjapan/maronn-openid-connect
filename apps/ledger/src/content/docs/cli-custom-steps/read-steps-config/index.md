---
title: "steps.config.ts を、import 先を読み込まずに読む"
description: 利用者が書いた steps.config.ts を、import した名前を代わりの値に置き換えて評価し、位置ごとの関数の数とルートだけを取り出す。書き換えた設定ファイルは上書きしない。
status: proposed
focus: [config, read]
---

## このページを読む目的

利用者が `steps.config.ts` のどの位置に関数を書いたかを、CLI がどう知るかをコードで確かめるページです。
利用者のコードを動かさずに読む方法と、書き換えた設定ファイルを生成し直すときの扱いが分かります。
読んだ後は、読み取った結果を使う [関数の呼び出しとルートを、生成するコードに入れる](../insert-calls-and-routes/) へ進んでください。

## 判断してほしいこと

次の点は、相談せずに決めました。確かめてください。

- 書き換えた `steps.config.ts` を、`--force` でも上書きしない形でよいか。`--force` は、ほかの生成ファイルは書き換えたものも上書きします。
- 配列やルートを、スプレッド構文や import した配列で書くとエラーにする形でよいか。
- 書き換えた `steps.config.ts` を読むのに、Node.js 22.13 以上を求める形でよいか。

## いま見ているところ

図の「利用者が、ステップの名前ごとの関数と、足すルートを書く」と「位置ごとの関数の数とルートを取り出す」です。
手前の [値の台帳から、位置ごとに使える値の型を生成する](../value-ledger-and-types/) で、差し込める位置と、関数の引数の型が決まっています。
ここで取り出した関数の数とルートを、次の方針で、呼び出しを入れる位置を決めるのに使います。

## 実装

### 最初の steps.config.ts を書く

`generate` を実行すると、位置を動く順に並べ、どの配列も空にした `steps.config.ts` が生成されます。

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

function evaluate(text: string): unknown {
  const code = withoutTypes(text);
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
`steps.config.ts` に直接書いた式は評価しますが、関数の本体は呼びません。

評価した結果から取り出すのは、位置ごとの関数の数と、ルートのパスと HTTP メソッドだけです。
関数そのものは使いません。生成したコードが `steps.config.ts` を import して、関数を読みます。

`import()` で読み込む形は採りませんでした。
`steps.config.ts` の import は `.js` と書いて `.ts` のファイルを指すので、Node.js では解決できません。
解決できたとしても、利用者のコードが生成のときに動いてしまいます。

スプレッド構文や import した配列は、代わりの値からは中身の数が分かりません。
数え間違えると、書いた関数が動かないので、エラーで止めます。

型の注釈は、Node.js の `stripTypeScriptTypes()` で除きます。
この関数が無い Node.js で CLI 全体が起動しなくなることを避けるため、名前付きで import せず、`node:module` から読み、無ければこのファイルを読むときだけエラーにします。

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

### テスト

`packages/cli/src/__tests__/steps.test.ts` の `describe('readStepsConfig')` で、無いパッケージを import した設定ファイルから関数の数を取り出せることと、読めない書き方を断ることを確かめます。
`describe('generate --update with steps.config.ts')` で、上の表の動きを、`generate` を実行して確かめます。

## 検討事項

ケースはありません。
CLI が設定ファイルをどう読むかの方針で、OP の振る舞いは決めないためです。

## 合意

人の確認はまだです。

## 経緯

- この方針を、実装の前に計画として書きました。
