/**
 * 対応の台帳の木を作る。台帳のディレクトリから読む（ledgerTree）か、記録の並びから作る（treeOf）。
 *
 * 台帳は三段になっている。
 *   - 対応（src/content/docs/<対応>/index.md）：何を、なぜするか。処理の流れの図（全体像）を持つ。
 *   - 実装方針（<対応>/<方針>/index.md）：対応の一部分を、どう実装するか。コードを示す。
 *   - ケース（<対応>/<方針>/<ケース>.md）：方針の中で、OP の振る舞いを一つ決めた検討事項。
 *
 * 読む順は、親のページがリンクした順である。対応は「実装方針」の節で方針を、方針は「検討事項」の節で
 * ケースを、読む順に説明しながらリンクする。サイドバー、ページの題の下の地図、前後のページへのリンクは、
 * どれもこの順に並ぶ。
 *
 * ここは astro が設定を読み込むとき（サイドバー）、Markdown を変換するとき（図）、ページを作るとき（題の下の地図と一覧）、
 * 台帳の検査と道具が読む。
 * どこからでも読めるように、Node の標準のモジュールだけを使う。front matter は YAML だが、ここでは
 * 一行に書いた欄だけを読む。この読み方が YAML と食い違わないこと（題、説明、始めた日、焦点を一行で書くこと）は、
 * scripts/lint-ledger.mjs が確かめる。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 台帳のページを置くディレクトリ。その下のディレクトリが対応である。 */
export const LEDGER_DIRECTORY = fileURLToPath(new URL('./src/content/docs', import.meta.url));

/** 対応のページで、処理の流れの図を置く見出し。 */
export const OVERVIEW_HEADING = '全体像';
/** 対応のページで、実装方針のページを読む順に並べる見出し。 */
export const PLANS_HEADING = '実装方針';
/** 実装方針とケースのページで、全体像の図のどこを扱うかを示す見出し。図はこの見出しの下に差し込まれる。 */
export const FOCUS_HEADING = 'いま見ているところ';
/** 実装方針のページで、コードを示しながら実装を説明する見出し。 */
export const IMPLEMENTATION_HEADING = '実装';
/** 実装方針のページで、ケースを読む順に並べる見出し。 */
export const CASES_HEADING = '検討事項';
/** どのページも最初に持つ二つの見出し。なぜ読むのかと、何を判断してほしいのかである。 */
export const BRIEF_HEADINGS = ['このページを読む目的', '判断してほしいこと'];

const RECORD_FILE = /\.mdx?$/;
const INDEX_FILE = /^index\.mdx?$/;
/** 全体像の図の箱の id。焦点（focus）に書く名前で、Mermaid の矢印と紛れないように英数字と下線だけにする。 */
export const NODE_ID = /^[A-Za-z][A-Za-z0-9_]*$/;

/** front matter と本文。front matter が無ければ undefined。 */
export function splitRecord(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return undefined;
  return { yaml: match[1], body: source.slice(match[0].length), bodyLine: match[0].split('\n').length };
}

/**
 * front matter の `<欄>: <値>` の行の値。引用符は外す。その行が無ければ undefined。
 * 一行に書いた値だけを読む。コメントや複数行の値は、書かれたまま返す。
 */
