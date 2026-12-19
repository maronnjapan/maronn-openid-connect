/**
 * Write and update the ledger records, so a work, its plans and their cases
 * start with every heading, and a person's agreement, confirmation or
 * objection is written the same way each time, with the date and the summary
 * of what the person said.
 *
 * Usage (from the repository root, whose package.json runs this file):
 *   pnpm ledger:work <work> --title <what the work does> [--on YYYY-MM-DD]
 *   pnpm ledger:plan <work>/<plan> --title <what the plan implements>
 *   pnpm ledger:case <work>/<plan>/<case> --title <case> --assessment spec-defined|needs-choice --spec "RFC 6749 §4.1.2" [--spec ...]
 *   pnpm ledger:built <record>...
 *   pnpm ledger:agree <record> --how individual|bulk --where chat|board --said <summary> [--chose <option>] [--built] [--on YYYY-MM-DD]
 *   pnpm ledger:confirm <record>... [--all] | --unconfirmed  --how individual|bulk --where chat|board --said <summary> [--on YYYY-MM-DD]
 *   pnpm ledger:object <record> --said <summary> [--on YYYY-MM-DD]
 *   pnpm ledger:list [<work>...]
 *
 * A work (対応) is the frame: what is done and why, with a diagram of the flow
 * it touches. A plan (実装方針) is one part of the work: how it is
 * implemented, with the code. A case (ケース) is one thing the OP does that
 * had to be decided within a plan. A record is a work, named <work>, a plan,
 * named <work>/<plan>, or a case, named <work>/<plan>/<case>; its path names
 * it too. Run agree, confirm and object only for what a person said; --said
 * keeps it.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseDocument } from 'yaml';
import {
  BRIEF_HEADINGS,
  CASES_HEADING,
  FOCUS_HEADING,
  IMPLEMENTATION_HEADING,
  OVERVIEW_HEADING,
  PLANS_HEADING,
  inReadingOrder,
  linkedUnder,
  sectionOf,
  splitRecord,
} from '../tree.mjs';
import { ASSESSMENTS, LEDGER_ROOT, NAME, WHAT_IT_DECIDES, WHY_QUOTED, placeOf, recordName } from './lint-ledger.mjs';

/** The root of the repository, which the paths of the records and the printed paths start from. */
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const WAYS = { individual: '個別に', bulk: 'まとめて' };
const PLACES = { chat: '会話で', board: '合意ボードで' };
const NOT_YET = ['まだ合意していません', '人の確認はまだです'];
const FLAGS = ['built', 'unconfirmed', 'all'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_ZONE = 'Asia/Tokyo';
const INDEX_FILE = 'index.md';
const [PURPOSE_HEADING, ASK_HEADING] = BRIEF_HEADINGS;

/** Today in the time zone the ledger is kept in, YYYY-MM-DD. */
export function today(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE }).format(now);
}

/** The options and positional arguments of a command line. */
export function parseArguments(argv) {
  const options = { spec: [] };
  const positional = [];
  for (let at = 0; at < argv.length; at += 1) {
    const argument = argv[at];
    if (!argument.startsWith('--')) {
      positional.push(argument);
      continue;
    }
    const key = argument.slice(2);
    if (FLAGS.includes(key)) {
      options[key] = true;
      continue;
    }
    const value = argv[at + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`--${key} needs a value`);
    if (key === 'spec') options.spec.push(value);
    else options[key] = value;
    at += 1;
  }
  return { options, positional };
}

/** The two sections every page starts with: why to read it, and what it asks the reader to judge. */
function brief(purpose, ask) {
  return [`## ${PURPOSE_HEADING}`, '', `TODO: ${purpose}`, '', `## ${ASK_HEADING}`, '', `- TODO: ${ask}`, ''];
}

