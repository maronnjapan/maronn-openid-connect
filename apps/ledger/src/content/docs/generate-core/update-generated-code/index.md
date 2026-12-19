---
title: "生成コードを更新する手段を足す"
description: .maronn-openid-connect.json に生成するファイルごとのハッシュを記録し、generate --update で、利用者が変えていないファイルだけを上書きして、変えたファイルを残して一覧で示す。
status: implemented
focus: [ manifest, update ]
prs: [ 329 ]
---

## このページを読む目的

[対応のページ](../) の PR 4 で、生成し直すときに利用者の変更を上書きしない方法を、コードで確かめるページです。
[前の方針](../cli-generates-core/) で core が生成物に入ったので、core の修正は、生成し直すことでしか取り込めなくなりました。
この方針で、利用者が変えていないファイルだけを上書きできるようにします。

## 判断してほしいこと

オプションの名前と、利用者が変えたファイルの扱いを、2026-12-19 の会話で人に尋ねました。
人は「後方互換性であれば考慮は不要。後方互換の話とは関係なく利用者が変更したファイルの扱いは上書きせずに一覧で示すことが望ましい。」と答えました。
変えたファイルは、上書きせずに残し、一覧で示します。
次のことは、答えに無かったので、この形にしました。確かめてください。

- オプションの名前を `--update` にした形でよいか。名前への答えはまだありません。
- 新しい版が生成しなくなったファイルには触れない形でよいか。消さず、一覧にも出しません。後方互換の扱いなので、考えないことにしました。
- ハッシュの記録が無いファイルを、生成する内容と違えば、変えたものとして残す形でよいか。変えたかどうかが分からないファイルを上書きしないためです。この扱いのための手順や案内は足していません。
- 改行を LF にそろえてから比べる形でよいか。Windows で `core.autocrlf` を使うと改行が CRLF になり、すべてのファイルが変えたものに見えるためです。
- 残したファイルにも、新しい版が生成する内容のハッシュを記録する形でよいか。残したファイルは、新しい版と同じ内容になるまで、次の `--update` でも残ります。

## いま見ているところ

図の「.maronn-openid-connect.json」と「生成し直す」です。
これまでの `generate` は、出力先に同じ名前のファイルがあると、何も書かずに止まりました。
`--force` を付けると、利用者が変えたファイルも含めて、すべて上書きしました。

## 実装

### ハッシュを記録する

`.maronn-openid-connect.json` に `files` を足し、生成するファイルごとの SHA-256 を、出力先からのパスをキーにして記録します。
パスの順に並べるので、同じ入力からは同じマニフェストになります。
利用者が書く `db/instance.ts` は、CLI が上書きしないので記録しません。

```ts title="packages/cli/src/file-hashes.ts"
export function fileHashOf(content: string | Uint8Array): string {
  const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);
  // latin1 maps each byte to one character and back, so only the CR before an LF goes.
  const lf = Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
  return createHash('sha256').update(lf).digest('hex');
}

export function fileHashesOf(files: readonly GeneratedFile[]): Record<string, string> {
  const hashes: Record<string, string> = {};
  const owned = files.filter((file) => file.userOwned !== true);
  for (const file of [...owned].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    hashes[file.path] = fileHashOf(file.content);
  }
  return hashes;
}
```

ハッシュは、改行を LF にそろえてから計算します。
生成したコードの改行は LF なので、変えていないファイルなら `sha256sum` の出力と一致します。
`buildManifestFile()` は、`--fapi2` が設定を書き換えた後のファイルから、ハッシュを計算します。

### 上書きするファイルを決める

`--update` を付けると、生成するファイルごとに、出力先のファイルをどう扱うかを決めます。

```ts title="packages/cli/src/update.ts"
export function planUpdate(
  outputDir: string,
  files: readonly GeneratedFile[],
  recorded: Readonly<Record<string, string>>,
): PlannedUpdate[] {
  return files.map((file): PlannedUpdate => {
    const fullPath = join(outputDir, file.path);
    if (!existsSync(fullPath)) return { file, action: 'create' };
    if (file.userOwned === true) return { file, action: 'keep-yours' };
    const onDisk = fileHashOf(readFileSync(fullPath));
    if (onDisk === fileHashOf(file.content)) return { file, action: 'unchanged' };
    if (Object.hasOwn(recorded, file.path) && recorded[file.path] === onDisk) return { file, action: 'overwrite' };
    return { file, action: 'keep-changed' };
  });
}
```

