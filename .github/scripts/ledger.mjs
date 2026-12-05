/**
 * Write and update the ledger records, so a record starts with every heading
 * and a person's agreement, confirmation or objection is written the same way
 * each time, with the date and the summary of what the person said.
 *
 * Usage (from the repository root):
 *   pnpm ledger:new <area>/<case> --title <case> --assessment spec-defined|needs-choice --spec "RFC 6749 §4.1.2" [--spec ...]
 *   pnpm ledger:built <record>
 *   pnpm ledger:agree <record> --how individual|bulk --where chat|board --said <summary> [--chose <option>] [--built] [--on YYYY-MM-DD]
 *   pnpm ledger:confirm <record>... | --unconfirmed  --how individual|bulk --where chat|board --said <summary> [--on YYYY-MM-DD]
 *   pnpm ledger:object <record> --said <summary> [--on YYYY-MM-DD]
 *
 * A record is named by its path, or by <area>/<case> under the ledger. Run
 * agree, confirm and object only for what a person said; --said keeps it.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ASSESSMENTS, LEDGER_ROOT } from './lint-ledger.mjs';

const require = createRequire(new URL('../../packages/test-catalog/package.json', import.meta.url));
const { parseDocument } = require('yaml');
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const WAYS = { individual: '個別に', bulk: 'まとめて' };
const PLACES = { chat: '会話で', board: '合意ボードで' };
const NOT_YET = ['まだ合意していません', '人の確認はまだです'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_ZONE = 'Asia/Tokyo';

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
    if (key === 'built' || key === 'unconfirmed') {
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

/** The source of a new record, with every heading and TODO where a person or Claude must write. */
export function newRecord({ title, assessment, specs }) {
  if (!title) throw new Error('--title names the case, such as 認可コードが 2 回使われたとき');
  if (!ASSESSMENTS.includes(assessment)) throw new Error(`--assessment is one of ${ASSESSMENTS.join(', ')}`);
  if (specs.length === 0) throw new Error('--spec names a section the case rests on, such as "RFC 6749 §4.1.2"');
  const choice = assessment === 'needs-choice';
  const quotes = specs.map((spec) => `> TODO: ${spec} の条文を、仕様の写しから一字一句そのまま引く。\n>\n> — ${spec}`).join('\n\n');
  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    'status: proposed',
    `assessment: ${assessment}`,
    'specs:',
    ...specs.map((spec) => `  - ${spec}`),
    '---',
    '',
    '## したこと',
    '',
    'TODO: OP がすることを書く。合意の前は、提案として書く。',
    '',
    '## 根拠',
    '',
    quotes,
    '',
    choice ? 'TODO: 仕様のどこに選ぶ余地があるかを書く。' : 'TODO: 仕様が決めていて選ぶ余地がない理由を書く。',
    '',
    ...(choice ? ['## 比べた案', '', '- **案 A（推奨）**：TODO', '- **案 B**：TODO', ''] : []),
    '## 確かめ方',
    '',
    'TODO: 振る舞いを確かめるテストと、OIDF Conformance Suite の検査を書く。',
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
  return { document: parseDocument(match[1]), body: source.slice(match[0].length) };
}

/** The source of a record from its front matter document and body. */
function close(document, body) {
  return `---\n${document.toString({ lineWidth: 0 }).trimEnd()}\n---\n${body.startsWith('\n') ? '' : '\n'}${body}`;
}

