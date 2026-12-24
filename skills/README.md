# リポジトリの skills

| 用途 | skill | ファイル |
| --- | --- | --- |
| 実装・修正 | `provider-map-implementation` | [実装手順](provider-map-implementation/SKILL.md) |
| 実装・PR のレビュー | `provider-map-review` | [レビュー手順](provider-map-review/SKILL.md) |
| 対応の台帳の記録、人との合意・確認 | `ledger` | [台帳の手順](ledger/SKILL.md) |
| 日本語の文章を書く・直す | `japanese-writing` | [文章の書き方](japanese-writing/SKILL.md) |
| 日本語の文章を書く・直す（`japanese-writing` と必ず合わせて使う） | `natural-japanese` | [自然な日本語の書き方と検査](natural-japanese/SKILL.md) |

地図の根・型の経路・出力の読み方と検証コマンドは [共通資料](references/provider-map-evidence.md) にまとめた。実装、レビュー、台帳の規則の基準は、設計文書と、lint・地図の検査である。この 3 つの skill には、それらを確かめながら作業する手順を書いた。文章の書き方は、`japanese-writing` の `SKILL.md` に規則そのものを書いた。`natural-japanese` は、公開されている skill の写しである（[natural-japanese を更新する](#natural-japanese-を更新する)）。

## Codex / Claude Code から使う

次の表の `SKILL.md` は、どれも `skills/<名前>/SKILL.md` への相対シンボリックリンクである。`natural-japanese` は、`SKILL.md` からスクリプトと参照ファイルも読むので、ディレクトリごとリンクした。リンクも Git にコミットしてあるので、clone した後にファイルをコピーしたり、リンクを作ったりしなくてよい。Codex のディレクトリ名は `.agents`（複数形）である。

| skill | Codex の入口 | Claude Code の入口 |
| --- | --- | --- |
| 実装 | [.agents/skills/provider-map-implementation](../.agents/skills/provider-map-implementation/SKILL.md) | [.claude/skills/provider-map-implementation](../.claude/skills/provider-map-implementation/SKILL.md) |
| レビュー | [.agents/skills/provider-map-review](../.agents/skills/provider-map-review/SKILL.md) | [.claude/skills/provider-map-review](../.claude/skills/provider-map-review/SKILL.md) |
| 台帳 | [.agents/skills/ledger](../.agents/skills/ledger/SKILL.md) | [.claude/skills/ledger](../.claude/skills/ledger/SKILL.md) |
| 文章の書き方 | [.agents/skills/japanese-writing](../.agents/skills/japanese-writing/SKILL.md) | [.claude/skills/japanese-writing](../.claude/skills/japanese-writing/SKILL.md) |
| 自然な日本語の書き方と検査 | [.agents/skills/natural-japanese](../.agents/skills/natural-japanese/SKILL.md) | [.claude/skills/natural-japanese](../.claude/skills/natural-japanese/SKILL.md) |

クライアントはリポジトリの中で起動する。skill は、Codex では `$<名前>`（`$provider-map-implementation` など）、Claude Code では `/<名前>`（`/provider-map-implementation` など）で選べる。どのツールにも守らせたい約束は、リポジトリルートの [AGENTS.md](../AGENTS.md) に書いた（Claude Code では [CLAUDE.md](../CLAUDE.md) から読み込まれる）。実行中のセッションで一覧が更新されなければ、そのクライアントのセッションを開き直す。

skill を自動で読み込まないツールでは、「`skills/provider-map-implementation/SKILL.md` を読んで実装して」「`skills/provider-map-review/SKILL.md` を読んでレビューして」のように依頼する。レビュー用の skill では、検証に必要な一時出力は作るが、既定ではコードの修正、commit、GitHub への投稿をせず、根拠のある指摘を返す。

## 更新する

手順は `skills/<名前>/SKILL.md` を、共通の事実と読み方は `skills/references/` を編集する。`SKILL.md` を一つ編集すると、本文と `name`・`description` が、Codex と Claude Code の両方にそのまま反映される。入口には別の frontmatter や手順を置かず、ファイルを複製しない。`skills/` の下のファイルの場所やディレクトリ名を変えるときだけ、リンク先とこの表も直す。

`.claude/` と `.agents/` の下で Git に入れるのは、この 5 つの skill の入口と、台帳の検査を Stop hook に登録した `.claude/settings.json` だけである。各ツールの個人設定やほかの skill は `.gitignore` で除いている。以前の `provider-map-traceability` は、実装用とレビュー用の skill に分けたので、入口を残していない。

### natural-japanese を更新する

`skills/natural-japanese/` は、[coji/natural-japanese](https://github.com/coji/natural-japanese)（MIT ライセンス）の `skills/natural-japanese/` の写しである。置いている版は 2.0.0（コミット `840bd40`）で、`LICENSE` だけは元のリポジトリの直下から写した。更新すると中身が入れ替わるので、この中のファイルは書き換えない。このリポジトリに合わせる規則は、`japanese-writing` の `SKILL.md` に書く。

検査のスクリプトの実行には [uv](https://docs.astral.sh/uv/) が要る。初めて実行すると、形態素解析のライブラリと辞書（約 75 MB）が PyPI からダウンロードされる。

更新するときは、リポジトリの直下で次のコマンドを実行し、上に書いた版を直す。

```sh
tmp=$(mktemp -d)
git clone --depth 1 https://github.com/coji/natural-japanese "$tmp/repo"
rm -rf skills/natural-japanese
cp -R "$tmp/repo/skills/natural-japanese" skills/natural-japanese
cp "$tmp/repo/LICENSE" skills/natural-japanese/LICENSE
```