export function frontMatterValue(source, key) {
  const frontMatter = splitRecord(source)?.yaml ?? '';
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

/** front matter の `<欄>: [a, b]` の行の値を、文字列の並びで返す。その形の行が無ければ undefined。 */
export function frontMatterList(source, key) {
  const value = frontMatterValue(source, key);
  const list = value === undefined ? undefined : /^\[(.*)\]$/.exec(value)?.[1];
  if (list === undefined) return undefined;
  return list.split(',').map((item) => item.trim().replace(/^(['"])(.*)\1$/, '$2')).filter(Boolean);
}

/** 行がコードブロックの柵なら、その記号と、開く柵に付いた言葉（言語と title など）を返す。 */
function fenceOf(line) {
  const match = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
  return match ? { marker: match[1], info: match[2].trim() } : undefined;
}

/** 行ごとに、コードブロックの外（outside）、開く柵（open）、中身（inside）、閉じる柵（close）のどれかを返す。 */
function scanFences(lines) {
  let open;
  return lines.map((line) => {
    const fence = fenceOf(line);
    if (open === undefined) {
      if (!fence) return 'outside';
      open = fence.marker;
      return 'open';
    }
    if (fence && fence.marker[0] === open[0] && fence.marker.length >= open.length && fence.info === '') {
      open = undefined;
      return 'close';
    }
    return 'inside';
  });
}

/**
 * 本文の行ごとに、コードブロックの中かどうかを返す。柵の行も中に数える。
 * `## ` で始まる行がコードの中にあっても見出しと取り違えないために使う。
 */
export function fencedLines(lines) {
  return scanFences(lines).map((state) => state !== 'outside');
}

/** 本文の第 2 階層の見出しを、その行の位置（0 始まり）と一緒に返す。コードブロックの中は数えない。 */
export function headingsOf(body) {
  const lines = body.split('\n');
  const fenced = fencedLines(lines);
  return lines.flatMap((line, at) => {
    const heading = !fenced[at] && /^## (.+?)\s*$/.exec(line);
    return heading ? [{ text: heading[1], at }] : [];
  });
}

/** 見出しの下の行を、次の見出しの手前まで返す。見出しが無ければ undefined。at は見出しの行の位置である。 */
export function sectionOf(body, heading) {
  const lines = body.split('\n');
  const headings = headingsOf(body);
  const index = headings.findIndex(({ text }) => text === heading);
  if (index < 0) return undefined;
  const start = headings[index].at;
  const end = headings[index + 1]?.at ?? lines.length;
  return { at: start, end, lines: lines.slice(start + 1, end) };
}

/** 行の並びの中のコードブロックを返す。開く柵に付いた言葉、中身、開く柵の位置を持つ。 */
export function codeBlocksOf(lines) {
  const blocks = [];
  scanFences(lines).forEach((state, at) => {
    if (state === 'open') blocks.push({ info: fenceOf(lines[at]).info, lines: [], at });
    else if (state === 'inside') blocks.at(-1).lines.push(lines[at]);
  });
  return blocks.map(({ info, lines: code, at }) => ({ info, code: code.join('\n'), at }));
}

/** 文章がリンクした、隣のページの名前を、出てきた順に返す。`./<名前>/` と `<名前>/` の形を読む。ファイル（`./a.md`）へのリンクは数えない。 */
export function linkedPages(text) {
  const pages = [];
  for (const [, target] of text.matchAll(/\]\(\s*([^)\s]+)[^)]*\)/g)) {
    const page = /^(?:\.\/)?([^/#?.]+)\/?(?:[#?].*)?$/.exec(target)?.[1];
    if (page && !pages.includes(page)) pages.push(page);
  }
  return pages;
}

/** 対応のページの「全体像」の節にある、最初の Mermaid の図のソース。無ければ undefined。 */
export function overviewOf(source) {
  const body = splitRecord(source)?.body ?? source;
  const section = sectionOf(body, OVERVIEW_HEADING);
  if (!section) return undefined;
  return codeBlocksOf(section.lines).find(({ info }) => /^mermaid\b/.test(info))?.code;
}

/** Mermaid のフローチャートが、形（`[...]`、`(...)`、`{...}`）と一緒に書いた箱の id。 */
export function diagramNodes(mermaid) {
  const nodes = new Set();
  for (const line of mermaid.split('\n')) {
    const text = line.replace(/"[^"]*"/g, '""').trim();
    if (text.startsWith('%%') || /^(classDef|class|click|style|linkStyle|subgraph)\b/.test(text)) continue;
    for (const [, id] of text.matchAll(/(?<![A-Za-z0-9_])([A-Za-z][A-Za-z0-9_]*)\s*(?:@\{|\[|\(|\{)/g)) nodes.add(id);
  }
  return nodes;
}

/** 記録が人の何を待っているか。合意（agreement）、確認（confirmation）、実装（building）か、何も待っていなければ undefined。 */
export function waitingOf({ status, assessment, agreed }, kind) {
  if (status === 'discussing') return 'agreement';
  if (status === 'proposed' && kind === 'case' && assessment === 'needs-choice') return 'agreement';
  if (status === 'implemented') return agreed ? undefined : 'confirmation';
  if (status === 'proposed' || status === 'agreed') return 'building';
  return undefined;
}

/** ディレクトリの中の記録のファイル名を返す。 */
function recordFilesIn(directory) {
  return readdirSync(directory).filter((file) => RECORD_FILE.test(file) && statSync(join(directory, file)).isFile());
}

/** ディレクトリの中のディレクトリの名前を返す。 */
function directoriesIn(directory) {
  return readdirSync(directory).filter((name) => name !== 'node_modules' && statSync(join(directory, name)).isDirectory());
}

/** 名前を、親のページがリンクした順に並べる。リンクされていない名前は、その後に名前の順で並べる。 */
export function inReadingOrder(names, linked) {
  const rank = (name) => (linked.includes(name) ? linked.indexOf(name) : linked.length);
  return [...names].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** 見出しの下の文章がリンクしたページの名前を、出てきた順に返す。 */
export function linkedUnder(body, heading) {
  return linkedPages(sectionOf(body, heading)?.lines.join('\n') ?? '');
}

/**
 * 記録の並びから、台帳の木を作る。対応を、始めた日の新しい順に返す。対応は実装方針を、実装方針はケースを、読む順に持つ。
 * 対応は全体像の図のソース（overview）を、実装方針とケースは、その図のどの箱を扱うか（focus）を持つ。
 *
 * 記録は `{ id, title, description, status, assessment, agreed, started, focus, body }` で、id は台帳の中の位置である
 * （対応は `<対応>`、実装方針は `<対応>/<実装方針>`、ケースは `<対応>/<実装方針>/<ケース>`）。agreed は合意や確認があるかどうか、
 * body は front matter を除いた本文である。対応の無い実装方針と、実装方針の無いケースは、木に載らない。
 */
export function treeOf(records) {
  const at = (depth, parent) => records.filter(({ id }) => id.split('/').length === depth && (parent === undefined || id.startsWith(`${parent}/`)));
  const nameOf = ({ id }) => id.split('/').at(-1);
  const inOrder = (items, body, heading) => {
    const names = inReadingOrder(items.map(({ name }) => name), linkedUnder(body ?? '', heading));
    return names.map((name) => items.find((item) => item.name === name));
  };
  return at(1)
    .map((work) => {
      const plans = at(2, work.id).map((plan) => {
        const cases = at(3, plan.id).map((record) => ({
          name: nameOf(record),
          id: record.id,
          title: record.title ?? nameOf(record),
          description: record.description,
          status: record.status,
          assessment: record.assessment,
          agreed: Boolean(record.agreed),
          focus: record.focus ?? [],
        }));
        return {
          name: nameOf(plan),
          id: plan.id,
          title: plan.title ?? nameOf(plan),
          description: plan.description,
          status: plan.status,
          agreed: Boolean(plan.agreed),
          focus: plan.focus ?? [],
          cases: inOrder(cases, plan.body, CASES_HEADING),
        };
      });
      return {
        name: work.id,
        id: work.id,
        title: work.title ?? work.id,
        description: work.description,
        started: work.started ?? '',
        status: work.status,
        agreed: Boolean(work.agreed),
        overview: overviewOf(work.body ?? ''),
        plans: inOrder(plans, work.body, PLANS_HEADING),
      };
    })
    .sort((a, b) => b.started.localeCompare(a.started) || a.name.localeCompare(b.name));
}

/** 記録のファイルから、木に載せる欄を読む。 */
function readRecord(file, id) {
  const source = readFileSync(file, 'utf8');
  const parts = splitRecord(source);
  return {
    id,
    title: frontMatterValue(source, 'title'),
    description: frontMatterValue(source, 'description'),
    status: frontMatterValue(source, 'status'),
    assessment: frontMatterValue(source, 'assessment'),
    agreed: /^agreed:/m.test(parts?.yaml ?? ''),
    started: frontMatterValue(source, 'started'),
    focus: frontMatterList(source, 'focus') ?? [],
    body: parts?.body ?? '',
  };
}

/**
 * 台帳のディレクトリの記録を読んで、台帳の木を返す（treeOf）。
 * 対応は `<対応>/index.md`、実装方針は `<対応>/<実装方針>/index.md`、ケースは `<対応>/<実装方針>/<ケース>.md` である。
 */
export function ledgerTree(directory = LEDGER_DIRECTORY) {
  if (!existsSync(directory)) return [];
  const records = [];
  for (const work of directoriesIn(directory)) {
    const workDirectory = join(directory, work);
    const index = recordFilesIn(workDirectory).find((file) => INDEX_FILE.test(file));
    if (!index) continue;
    records.push(readRecord(join(workDirectory, index), work));
    for (const plan of directoriesIn(workDirectory)) {
      const planDirectory = join(workDirectory, plan);
      for (const file of recordFilesIn(planDirectory)) {
        const id = INDEX_FILE.test(file) ? `${work}/${plan}` : `${work}/${plan}/${file.replace(RECORD_FILE, '')}`;
        records.push(readRecord(join(planDirectory, file), id));
      }
    }
  }
  return treeOf(records);
}