/** The source of a new work, with every heading and TODO where Claude must write. */
export function newWork({ title, started }) {
  if (!title) throw new Error('--title says what the work does, such as リクエストオブジェクトの response_mode を使う');
  if (!DATE.test(started ?? '')) throw new Error('--on is the day the work started, YYYY-MM-DD');
  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    'description: TODO この対応が何をするかを、一文で書く。',
    'status: proposed',
    `started: ${started}`,
    '---',
    '',
    ...brief(
      'このページを読むと何が分かり、読んだ後にどのページへ進めばよいかを書く。対応の全体（何を、なぜ、処理のどこを変えるか）をつかむためのページである。',
      '人に判断してほしいことを、問いの形で書く（例：この対応の範囲でよいか、しないと決めたことに異論はないか）。判断が残っていなければ、そのことと、いつどう決まったかを書く。',
    ),
    `## ${OVERVIEW_HEADING}`,
    '',
    'TODO: この対応が触れる処理の流れを、下の図に描く。箱には id を付け（`merge["..."]`）、この対応が変える箱には `:::changed` を付ける。実装方針とケースのページは、front matter の focus にこの id を書いて、同じ図の上で自分が扱う箱を示す。',
    '',
    '```mermaid',
    'flowchart TD',
    '  before["TODO: 手前の処理"] --> target["TODO: この対応が変える処理"]:::changed',
    '  target --> after["TODO: 後に続く処理"]',
    '```',
    '',
    'TODO: 図の読み方を書く。流れを上から順に説明し、この対応が変える箱がどれで、変えない箱がなぜ変わらないかを書く。',
    '',
    '## したこと',
    '',
    'TODO: 大枠で何をするかを書く。実装したら、したこととして書き直す。',
    '',
    '## 背景',
    '',
    'TODO: なぜするかを書く。きっかけ、関わる仕様、いま困っていること。仕様の定めに触れるときは、言い換えだけで済ませず、条文の原文を引用し、最後の行を `— RFC 6749 §4.1.2` で閉じる。',
    '',
    `## ${PLANS_HEADING}`,
    '',
    'TODO: 実装をどういう部分に分けたかと、その分け方の理由を書く。下に、実装方針のページを読む順に並べる（`pnpm ledger:plan` が項目を足す）。ページごとに、何を決めるページか、前のページの何を受けて始まるかを書く。しないと決めたことも、理由と一緒に書く。',
    '',
    '## 合意',
    '',
    '人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。',
    '',
    '## 経緯',
    '',
    '- TODO: この対応の PR と、そこでしたことを書く。',
    '',
  ].join('\n');
}

/** The source of a new plan, with every heading and TODO where Claude must write. */
export function newPlan({ title }) {
  if (!title) throw new Error('--title says what the plan implements, such as core がリクエストオブジェクトの値で上書きする');
  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    'description: TODO この実装方針が、何をどう実装するかを、一文で書く。',
    'status: proposed',
    'focus: [TODO]',
    '---',
    '',
    ...brief(
      'このページを読むと何が分かるかを書く。対応のうちのどの部分を、どう実装するか（したか）を、コードで確かめるためのページである。',
      '人に判断してほしいことを、問いの形で書く（例：この形の実装でよいか、採らなかった形のほうがよくないか）。子のケースで判断することは、そのケースへ案内する。',
    ),
    `## ${FOCUS_HEADING}`,
    '',
    'TODO: 上の図で色が付いた箱（front matter の focus に書いた箱）が何をするところかを書く。その手前で何が済んでいて、このページの後に何が続くかを、前後のページの内容を一文で説明しながらつなぐ。',
    '',
    `## ${IMPLEMENTATION_HEADING}`,
    '',
    'TODO: どう実装するかを、手順の順に書く。手順ごとに `###` の見出しを立て、変えるコードを示し、その形を選んだ理由と、比べて採らなかった形を書く。コードブロックには、ファイルの場所を title に書く。',
    '',
    '```ts title="TODO: apps/hono/src/oidc-provider/core/<ファイル>.ts"',
    '```',
    '',
    `## ${CASES_HEADING}`,
    '',
    'TODO: この方針の中で、OP の振る舞いを決める必要があったところ（ケース）を並べる（`pnpm ledger:case` が項目を足す）。ケースごとに、実装のどの部分から出てきた検討かと、どう決めたかを書く。無ければ、無い理由を書く。',
    '',
    '## 合意',
    '',
    '人の確認はまだです。',
    '',
    '## 経緯',
    '',
    '- TODO: この方針を実装した PR と、そこでしたことを書く。',
    '',
  ].join('\n');
}

