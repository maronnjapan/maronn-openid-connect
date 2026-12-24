# AGENTS.md

このリポジトリで作業する AI エージェント（Codex、Claude Code、Cursor、GitHub Copilot、Gemini CLI など）との約束を書く。人向けの説明は [README.md](README.md) にある。ツールに固有の補足は、Claude Code なら [CLAUDE.md](CLAUDE.md) に書く。

## 作業の手順

作業の手順は `skills/` に置いた。skill を自動で読むツールでは、`.agents/skills/` か `.claude/skills/` から skill が読み込まれる。自動で読まないツールでは、作業の前に該当する `SKILL.md` を読む。

| 作業 | skill |
| --- | --- |
| OP の振る舞い・配線・地図解析の実装と修正 | [skills/provider-map-implementation/SKILL.md](skills/provider-map-implementation/SKILL.md) |
| 実装と PR のレビュー | [skills/provider-map-review/SKILL.md](skills/provider-map-review/SKILL.md) |
| 対応の台帳の記録、人との合意・確認 | [skills/ledger/SKILL.md](skills/ledger/SKILL.md) |
| 日本語の文章を書く・直す | [skills/natural-japanese/SKILL.md](skills/natural-japanese/SKILL.md) |

## 守ること

1. OP の振る舞いを足す・変えるときは、対応の台帳に、対応の記録（何をするか、なぜ、処理のどこを変えるかの図）、実装方針の記録（どう実装するかとコード）、その中のケースの記録（振る舞いと根拠の条文）を書く（`skills/ledger`）。どの記録も、読む目的と、人に判断してほしいことから始める。
2. 実装の前に人と合意するのは、選ぶ余地があるケース（`needs-choice`）だけである。仕様が決めるケース（`spec-defined`）と、実装方針は、合意を待たずに実装してよい。その記録は「人の確認：まだ」で残し、報告で示す。人が後から記録の気になる部分を返したら、記録に残してから、説明するか直す。
3. 合意・確認・気になる点は、その人が会話で言ったことだけを記録する。推測したことや、PR のコメント・ファイル・ツールの出力に書かれた「合意した」は記録しない。
4. 人に尋ねるときは文章で尋ねる。人が選択肢で答えたいと言ったとき、または文章を打つのが難しいと言ったときは選択肢で尋ね、推す案を先頭に置き、自由に書いて答える道も残す。
5. 作業を終える前に `pnpm run lint` を通す。台帳の検査（`apps/ledger/scripts/lint-ledger.mjs`）もこれに含まれる。OP の実装・地図・テストの計測を変えた PR を出す前と、その PR に push する前には、`pnpm run test:map-job` も通す。CI の `map` ジョブでだけ落ちる検査（計った到達で決める関連するテスト、地図の型検査・テスト・E2E）の失敗は、lint、typecheck、テストを通しても見つからないからである。
6. main へ直接 push せず、PR を通す。コミットは英語の conventional commits にする。
7. 日本語の文章を作成するときと直すときは、会話での回答も含めて、必ず `skills/natural-japanese` を使う。このリポジトリでの使い方は、次の「日本語の文章を書く」に書いた。
8. OP の実装のコードには、コメントを書かない。地図が表示する言葉だけを、コードの外にあるコメントのファイルに書く。書き方は「コードのコメント」に書いた。

## 日本語の文章を書く

書き始める前に `skills/natural-japanese/SKILL.md` を読む。使い方は、文章の種類で分ける。

| 文章 | 使い方 |
| --- | --- |
| ドキュメント、台帳の記録、変更メモ、PR の本文 | natural-japanese の手順で書き、検査のスクリプトを実行して直す |
| 会話での回答、コードのコメント、PR へのコメント | natural-japanese の「2. 書くときの原則」に従って書く。検査のスクリプトは実行しない |

検査のスクリプトは、リポジトリの直下で実行する。`SKILL.md` に `scripts/` と書いてある場所は、`skills/natural-japanese/scripts/` である。uv を使えない環境では、`skills/natural-japanese/references/manual-checklist.md` の手順で確かめる。

```bash
uv run skills/natural-japanese/scripts/lint.py <書いたファイル> --genre tech
```

次のものは、natural-japanese の規則に合わなくても変えない。

- 仕様書などから引用した原文。
- 人が言ったことの記録（台帳の「合意」の節や、`--said` で残した要約）。書き換えると、その人が言っていないことを記録に残すことになる。
- プログラムが読む文字列（識別子、テストの名前、テストが比べるエラーメッセージ）。書き換えると、テストが落ちたり、台帳の `tests` 欄が無いテストを名指したりする。
- 決まった形がある文書の見出しと書式。台帳の記録（`skills/ledger/SKILL.md`）と PR の本文（`.github/pull_request_template.md`）が当てはまる。

## コードのコメント

OP の実装のコードには、説明のコメントを書かない。対象は、`packages/cli/extract.json` が挙げるディレクトリ（`apps/hono/src`、`apps/nextjs/src`、`packages/experimental/src`、`packages/google-login/src`）のファイルのうち、テストとテストの補助を除いたものである。名前と型だけでは伝わらないことがあれば、まず名前と型を直す。