| 出力先のファイル | 扱い |
| --- | --- |
| 無い | 作る（`create`） |
| 生成する内容と同じ | 書かない（`unchanged`） |
| 記録したハッシュと同じ | 利用者が変えていないので上書きする（`overwrite`） |
| 記録したハッシュと違う、または記録が無い | 利用者が変えたものとして残し、一覧で示す（`keep-changed`） |
| `db/instance.ts` | これまでどおり残す（`keep-yours`） |

`readRecordedHashes()` は、前の生成が記録したハッシュを読みます。
マニフェストが無いとき、JSON として読めないとき、`files` が無いときは、記録が無いものとして扱います。

### 書いて、変えたファイルを示す

```ts title="packages/cli/src/index.ts（抜粋）"
function writeUpdate(outputDir: string, update: readonly PlannedUpdate[], manifest: GeneratedFile): void {
  for (const { file, action } of update) {
    if (action === 'create' || action === 'overwrite') {
      writeFileOf(outputDir, file);
      console.log(`  ${action === 'create' ? 'Created' : 'Updated'}: ${file.path}`);
    } else if (action === 'keep-yours') {
      console.log(`  Kept: ${file.path} ${USER_OWNED_NOTE}`);
    }
  }
  // ...マニフェストを書き、作った数、上書きした数、そのままの数を示す
  const changed = update.filter((entry) => entry.action === 'keep-changed');
  if (changed.length === 0) return;
  console.log(`\n${changed.length} file(s) you changed were not overwritten:`);
  for (const { file } of changed) console.log(`  ${file.path}`);
  console.log('To see what this version generates for them, generate into another directory with -o <dir> and compare.');
  console.log('To take the generated version of one of them, delete it and run --update again.');
}
```

マニフェストは、これまでどおり毎回書き直します。
残したファイルにも、新しい版が生成する内容のハッシュを記録します。
`--update` を付けたときは、出力先に同じ名前のファイルがあっても止まりません。
`--dry-run` と一緒に使うと、何も書かずに、作る、上書きする、残すファイルを表示します。
`--force` と一緒に使うと、何も書かずに止まります。
`--force` は利用者が変えたファイルも上書きするので、`--update` と食い違います。

出力先に同じ名前のファイルがあって止まるときの案内にも、`--update` を足しました。

```text
Re-run with --update to overwrite only the files you have not changed since they were
generated, with --force to overwrite them all, or use -o <dir> to generate into a new directory.
```

### ドキュメント

`packages/cli/README.md` に「生成し直して修正を取り込む（--update）」を、ドキュメントサイトの CLI のガイドに「Updating Generated Code」を足しました。
core のガイドの「core を変えるとき」と、DPoP のガイドの「方針を変える」は、`--force` で生成し直す案内から、`--update` で生成し直す案内に替えました。

### テスト

`packages/cli/src/__tests__/cli.test.ts` の `describe('--update')` で、`--enable dpop` を足して生成し直し、次のことを確かめます。

- 利用者が変えていないファイルは新しい版になり、変えたファイルだけが残って一覧に出る
- マニフェストは、残したファイルも含めて新しい版のハッシュになり、次の `--update` でもそのファイルは残る。消すと新しい版のファイルが作られる
- ハッシュの記録が無いと、生成する内容と違う 7 つのファイルが残る
- 改行が CRLF になっただけのファイルは上書きされる
- `--dry-run` では何も書かずに予定を示し、`--force` と一緒には使えない

`describe('the hashes in the manifest')` で、記録したハッシュが、4 つのフレームワークのすべてのファイルの SHA-256 と一致し、`db/instance.ts` を含まないことを確かめます。

## 検討事項

ケースはありません。
生成するコードの書き方を変え、OP の振る舞いは変えないためです。
オプションの名前と、変えたファイルの扱いは、OP の振る舞いではないので、ケースにはせず、人に尋ねて選んだ案をこのページに書きました。

## 合意

人の確認はまだです。

## 経緯

- PR #327 で、この方針を計画として書きました。
- PR #329 で、`.maronn-openid-connect.json` に生成したファイルごとのハッシュを記録し、`generate --update` で、利用者が変えていないファイルだけを上書きして、変えたファイルを残して一覧で示すようにしました。