/** The source of a new case, with every heading and TODO where a person or Claude must write. */
export function newCase({ title, assessment, specs }) {
  if (!title) throw new Error('--title names the case, such as 認可コードが 2 回使われたとき');
  if (!ASSESSMENTS.includes(assessment)) throw new Error(`--assessment is one of ${ASSESSMENTS.join(', ')}`);
  if (specs.length === 0) throw new Error('--spec names a section the case rests on, such as "RFC 6749 §4.1.2"');
  const choice = assessment === 'needs-choice';
  const quotes = specs.flatMap((spec) => [
    `${WHY_QUOTED}：TODO 実装のどの部分を決めるために、${spec} を読むのかを書く。`,
    '',
    `> TODO: ${spec} の条文を、仕様の写しから一字一句そのまま引く。文の途中で切らず、文の全体を引く。`,
    '>',
    `> — ${spec}`,
    '',
    `${WHAT_IT_DECIDES}：TODO この条文から実装の何が決まり、何が決まらないかを書く。`,
    '',
  ]);
  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    'description: TODO どういうときに、OP の何を決めるケースかを、一文で書く。',
    'status: proposed',
    `assessment: ${assessment}`,
    'specs:',
    ...specs.map((spec) => `  - ${spec}`),
    'focus: [TODO]',
    '---',
    '',
    ...brief(
      'このページを読むと何が分かるかを書く。OP の振る舞いを一つ、なぜそう決めたか（決めたいか）を、仕様の条文から辿るためのページである。',
      choice
        ? 'どの案にするかを選んでほしい、と問いの形で書く。合意した後は、選んだ案と、残っている判断（あれば）を書く。'
        : '「仕様が決めていて選ぶ余地がない」という見立てが正しいかを確かめてほしい、と問いの形で書く。',
    ),
    `## ${FOCUS_HEADING}`,
    '',
    'TODO: 上の図で色が付いた箱の中の、どの判断を扱うかを書く。親の実装方針のページのどのコードから出てきた検討かを、そのコードが何をするかを一文で説明しながらつなぐ。関わるほかのケースがあれば、何が違うかを書いてリンクする。',
    '',
    '## したこと',
    '',
    'TODO: OP がすることを書く。合意の前は、提案として書く。',
    '',
    '## 根拠',
    '',
    'TODO: 何を実装していて、それを実装するために何を決める必要があるかを書く。決めることの一つずつについて、それを定めている条文を下に引く。',
    '',
    ...quotes,
    choice ? 'TODO: 引いた条文を合わせて読むと、どこに選ぶ余地が残るかを書く。' : 'TODO: 引いた条文を合わせて読むと、なぜ選ぶ余地がないかを書く。',
    '',
    ...(choice ? ['## 比べた案', '', '- **案 A（推奨）**：TODO', '- **案 B**：TODO', ''] : []),
    '## 確かめ方',
    '',
    'TODO: 振る舞いを確かめるテストと、OIDF Conformance Suite の検査を書く。テストごとに、何を確かめるかを書く。',
    '',
    '## 合意',
    '',
    choice ? 'まだ合意していません。' : '人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。',
    '',
    '## 経緯',
    '',
    '- TODO: この記録を足した PR と、そこでしたことを書く。',
    '',
  ].join('\n');
}

/** The front matter document and body of a record. */
function open(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) throw new Error('The record has no front matter');
  return { document: parseDocument(match[1]), body: source.slice(match[0].length), head: match[0] };
}

/** The source of a record from its front matter document and body. */
function close(document, body) {
  return `---\n${document.toString({ lineWidth: 0 }).trimEnd()}\n---\n${body.startsWith('\n') ? '' : '\n'}${body}`;
}