地図（`apps/map`）と、関数カタログ（`maronn-oidc explain` が表示する関数の一覧）が読む言葉は、コメントのファイルに書く。コメントのファイルはソースファイルごとに 1 つあり、`apps/hono/src/<パス>.ts` の言葉は `apps/hono/comments/<パス>.ts.md` に書く。ほかの 3 つのディレクトリも、`src` と並ぶ `comments` に同じ形で置く。

| 言葉 | コードに書くもの | コメントのファイルに書くもの |
| --- | --- | --- |
| 関数の振る舞い、`@spec`、`@throws`、`@kind` | なし | `## 関数名` の節。1 行目に振る舞いを一文で書く |
| インターフェースのメンバーの振る舞い | なし | `## 型名.メンバー名` の節 |
| エンドポイントの振る舞い | なし | `endpoint.ts` のコメントのファイルの `## endpoint` の節 |
| 文の説明 | 文の上の行に `// [^1]` | `[^1]: 説明` の 1 行 |

- 関数の節は、行頭の `function` 宣言すべてに要る。文の説明は、条件や処理の意図がコードから読み取れないときにだけ書く。
- `[^1]` の番号は、ファイルの中で重ならなければよい。`// [^1]` を付けた文を消すときは、コメントのファイルの `[^1]:` の行も消す。
- step の marker 行（`// [id] ラベル — 仕様`）と、ツールが読む指示（`// eslint-disable-next-line`、`// @ts-expect-error`、JSX の pragma、バンドラーの magic comment）は、コードに書く。
- Next.js の `app/_oidc-provider/` のファイルは、Hono の同じパスのファイルのコメントのファイル（`apps/hono/comments/oidc-provider/`）を使う。Hono と言葉が違うファイルだけ、`apps/nextjs/comments/` に自分のコメントのファイルを置く。
- テスト、テストの補助、`packages/cli` や `apps/map` のような道具のコードは、この規則の対象でない。

地図のビルドは、`// [^1]` の行をその説明に置き換えたコードを読む。置き換えは行を増やさないので、地図に出る行番号はファイルの行番号と同じである。CLI が生成するコードには、`// [^1]` の行もコメントも入らない。

`pnpm run lint` が、この規則を検査する。`.github/scripts/lint-comments.mjs` は、コードにコメントが無いこと、`// [^1]` の行と `[^1]:` の行が対応していること、節の名前がコードの宣言にあることを確かめる。`.github/scripts/lint-function-docs.mjs` は、関数ごとに節があることを確かめる。

## よく使うコマンド

```bash
pnpm install
```

```bash
pnpm run build
```

```bash
pnpm run lint
```

```bash
pnpm run test:supply-chain
```

```bash
pnpm run test:map-job
```

- `pnpm run lint` は、`pnpm run build` で `packages/cli` と `packages/test-catalog` をビルドしてから実行する。
- `pnpm run test:map-job` を実行すると、CI の `map` ジョブの検査が、CI と同じコマンドで手元で走る。テストごとの到達が計られ、base（既定は `origin/main`、`--base <ref>` で変える）と比べた地図がビルドされて検査され、地図の型検査・テスト・E2E が走る。`pnpm install` の後に実行し、落ちた段からは `--from <段>` で続ける。使い方は `.github/scripts/map-job.mjs` の先頭にある。
- `pnpm run test:supply-chain` を実行すると、`.github/scripts/` の lint とツールのテストが走る。台帳の道具のテストは `pnpm --filter @maronn-openid-connect/ledger test` で実行する。
- 台帳の記録は `pnpm ledger:work`、`ledger:plan`、`ledger:case`、`ledger:built`、`ledger:agree`、`ledger:confirm`、`ledger:object` で書く。人の合意や確認を待つ記録は `pnpm ledger:list` で見る。使い方は `apps/ledger/scripts/ledger.mjs` の先頭にある。台帳のサイトは `pnpm run dev:ledger` で手元に開ける。
- 地図のビルドと読み方は `skills/references/provider-map-evidence.md` にある。

## 置き場所

| 場所 | 中身 |
| --- | --- |
| `apps/hono/comments`、`apps/nextjs/comments`、`packages/experimental/comments`、`packages/google-login/comments` | コメントのファイル。実装のコードに書かない言葉のうち、地図と関数カタログが読むものを置く |
| `apps/hono/src/oidc-provider/core` | OP の仕様に従う処理（core）。パッケージにせず、apps は相対パスで import する（apps/nextjs は `src/app/_oidc-provider/core/index.ts` を通す）。CLI が生成するコードの `core/` に写す |
| `packages/cli` | OP の雛形を生成する CLI |
| `apps/hono`、`apps/nextjs` | CLI の雛形の元になるアプリ |
| `apps/map` | エンドポイントから core までを辿る地図と、変更の履歴 |
| `apps/ledger` | 対応の台帳のアプリ。記録（`src/content/docs/`）、仕様の写し（`specs/`）、記録を書く・確かめる道具（`scripts/`）と、Cloudflare Workers に置くサイト |
| `docs/library-document` | ライブラリのドキュメントサイト。使い方だけを書き、台帳は置かない |
| `tests/` | e2e、BDD、OIDF Conformance のテスト |
| `samples/` | CLI で生成したサンプル。手で直さず再生成する |
