---
title: 理解を助けるツール
description: 生成される OP の処理を、図、コマンド、ブラウザのページで確かめる道具と、振る舞いを決めた経緯を読む台帳を紹介します。
---

生成される OP の処理は、コードを読むほかに、次の道具で確かめられます。
対応の台帳を除く 4 つは、OP のコードから作られます。

| 知りたいこと | 道具 |
|---|---|
| エンドポイントの間で何が渡るか、エンドポイントがどのステップに分かれるか | [`maronn-oidc graph`](#maronn-oidc-graph) |
| ステップが呼ぶ関数と、その役割 | [`maronn-oidc explain`](#maronn-oidc-explain) |
| 同じ内容をブラウザでたどる。リクエストを送って、実行された処理を順に見る | [Provider Map](#provider-map) |
| どのテストが、どのステップを確かめているか | [テストの画面](#テストの画面) |
| その振る舞いにした理由と、根拠の条文 | [対応の台帳](#対応の台帳) |

## maronn-oidc graph

生成される OP を、箱と矢印の図（Mermaid）にするコマンドです。
`generate` と同じ機能の指定を受け取りますが、コードは生成しません。

```bash
# エンドポイントの図を標準出力へ
maronn-oidc graph --enable par --enable jarm

# /token の中のステップを描き、ファイルに書く
maronn-oidc graph --detail steps --endpoint token -o token.mmd
```

`--detail steps` の箱は、生成されるコードの関数と 1 対 1 で対応します。
図の読み方は、[CLI の使い方](../guides/cli/#flow-graph-graph--flow)にあります。

## maronn-oidc explain

ステップの関数が呼ぶ関数を、core の関数までたどるコマンドです。
関数ごとに、役割、根拠になる仕様の節、投げるエラーが表示されます。
ある関数がどのステップとエンドポイントから使われているかも調べられます。

```bash
maronn-oidc explain token                             # /token のステップ
maronn-oidc explain token/authenticate-client         # ステップの関数から core までの呼び出し
maronn-oidc explain fn verifyClientSecret --callers   # 関数の役割と、呼び元
```

使い方は、[CLI の使い方](../guides/cli/#explain--provider-map)にあります。

## Provider Map

`explain` と同じ内容を、ブラウザでたどるページです。

- フレームワークと機能を切り替えると、その構成のエンドポイントの処理が、字下げした行で表示されます。呼び出しはその場で開けるので、エンドポイントから下の関数まで、1 つの画面でたどれます。
- 分岐ごとに進む側を選ぶと、その選択では実行されない行が灰色になります。
- エンドポイントや関数を、フローチャートで表示できます。
- リクエストを書き換えて実行すると、そのリクエストで OP が実行した処理が、実行した順に再生されます。動くのは、全機能を有効にした Hono の OP です。

URL は <https://maronn-oidc-map.maronn.workers.dev/> です。
ソースはリポジトリの `apps/map` にあります。

## テストの画面

Provider Map と同じサイトの `/tests/`（<https://maronn-oidc-map.maronn.workers.dev/tests/>）にあるページです。
エンドポイントとステップごとに、それを確かめるテストケースとテストのコードが並びます。
ユニットテストの無いステップも表示されます。

## 対応の台帳

OP に加えた対応ごとに、何をしたか、なぜそうしたか、どう実装したかを残した記録です。
対応の中のケースごとに、OP の振る舞い、根拠の条文、比べた案が書かれています。
使い方を説明するこのドキュメントとは別のサイトにしています。

URL は <https://maronn-oidc-ledger.maronn.workers.dev/> です。
ソースはリポジトリの `apps/ledger` にあります。