/** A body with a line added to the end of a section, and the lines of the section that start with one of `drop` dropped. */
export function appendToSection(body, heading, line, drop = NOT_YET) {
  const lines = body.split('\n');
  const section = sectionOf(body, heading);
  if (!section) throw new Error(`The record has no ## ${heading}`);
  const content = section.lines.filter((text) => !drop.some((dropped) => text.startsWith(dropped)));
  while (content.length > 0 && !content[0].trim()) content.shift();
  while (content.length > 0 && !content.at(-1).trim()) content.pop();
  if (content.length > 0 && !content.at(-1).startsWith('- ')) content.push('');
  content.push(line);
  const rest = lines.slice(section.end);
  return [...lines.slice(0, section.at + 1), '', ...content, ...(rest.length > 0 ? ['', ...rest] : [''])].join('\n');
}

/** A work whose ## 実装方針 gains an item for a new plan: a link to the plan, and a TODO to say what it decides. */
export function linkPlan(source, { name, title }) {
  const { head, body } = open(source);
  return head + appendToSection(body, PLANS_HEADING, `- TODO: [${title}](./${name}/) が何を決めるページか、前のページの何を受けて始まるかを書く。`, []);
}

/** A plan whose ## 検討事項 gains an item for a new case: a link to the case, and a TODO to say where it came up. */
export function linkCase(source, { name, title }) {
  const { head, body } = open(source);
  return head + appendToSection(body, CASES_HEADING, `- TODO: [${title}](./${name}/) が、実装のどの部分から出てきた検討で、どう決めたかを書く。`, []);
}

/** The date of an option, or today. */
function dateOf(options) {
  const on = options.on ?? today();
  if (!DATE.test(on)) throw new Error('--on is a date, YYYY-MM-DD');
  return on;
}

/** The way and place of an agreement, checked. */
function wayAndPlace(options) {
  if (!(options.how in WAYS)) throw new Error(`--how is one of ${Object.keys(WAYS).join(', ')}`);
  if (!(options.where in PLACES)) throw new Error(`--where is one of ${Object.keys(PLACES).join(', ')}`);
  if (!options.said?.trim()) throw new Error('--said keeps what the person said, in short');
  return { how: options.how, where: options.where, said: options.said.trim() };
}

/** A record marked implemented: an agreed one, or a work, a plan or a spec-defined case built before anyone agreed. */
export function markBuilt(source, kind = 'case') {
  const { document, body } = open(source);
  const status = document.get('status');
  if (status === 'implemented') throw new Error('The record is implemented already');
  if (status !== 'agreed' && kind === 'case' && document.get('assessment') !== 'spec-defined') {
    throw new Error('A case that needs a choice is built only once agreed: run ledger:agree first');
  }
  document.set('status', 'implemented');
  if (status !== 'agreed') document.delete('agreed');
  return close(document, body);
}

/** A record a person agreed to: agreed before building, or after with --built. */
export function markAgreed(source, options) {
  const { document, body } = open(source);
  const status = document.get('status');
  if (status !== 'proposed' && status !== 'discussing') throw new Error(`A ${status} record is not waiting for agreement`);
  const { how, where, said } = wayAndPlace(options);
  const choice = document.get('assessment') === 'needs-choice';
  if (choice && !options.chose?.trim()) throw new Error('--chose names the option the person chose');
  const on = dateOf(options);
  const timing = options.built ? 'after' : 'before';
  const agreed = { on, how, where, timing, ...(choice ? { chose: options.chose.trim() } : {}) };
  document.set('status', options.built ? 'implemented' : 'agreed');
  document.set('agreed', document.createNode(agreed, { flow: true }));
  const chose = choice ? `「${agreed.chose}」で` : '';
  const when = options.built ? '実装の後に、' : '';
  return close(document, appendToSection(body, '合意', `- ${on}：${when}${PLACES[where]}${WAYS[how]}${chose}合意した。${said}`));
}

