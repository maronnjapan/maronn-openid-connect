@AGENTS.md

## Claude Code だけのこと

- skill は `/provider-map-implementation`、`/provider-map-review`、`/ledger`、`/japanese-writing`、`/natural-japanese` で選べる。入口の `.claude/skills/<名前>/SKILL.md` は、`skills/<名前>/SKILL.md` へのリンクである（`natural-japanese` は、ディレクトリごとリンクしている）。
- 止まる前に、`.claude/settings.json` の Stop hook で `node apps/ledger/scripts/lint-ledger.mjs --hook` が実行される。台帳の記録が検査に落ちると、直すよう差し戻される。直さずにもう一度止まろうとしたときは止まり、違反が人に示される。`pnpm install` の前は検査されない。
- 選択肢で尋ねるときは AskUserQuestion を使う。1 回に 4 問まで、1 問に 2〜4 案を出せ、自由に書く「Other」が自動で付く。推す案を先頭に置き、ラベルの末尾に「(推奨)」を付ける。5 案以上あるときは、問いを分けるか、案をまとめる。
- 個人の設定は `.claude/settings.local.json` に、個人の指示は `~/.claude/CLAUDE.md` に書く。
