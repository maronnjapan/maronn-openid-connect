# 対応の台帳

OP に加えた対応ごとに、何をしたか、なぜ、どう実装したかを残し、その中のケースごとに、OP が何をするか、根拠の条文、人がいつどう合意または確認したかを残す台帳のアプリです。
記録は、対応、実装方針、ケースの三段になっていて、上の段から読めば、全体から細部へ進めます。
記録と、記録を書く道具、記録の形を確かめる検査、記録を読むサイトを、このディレクトリにまとめています。

ライブラリのドキュメント（`docs/library-document`）とは別のアプリにしています。
ドキュメントはライブラリの使い方を書く場所で、後から RAG の元にします。
台帳は OP の振る舞いを決めた経緯の記録なので、ドキュメントに混ぜると、使い方を探す読み手と検索の結果に決定の記録が混じります。
台帳のサイトはドキュメントとは別の URL に置き、台帳を読む・使うための仕組みは、このアプリに足していきます。

記録の付け方は [skills/ledger/SKILL.md](../../skills/ledger/SKILL.md) に、欄と見出しの意味は [台帳の読み方](src/content/docs/index.mdx) にあります。

## 置き場所

| 場所 | 中身 |
| --- | --- |
| `src/content/docs/<対応>/index.md` | 対応の記録（処理の流れの図、したこと、背景、実装方針の並び） |
| `src/content/docs/<対応>/<方針>/index.md` | 実装方針の記録（対応の一部分をどう実装するかと、そのコード） |
| `src/content/docs/<対応>/<方針>/<ケース>.md` | ケースの記録（振る舞い、根拠、比べた案、確かめ方） |
| `src/content/docs/index.mdx` | 台帳の読み方と一覧。記録ではない |
| `src/content.config.ts` | 記録の欄 |
| `src/components/` | 記録のページの題の下に出す状態と対応の地図（`PageTitle.astro`）、台帳の一覧（`LedgerList.astro`） |
| `tree.mjs` | 台帳のディレクトリを読んで、対応、実装方針、ケースを読む順に並べた木を作る。サイト、道具、検査が使う |
| `sidebar.mjs` | 台帳の木から作るサイドバー |
| `ledger-markdown.mjs` | 記録の Markdown を変換するプラグイン。Mermaid の図を描ける形にし、実装方針とケースのページに対応の図を差し込んで、扱う箱に色を付ける。条文の引用の出典を、原文のページへのリンクにする |
| `src/scripts/diagrams.ts` | ブラウザで Mermaid の図を描く |
| `src/styles/ledger.css` | 図、最初の二つの節の枠、条文の引用の出典、サイドバーのケースの行の見た目 |
| `specs/` | 記録が引く仕様の写し |
| `specs.mjs` | 記録で書く仕様の名前から、写しのファイルと原文のページを引く一覧。検査とサイトが使う |
| `scripts/ledger.mjs` | 記録を書く道具（`pnpm ledger:*`） |
| `scripts/lint-ledger.mjs` | 記録の形を確かめる検査（`pnpm run lint` と Claude Code の Stop hook） |
| `wrangler.jsonc` | サイトを置く Cloudflare Workers の設定 |

サイトは Astro の Starlight で作ります。
記録の id（`<対応>`、`<対応>/<方針>`、`<対応>/<方針>/<ケース>`）がそのままページの URL になります。

## ページの作り

読む人が、どのページでも「なぜ読むのか」「何を判断するのか」「全体のどこの話か」を掴めるように、サイトは記録に次を足します。

- **読む目的と判断の枠**：どの記録も「このページを読む目的」と「判断してほしいこと」から始まります。サイトは、この二つの節を一つの枠で囲みます。
- **現在地の図**：対応のページは「全体像」に、処理の流れの図を Mermaid で一つ持ちます。実装方針とケースのページでは、「いま見ているところ」の下に同じ図を差し込み、front matter の `focus` に書いた箱に色を付けます。対応のページの図では、箱を選ぶと、その箱を扱う実装方針のページへ移ります。
- **対応の地図**：ページの題の下に、その対応のページを読む順に並べ、いまのページに印を付けます。その上に、状態、計画から人の確認までの段階、次に人がすることを出します。
- **読む順**：対応は「実装方針」の節で実装方針を、実装方針は「検討事項」の節でケースを、読む順にリンクします。サイドバー、対応の地図、ページの下の「前へ」「次へ」、`pnpm ledger:list` は、この順に並びます。

記録は一文ごとに改行して書けます。プラグインが、日本語の文と文の間の改行を空白にしないようにします。

## コマンド

どれもリポジトリのルートで実行します。

記録を書く・状態を見るコマンドです。使い方は `scripts/ledger.mjs` の先頭にあります。

```bash
pnpm ledger:list
```

記録の形を確かめます（`pnpm run lint` にも含まれます）。

```bash
node apps/ledger/scripts/lint-ledger.mjs
```

道具のテストです（`pnpm run test:ci` にも含まれます）。

```bash
pnpm --filter @maronn-openid-connect/ledger test
```

サイトを手元で開きます（http://127.0.0.1:3630 ）。dev サーバーを動かしたまま記録を足したときは、起動し直すとサイドバーに出ます。対応の図や `focus` を直したときも、起動し直すと、その対応の下のページの図に出ます。

```bash
pnpm run dev:ledger
```

サイトを `apps/ledger/dist` にビルドします。

```bash
pnpm run build:ledger
```

ビルドした `dist/` を、本番と同じ Workers のランタイムで動かします（http://127.0.0.1:8788 ）。

```bash
pnpm --filter @maronn-openid-connect/ledger worker:dev
```

## デプロイ

Ledger ワークフロー（`.github/workflows/ledger.yml`）が、Cloudflare Workers の Worker `maronn-oidc-ledger` に置きます。
ページは静的アセットだけで、Worker のスクリプトは持ちません。

- main への push：本番（`https://maronn-oidc-ledger.<サブドメイン>.workers.dev`）へデプロイします。
- PR：台帳をビルドし、その PR の Worker Preview `pr-<番号>` を作って、URL を PR にコメントします。人は、マージの前に記録をページで読めます。Preview を作れないときは、PR ごとの Worker `maronn-oidc-ledger-pr-<番号>` に置きます。PR を閉じると消します。
- 地図と同じリポジトリのシークレット `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を使います。無いとき（fork からの PR など）は、ビルドだけをします。
- リポジトリ変数 `MAP_URL` があれば、台帳のサイドバーに地図へのリンクが出ます。
- ドキュメントのサイドバーに台帳へのリンクを出すには、リポジトリ変数 `LEDGER_URL` に台帳の URL を入れます（Deploy Docs が読みます）。

手元から置くときは、`wrangler login` の後に、次を実行します。

```bash
pnpm --filter @maronn-openid-connect/ledger deploy
```