/** A record built before anyone agreed, which a person has now read and confirmed. */
export function markConfirmed(source, options) {
  const { document, body } = open(source);
  if (document.get('status') !== 'implemented' || document.has('agreed')) {
    throw new Error('Only an implemented record nobody has confirmed yet can be confirmed');
  }
  const { how, where, said } = wayAndPlace(options);
  const on = dateOf(options);
  document.set('agreed', document.createNode({ on, how, where, timing: 'after' }, { flow: true }));
  return close(document, appendToSection(body, '合意', `- ${on}：実装の後に、${PLACES[where]}${WAYS[how]}確認した。${said}`));
}

/** A record a person objected to or asked about: back to discussing, with no agreement. */
export function markObjected(source, options) {
  const { document, body } = open(source);
  if (!options.said?.trim()) throw new Error('--said keeps what the person said, in short');
  const on = dateOf(options);
  document.set('status', 'discussing');
  document.delete('agreed');
  return close(document, appendToSection(body, '合意', `- ${on}：気になる点が返された。${options.said.trim()}`));
}

/** The files of the ledger of a repository: where its records are, and what each one is. */
function ledgerOf(root) {
  const directory = join(root, LEDGER_ROOT);
  const rel = (file) => relative(root, file).split('\\').join('/');
  const place = (file) => placeOf(rel(file));
  const markdownIn = (path) => readdirSync(path).sort().filter((entry) => /\.md$/.test(entry) && statSync(join(path, entry)).isFile());
  const directoriesIn = (path) => readdirSync(path).sort().filter((entry) => statSync(join(path, entry)).isDirectory());
  /** The names a record links under a heading, in the order to read them: the plans of a work, the cases of a plan. */
  const linkedIn = (file, heading) => linkedUnder(splitRecord(readFileSync(file, 'utf8'))?.body ?? '', heading);
  /** The files of a plan: the plan, then its cases in the order the plan links them. */
  const planFiles = (path) => {
    const files = markdownIn(path);
    if (!files.includes(INDEX_FILE)) return [];
    const cases = files.filter((file) => file !== INDEX_FILE).map((file) => file.replace(/\.md$/, ''));
    const ordered = inReadingOrder(cases, linkedIn(join(path, INDEX_FILE), CASES_HEADING));
    return [INDEX_FILE, ...ordered.map((name) => `${name}.md`)].map((file) => join(path, file));
  };
  /** The files of a work: the work, then each plan with its cases, in the order the work links the plans. */
  const workFiles = (path) => {
    const index = join(path, INDEX_FILE);
    if (!existsSync(index)) return [];
    const plans = inReadingOrder(directoriesIn(path), linkedIn(index, PLANS_HEADING));
    return [index, ...plans.flatMap((plan) => planFiles(join(path, plan)))];
  };
  return {
    rel,
    place,
    /** The name of a record file as the commands take it. */
    name: (file) => recordName(place(file)),
    kind: (file) => place(file)?.kind,
    /** Every record of the ledger. */
    files: () => (existsSync(directory) ? directoriesIn(directory).flatMap((work) => workFiles(join(directory, work))) : []),
    /** The records under a record: the plans and cases of a work, or the cases of a plan. */
    under: (file) => {
      const kind = place(file)?.kind;
      if (kind === 'work') return workFiles(dirname(file)).slice(1);
      return kind === 'plan' ? planFiles(dirname(file)).slice(1) : [];
    },
    /** The file of a record named by its path, by <work>, by <work>/<plan> or by <work>/<plan>/<case>. */
    file: (name) => {
      const candidates = [name, `${name}.md`, join(name, INDEX_FILE)].flatMap((candidate) => [candidate, join(LEDGER_ROOT, candidate)]);
      const found = candidates.map((candidate) => join(root, candidate)).find((path) => existsSync(path) && statSync(path).isFile());
      if (!found || !place(found)) throw new Error(`No record ${name} (looked under ${LEDGER_ROOT})`);
      return found;
    },
  };
}

/** The front matter fields of a record file. */
function fieldsOf(file) {
  return open(readFileSync(file, 'utf8')).document.toJS() ?? {};
}

/** Whether nobody has confirmed a record yet: implemented, without an agreement. */
function isUnconfirmed(file) {
  const { status, agreed } = fieldsOf(file);
  return status === 'implemented' && agreed === undefined;
}