/** A body with a line added to the end of a section, and the "not yet" line of the section dropped. */
export function appendToSection(body, heading, line) {
  const lines = body.split('\n');
  const start = lines.findIndex((text) => text.trim() === `## ${heading}`);
  if (start < 0) throw new Error(`The record has no ## ${heading}`);
  let end = start + 1;
  while (end < lines.length && !lines[end].startsWith('## ')) end += 1;
  const content = lines.slice(start + 1, end).filter((text) => !NOT_YET.some((notYet) => text.startsWith(notYet)));
  while (content.length > 0 && !content[0].trim()) content.shift();
  while (content.length > 0 && !content.at(-1).trim()) content.pop();
  if (content.length > 0 && !content.at(-1).startsWith('- ')) content.push('');
  content.push(line);
  const rest = lines.slice(end);
  return [...lines.slice(0, start + 1), '', ...content, ...(rest.length > 0 ? ['', ...rest] : [''])].join('\n');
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

/** A record marked implemented: agreed cases, and spec-defined cases built before anyone agreed. */
export function markBuilt(source) {
  const { document, body } = open(source);
  const status = document.get('status');
  const assessment = document.get('assessment');
  if (status === 'implemented') throw new Error('The record is implemented already');
  if (status !== 'agreed' && assessment !== 'spec-defined') {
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

/** The file of a record named by its path or by <area>/<case>. */
function recordFile(root, name) {
  const candidates = [name, `${name}.md`, join(LEDGER_ROOT, name), join(LEDGER_ROOT, `${name}.md`)];
  const found = candidates.map((candidate) => join(root, candidate)).find((path) => existsSync(path) && statSync(path).isFile());
  if (!found) throw new Error(`No record ${name} (looked under ${LEDGER_ROOT})`);
  return found;
}

/** The records nobody has confirmed yet: implemented, without an agreement. */
function unconfirmedFiles(root) {
  const directory = join(root, LEDGER_ROOT);
  const walk = (path) => readdirSync(path).sort().flatMap((entry) => {
    const child = join(path, entry);
    if (statSync(child).isDirectory()) return walk(child);
    return dirname(child) !== directory && /\.md$/.test(entry) ? [child] : [];
  });
  return walk(directory).filter((file) => {
    const { document } = open(readFileSync(file, 'utf8'));
    return document.get('status') === 'implemented' && !document.has('agreed');
  });
}

/** Run a command against the repository; returns the lines to print. */
export function run(command, argv, root = REPOSITORY_ROOT) {
  const { options, positional } = parseArguments(argv);
  const rel = (file) => relative(root, file).split('\\').join('/');
  if (command === 'new') {
    const [name] = positional;
    if (!name || name.split('/').length !== 2) throw new Error('Name the record <area>/<case>, such as token/authorization-code-used-twice');
    const file = join(root, LEDGER_ROOT, `${name.replace(/\.md$/, '')}.md`);
    if (existsSync(file)) throw new Error(`${rel(file)} exists already`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, newRecord({ title: options.title, assessment: options.assessment, specs: options.spec }));
    const area = name.split('/')[0];
    const sidebar = readFileSync(join(root, 'docs/library-document/astro.config.mjs'), 'utf8');
    const listed = sidebar.includes(`directory: 'ledger/${area}'`);
    return [`Wrote ${rel(file)}. Fill in every TODO.`, ...(listed ? [] : [`Add the area to the sidebar in docs/library-document/astro.config.mjs: { label: '<場面>', items: [{ autogenerate: { directory: 'ledger/${area}' } }] }`])];
  }
  const update = { built: (source) => markBuilt(source), agree: (source) => markAgreed(source, options), confirm: (source) => markConfirmed(source, options), object: (source) => markObjected(source, options) }[command];
  if (!update) throw new Error('The command is one of new, built, agree, confirm, object');
  const files = command === 'confirm' && options.unconfirmed ? unconfirmedFiles(root) : positional.map((name) => recordFile(root, name));
  if (files.length === 0) throw new Error(command === 'confirm' && options.unconfirmed ? 'No record waits for confirmation' : 'Name at least one record');
  const updated = files.map((file) => [file, update(readFileSync(file, 'utf8'))]);
  for (const [file, source] of updated) writeFileSync(file, source);
  return updated.map(([file]) => `Updated ${rel(file)}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    for (const line of run(process.argv[2], process.argv.slice(3))) console.log(line);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
