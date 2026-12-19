---
title: "生成コードを更新する手段を足す"
description: .maronn-openid-connect.json に生成したファイルごとのハッシュを記録し、generate が、利用者が変えていないファイルだけを上書きして、変えたファイルを一覧で示せるようにする。
status: proposed
focus: [manifest, update]
---

## このページを読む目的

[対応のページ](../) の PR 4 で、生成し直すときに利用者の変更を上書きしない方法を、コードで確かめるページです。
[前の方針](../cli-generates-core/) で core が生成物に入ったので、core の修正は、生成し直すことでしか取り込めなくなりました。
この方針で、利用者が変えていないファイルだけを上書きできるようにします。

## 判断してほしいこと

- オプションの名前と、利用者が変えたファイルの扱いは、実装の前に人に尋ねます。尋ねた後に、ここへ選んだ案を書きます。

## いま見ているところ

図の「.maronn-openid-connect.json」と「生成し直す」です。
今の `generate` は、出力先に同じ名前のファイルがあると、何も書かずに止まります。
`--force` を付けると、利用者が変えたファイルも含めて、すべて上書きします。

## 実装

### 今の上書きの判定

今は、出力先にファイルがあるかどうかだけを見ています。

```ts title="packages/cli/src/index.ts（今のコード）"
function findExistingFiles(outputDir: string, files: GeneratedFile[]): string[] {
  return files
    .filter((file) => file.userOwned !== true)
    .map((file) => file.path)
    .filter((path) => existsSync(join(outputDir, path)));
}
```

`.maronn-openid-connect.json` には、CLI の版と、生成に使った入力（フレームワーク、機能、スコープ、db、`--flow` の並び）だけを記録しています。

### ハッシュを記録し、変えていないファイルだけを上書きする

`.maronn-openid-connect.json` に、生成したファイルごとのハッシュを記録します。
生成し直すときは、出力先のファイルのハッシュが記録と同じなら、利用者が変えていないファイルとして上書きします。
ハッシュが違うファイルは、利用者が変えたファイルとして一覧で示します。
`packages/cli/README.md` の「既存ファイルの上書き保護」に、core の修正を取り込む手順を書きます。

## 検討事項

ケースはありません。
生成するコードの書き方を変え、OP の振る舞いは変えないためです。
オプションの名前と、変えたファイルの扱いは、OP の振る舞いではないので、ケースにはせず、人に尋ねて選んだ案をこのページに書きます。

## 合意

人の確認はまだです。

## 経緯

- PR #327 で、この方針を計画として書きました。