/** In a few words, how a record stands, and what it waits for when it waits. */
export function standing({ status, assessment, agreed }, kind) {
  const chose = agreed?.chose ? `, ${agreed.chose}` : '';
  if (status === 'implemented') {
    if (!agreed) return { text: 'implemented, waits for confirmation', waits: 'confirmation' };
    const how = agreed.timing === 'before' ? 'agreed before it was built' : assessment === 'needs-choice' ? 'agreed after it was built' : 'confirmed after it was built';
    return { text: `implemented, ${how} on ${agreed.on}${chose}` };
  }
  if (status === 'agreed') return { text: `agreed on ${agreed?.on}${chose}, not built yet`, waits: 'building' };
  if (status === 'discussing') return { text: 'discussing, a concern waits for an answer', waits: 'agreement' };
  if (kind === 'case' && assessment === 'needs-choice') return { text: 'proposed, waits for agreement', waits: 'agreement' };
  return { text: kind === 'case' ? 'proposed, not built yet' : 'planned, not built yet', waits: 'building' };
}

/** The lines that list the works, the newest first, with their plans and cases, and what waits for a person. */
function listing(root, names) {
  const ledger = ledgerOf(root);
  const works = ledger.files().filter((file) => ledger.kind(file) === 'work').map((file) => ({ name: ledger.name(file), file, fields: fieldsOf(file) }));
  for (const name of names) {
    if (!works.some((work) => work.name === name)) throw new Error(`No work ${name} (looked under ${LEDGER_ROOT})`);
  }
  const listed = works
    .filter(({ name }) => names.length === 0 || names.includes(name))
    .sort((a, b) => String(b.fields.started).localeCompare(String(a.fields.started)) || a.name.localeCompare(b.name));
  const waiting = { agreement: [], confirmation: [], building: [] };
  const lines = [];
  for (const { name, file, fields } of listed) {
    const work = standing(fields, 'work');
    if (work.waits) waiting[work.waits].push(name);
    lines.push(`${name}: ${fields.title} (${fields.started}) — ${work.text}`);
    for (const below of ledger.under(file)) {
      const kind = ledger.kind(below);
      const belowName = ledger.name(below);
      const belowFields = fieldsOf(below);
      const state = standing(belowFields, kind);
      if (state.waits) waiting[state.waits].push(belowName);
      lines.push(kind === 'plan' ? `  ${belowName}: ${belowFields.title} — ${state.text}` : `    ${belowName}: ${belowFields.title} — ${belowFields.assessment}, ${state.text}`);
    }
  }
  if (lines.length === 0) return ['The ledger has no work yet.'];
  return [
    ...lines,
    '',
    `Waits for a person to agree (${waiting.agreement.length}): ${waiting.agreement.join(', ') || 'none'}`,
    `Waits for a person to confirm (${waiting.confirmation.length}): ${waiting.confirmation.join(', ') || 'none'}`,
    `Waits to be built (${waiting.building.length}): ${waiting.building.join(', ') || 'none'}`,
  ];
}

/** The names of a record under a work, split and checked: `count` words joined by slashes. */
function namesOf(argument, count, example) {
  const names = (argument ?? '').replace(/(\/index)?\.md$/, '').split('/');
  if (names.length !== count || names.some((name) => !NAME.test(name) || name === 'index')) {
    throw new Error(`Name the ${count === 2 ? 'plan <work>/<plan>' : 'case <work>/<plan>/<case>'}, such as ${example}`);
  }
  return names;
}

