# 対応の台帳

OP に加えた対応ごとに、何をしたか、なぜ、どう実装したかを残し、その中のケースごとに、OP が何をするか、根拠の条文、人がいつどう合意または確認したかを残す台帳のアプリです。
記録と、記録を書く道具、記録の形を確かめる検査、記録を読むサイトを、このディレクトリにまとめています。

ライブラリのドキュメント（`docs/library-document`）とは別のアプリにしています。
ドキュメントはライブラリの使い方を書く場所で、後から RAG の元にします。
台帳は OP の振る舞いを決めた経緯の記録なので、ドキュメントに混ぜると、使い方を探す読み手と検索の結果に決定の記録が混じります。
台帳のサイトはドキュメントとは別の URL に置き、台帳を読む・使うための仕組みは、このアプリに足していきます。

記録の付け方は [skills/ledger/SKILL.md](../../skills/ledger/SKILL.md) に、欄と見出しの意味は [台帳の読み方](src/content/docs/index.mdx) にあります。

## 置き場所

| 場所 | 中身 |
| --- | --- |
| `src/content/docs/<対応>/index.md` | 対応の記録（したこと、背景、実装の計画、実装） |
| `src/content/docs/<対応>/<ケース>.md` | ケースの記録（振る舞い、根拠、比べた案、実装、確かめ方） |
| `src/content/docs/index.mdx` | 台帳の読み方と一覧。記録ではない |
| `src/content.config.ts` | 記録の欄 |
| `src/components/` | 記録のページの題の下に出す状態とケースの一覧（`PageTitle.astro`）、台帳の一覧（`LedgerList.astro`） |
| `sidebar.mjs` | 台帳のディレクトリから作るサイドバー |
| `specs/` | ケースの記録が根拠に引く仕様の写し |
| `scripts/ledger.mjs` | 記録を書く道具（`pnpm ledger:*`） |
| `scripts/lint-ledger.mjs` | 記録の形を確かめる検査（`pnpm run lint` と Claude Code の Stop hook） |
| `wrangler.jsonc` | サイトを置く Cloudflare Workers の設定 |

サイトは Astro の Starlight で作ります。
記録の id（`<対応>`、`<対応>/<ケース>`）がそのままページの URL になります。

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

サイトを手元で開きます（http://127.0.0.1:3630 ）。dev サーバーを動かしたまま対応やケースを足したときは、起動し直すとサイドバーに出ます。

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
