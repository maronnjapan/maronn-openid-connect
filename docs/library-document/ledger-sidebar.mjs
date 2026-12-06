/**
 * 対応の台帳のサイドバーを、台帳のディレクトリから作る。
 *
 * 対応（src/content/docs/ledger/<対応>/index.md）ごとに組を作り、始めた日の新しい対応を上に並べる。
 * 組の中には、対応の記録（全体と実装の計画）と、その対応のケースを並べる。
 * 対応やケースを足すたびに astro.config.mjs を書き換えなくて済むように、ここでディレクトリを読む。
 * 読むのは astro が設定を読み込むときなので、dev サーバーを動かしたまま対応やケースを足したときは、
 * dev サーバーを起動し直すとサイドバーに出る。
 *
 * 記録の front matter は YAML だが、ここでは題と始めた日の行だけを読む。
 * この読み方が YAML と食い違わないこと（題と始めた日を一行で書くこと）は、
 * .github/scripts/lint-ledger.mjs が確かめる。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LEDGER_DIRECTORY = fileURLToPath(new URL('./src/content/docs/ledger', import.meta.url));
const RECORD_FILE = /\.mdx?$/;
const WORK_FILE = /^index\.mdx?$/;

/**
 * front matter の `<欄>: <値>` の行の値。引用符は外す。その行が無ければ undefined。
 * 一行に書いた値だけを読む。コメントや複数行の値は、書かれたまま返す。
 */
export function frontMatterValue(source, key) {
  const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? '';
  const value = new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*$`, 'm').exec(frontMatter)?.[1];
  if (value === undefined) return undefined;
  if (value.startsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  if (value.length > 1 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}

/** 台帳の対応を、始めた日の新しい順に返す。それぞれ、名前、題、始めた日、ケースの名前を持つ。 */
export function ledgerWorks(directory = LEDGER_DIRECTORY) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => statSync(join(directory, name)).isDirectory())
    .flatMap((name) => {
      const files = readdirSync(join(directory, name)).filter((file) => RECORD_FILE.test(file));
      const work = files.find((file) => WORK_FILE.test(file));
      if (!work) return [];
      const source = readFileSync(join(directory, name, work), 'utf8');
      const cases = files.filter((file) => !WORK_FILE.test(file)).map((file) => file.replace(RECORD_FILE, '')).sort();
      return [{ name, title: frontMatterValue(source, 'title') ?? name, started: frontMatterValue(source, 'started') ?? '', cases }];
    })
    .sort((a, b) => b.started.localeCompare(a.started) || a.name.localeCompare(b.name));
}

/** サイドバーの「対応の台帳」に並べる組。対応ごとに一つで、対応の記録、ケースの順に並ぶ。 */
export function ledgerSidebar(directory = LEDGER_DIRECTORY) {
  return ledgerWorks(directory).map(({ name, title, cases }) => ({
    label: title,
    collapsed: true,
    items: [{ label: '全体と実装の計画', slug: `ledger/${name}` }, ...cases.map((slug) => `ledger/${name}/${slug}`)],
  }));
}