/** Run a command against the repository; returns the lines to print. */
export function run(command, argv, root = REPOSITORY_ROOT) {
  const { options, positional } = parseArguments(argv);
  const ledger = ledgerOf(root);
  const { rel } = ledger;
  if (command === 'work') {
    const [name] = positional;
    if (!name || !NAME.test(name)) throw new Error('Name the work in lower-case words joined by hyphens, such as request-object-response-mode');
    const file = join(root, LEDGER_ROOT, name, INDEX_FILE);
    if (existsSync(file)) throw new Error(`${rel(file)} exists already`);
    const source = newWork({ title: options.title, started: dateOf(options) });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
    return [`Wrote ${rel(file)}. Fill in every TODO, and add the plans of the work with ledger:plan.`];
  }
  if (command === 'plan') {
    const [work, name] = namesOf(positional[0], 2, 'request-object-response-mode/merge-in-core');
    const workFile = join(root, LEDGER_ROOT, work, INDEX_FILE);
    if (!existsSync(workFile)) throw new Error(`No work ${work}: start it with pnpm ledger:work ${work} --title <what the work does>`);
    const file = join(root, LEDGER_ROOT, work, name, INDEX_FILE);
    if (existsSync(file)) throw new Error(`${rel(file)} exists already`);
    const source = newPlan({ title: options.title });
    const linked = linkPlan(readFileSync(workFile, 'utf8'), { name, title: options.title });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
    writeFileSync(workFile, linked);
    return [`Wrote ${rel(file)}. Fill in every TODO, and add the cases of the plan with ledger:case.`, `Added the plan to ## ${PLANS_HEADING} of ${rel(workFile)}. Say there what it decides and how it follows the plan before.`];
  }
  if (command === 'case') {
    const [work, plan, name] = namesOf(positional[0], 3, 'request-object-response-mode/merge-in-core/response-mode-in-request-object');
    const planFile = join(root, LEDGER_ROOT, work, plan, INDEX_FILE);
    if (!existsSync(planFile)) throw new Error(`No plan ${work}/${plan}: start it with pnpm ledger:plan ${work}/${plan} --title <what the plan implements>`);
    const file = join(root, LEDGER_ROOT, work, plan, `${name}.md`);
    if (existsSync(file)) throw new Error(`${rel(file)} exists already`);
    const source = newCase({ title: options.title, assessment: options.assessment, specs: options.spec });
    const linked = linkCase(readFileSync(planFile, 'utf8'), { name, title: options.title });
    writeFileSync(file, source);
    writeFileSync(planFile, linked);
    return [`Wrote ${rel(file)}. Fill in every TODO.`, `Added the case to ## ${CASES_HEADING} of ${rel(planFile)}. Say there where in the implementation it came up.`];
  }
  if (command === 'list') return listing(root, positional);
  const update = {
    built: (source, kind) => markBuilt(source, kind),
    agree: (source) => markAgreed(source, options),
    confirm: (source) => markConfirmed(source, options),
    object: (source) => markObjected(source, options),
  }[command];
  if (!update) throw new Error('The command is one of work, plan, case, built, agree, confirm, object, list');
  let files = positional.map((name) => ledger.file(name));
  if (command === 'confirm' && options.unconfirmed) {
    files = ledger.files().filter(isUnconfirmed);
    if (files.length === 0) throw new Error('No record waits for confirmation');
  } else if (command === 'confirm' && options.all) {
    // A person who read a record and everything under it confirms what is still unconfirmed of them.
    files = [...new Set(files.flatMap((file) => [file, ...ledger.under(file)]))].filter(isUnconfirmed);
    if (files.length === 0) throw new Error('No record named waits for confirmation');
  }
  if (files.length === 0) throw new Error('Name at least one record');
  const updated = files.map((file) => [file, update(readFileSync(file, 'utf8'), ledger.kind(file))]);
  for (const [file, source] of updated) writeFileSync(file, source);
  const lines = updated.map(([file]) => `Updated ${rel(file)}.`);
  if (command !== 'built') return lines;
  // A work or a plan is built once everything under it is: say which of its plans and cases still wait to be built.
  const unbuilt = [...new Set(updated.flatMap(([file]) => ledger.under(file)))]
    .filter((file) => standing(fieldsOf(file), ledger.kind(file)).waits === 'building')
    .map((file) => `The ${ledger.kind(file)} ${ledger.name(file)} is not built yet: run pnpm ledger:built ${ledger.name(file)} once it is.`);
  return [...lines, ...unbuilt];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    for (const line of run(process.argv[2], process.argv.slice(3))) console.log(line);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
