---
'@maronn-openid-connect/cli': patch
'@maronn-openid-connect/experimental': patch
'@maronn-openid-connect/google-login': patch
---

生成するコードと、パッケージの型定義から、コメントを取り除いた。動きは変わらない。

- **生成コードの変更**：`generate` と `setup` が書くファイルに入るコメントは、ステップの印（`// [step-id] Label — Spec`）と、ツールが読む指示（`// eslint-disable-next-line` など）だけになった。関数の説明、ファイルの先頭の説明、文の説明は入らない。`--update` で生成し直すと、生成した後に変えていないファイルは、コメントの無いものに置き換わる。
- `db/stores.ts` の先頭のコメントに書いていた、書き換えるときに保つ動きは、README の「stores.ts を書き換えるときに保つ動き」に移した。
- `@maronn-openid-connect/experimental` と `@maronn-openid-connect/google-login` の型定義（`.d.ts`）に JSDoc が入らなくなった。エディターで関数にカーソルを合わせても、説明は出ない。
- `maronn-oidc explain` が表示する関数の説明と仕様の節は、これまでと同じである。
