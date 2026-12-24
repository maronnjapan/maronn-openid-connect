---
title: AI に読ませる
description: このドキュメントを AI に読ませるための、Markdown の URL と目次のファイルを説明します。
---

このドキュメントは、AI が読みやすいように、HTML のほかに Markdown でも公開しています。

| URL | 中身 |
|---|---|
| [`llms.txt`](../llms.txt) | 目次。全ページの題、説明、Markdown の URL が並びます |
| [`llms-full.txt`](../llms-full.txt) | 全ページを 1 つにつないだ Markdown |
| 各ページの URL の末尾の `/` を `.md` に替えた URL | そのページの Markdown |

たとえば、このページの Markdown は [`ai.md`](../ai.md) にあります。

## 渡し方

- 必要なページを AI に選ばせるときは、`llms.txt` の URL を渡します。
- ページが決まっているときは、そのページの `.md` の URL を渡します。
- 全体を一度に読ませるときは、`llms-full.txt` を渡します。

HTML の各ページの `<head>` には、同じページの Markdown を指す `<link rel="alternate" type="text/markdown">` を入れています。
Markdown の中のリンクは、ほかのページの `.md` の URL を指します。

## エンドポイントのページ

[エンドポイントの一覧](../endpoints/)と各エンドポイントのページは、ステップのファイルが持つ定義から、ドキュメントをビルドするたびに作っています。
ページの内容は、その版の CLI が生成するコードと一致します。

## 生成されたコードを読ませる

生成されたコードは、core も含めて利用者のプロジェクトにあるので、AI にそのまま読ませられます。
全体の構成を先に渡したいときは、次のコマンドで、エンドポイント、ステップ、関数とその呼び出しを 1 つの JSON に書き出せます。

```bash
maronn-oidc explain hono --format json -o map.json
```
