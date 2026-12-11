/**
 * Write and update the ledger records, so a work and its cases start with
 * every heading, and a person's agreement, confirmation or objection is
 * written the same way each time, with the date and the summary of what the
 * person said.
 *
 * Usage (from the repository root, whose package.json runs this file):
 *   pnpm ledger:work <work> --title <what the work does> [--on YYYY-MM-DD]
 *   pnpm ledger:case <work>/<case> --title <case> --assessment spec-defined|needs-choice --spec "RFC 6749 §4.1.2" [--spec ...]
 *   pnpm ledger:built <record>...
 *   pnpm ledger:agree <record> --how individual|bulk --where chat|board --said <summary> [--chose <option>] [--built] [--on YYYY-MM-DD]
 *   pnpm ledger:confirm <record>... [--cases] | --unconfirmed  --how individual|bulk --where chat|board --said <summary> [--on YYYY-MM-DD]
 *   pnpm ledger:object <record> --said <summary> [--on YYYY-MM-DD]
 *   pnpm ledger:list [<work>...]
 *
 * A work (対応) is the frame: what is done, why, and the plan of how it is
 * implemented. A case (ケース) is one thing the OP does within the work. A
 * record is a work, named <work>, or a case, named <work>/<case>; its path
 * names it too. Run agree, confirm and object only for what a person said;
 * --said keeps it.
 *
 * A record also says, under ## 実装, what was built to do it: the files by
 * their paths from the root of the repository, the functions as `name()`,
 * the steps, the settings and the stored data. A new record starts with
 * まだ実装していません。 there. built, and agree --built, refuse a record
 * whose ## 実装 still says so or names no file: write the section first.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseDocument } from 'yaml';
import { ASSESSMENTS, IMPLEMENTATION_HEADING, LEDGER_ROOT, NAME, NOT_IMPLEMENTED, PLAN_HEADING, saysWhatWasBuilt } from './lint-ledger.mjs';

/** The root of the repository, which the paths of the records and the printed paths start from. */
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const WAYS = { individual: '個別に', bulk: 'まとめて' };
const PLACES = { chat: '会話で', board: '合意ボードで' };
const NOT_YET = ['まだ合意していません', '人の確認はまだです'];
const FLAGS = ['built', 'unconfirmed', 'cases'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_ZONE = 'Asia/Tokyo';
const WORK_FILE = 'index.md';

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

/** The source of a new work, with every heading, a TODO where Claude must write, and ## 実装 not written yet. */
export function newWork({ title, started }) {
  if (!title) throw new Error('--title says what the work does, such as リクエストオブジェクトの response_mode を使う');
  if (!DATE.test(started ?? '')) throw new Error('--on is the day the work started, YYYY-MM-DD');
  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    'status: proposed',
    `started: ${started}`,
    '---',
    '',
    '## したこと',
    '',
    'TODO: 大枠で何をするかを書く。実装したら、したこととして書き直す。',
    '',
    '## 背景',
    '',
    'TODO: なぜするかを書く。きっかけ、関わる仕様、いま困っていること。',
    '',
    `## ${PLAN_HEADING}`,
    '',
    'TODO: どのような実装を行うか、具体的にどう実装するかを、項目ごとに書く。項目には、変える場所、やり方、その形を選んだ理由を書く。ケースがある項目はその記録へリンクし、しないと決めたことも項目にする。',
    '',
    `## ${IMPLEMENTATION_HEADING}`,
    '',
    NOT_IMPLEMENTED,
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

/** The source of a new case, with every heading, a TODO where a person or Claude must write, and ## 実装 not written yet. */
export function newCase({ title, assessment, specs }) {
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
    `## ${IMPLEMENTATION_HEADING}`,
    '',
    NOT_IMPLEMENTED,
    '',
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
  return { document: parseDocument(match[1]), body: source.slice(match[0].length), head: match[0] };
}

/** The source of a record from its front matter document and body. */
function close(document, body) {
  return `---\n${document.toString({ lineWidth: 0 }).trimEnd()}\n---\n${body.startsWith('\n') ? '' : '\n'}${body}`;
}

/** A body with a line added to the end of a section, and the lines of the section that start with one of `drop` dropped. */
export function appendToSection(body, heading, line, drop = NOT_YET) {
  const lines = body.split('\n');
  const start = lines.findIndex((text) => text.trim() === `## ${heading}`);
  if (start < 0) throw new Error(`The record has no ## ${heading}`);
  let end = start + 1;
  while (end < lines.length && !lines[end].startsWith('## ')) end += 1;
  const content = lines.slice(start + 1, end).filter((text) => !drop.some((dropped) => text.startsWith(dropped)));
  while (content.length > 0 && !content[0].trim()) content.shift();
  while (content.length > 0 && !content.at(-1).trim()) content.pop();
  if (content.length > 0 && !content.at(-1).startsWith('- ')) content.push('');
  content.push(line);
  const rest = lines.slice(end);
  return [...lines.slice(0, start + 1), '', ...content, ...(rest.length > 0 ? ['', ...rest] : [''])].join('\n');
}

/** A work whose plan gains an item for a new case: a link to the case, and a TODO to say how it is implemented. */
export function planCase(source, { name, title }) {
  const { head, body } = open(source);
  return head + appendToSection(body, PLAN_HEADING, `- TODO: [${title}](./${name}/) をどう実装するかを書く。`, []);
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

/** Refuse a record that does not say under ## 実装 what was built: a record is marked built only with that written. */
function requireImplementation(body) {
  if (saysWhatWasBuilt(body)) return;
  throw new Error(
    `Say under ## ${IMPLEMENTATION_HEADING} what was built, in place of "${NOT_IMPLEMENTED}", before the record is marked built: ` +
      'name each file by its path from the root of the repository in backticks, each function as `name()`, and the steps, settings and stored data',
  );
}

/**
 * A record marked implemented: an agreed one, or a work or a spec-defined case built before anyone agreed.
 * Its ## 実装 says what was built already.
 */
export function markBuilt(source, kind = 'case') {
  const { document, body } = open(source);
  const status = document.get('status');
  if (status === 'implemented') throw new Error('The record is implemented already');
  if (status !== 'agreed' && kind === 'case' && document.get('assessment') !== 'spec-defined') {
    throw new Error('A case that needs a choice is built only once agreed: run ledger:agree first');
  }
  requireImplementation(body);
  document.set('status', 'implemented');
  if (status !== 'agreed') document.delete('agreed');
  return close(document, body);
}

/** A record a person agreed to: agreed before building, or after with --built, when its ## 実装 says what was built. */
export function markAgreed(source, options) {
  const { document, body } = open(source);
  const status = document.get('status');
  if (status !== 'proposed' && status !== 'discussing') throw new Error(`A ${status} record is not waiting for agreement`);
  const { how, where, said } = wayAndPlace(options);
  const choice = document.get('assessment') === 'needs-choice';
  if (choice && !options.chose?.trim()) throw new Error('--chose names the option the person chose');
  if (options.built) requireImplementation(body);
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

/** Whether a file is the record of a work or of a case. */
function kindOf(file) {
  return basename(file) === WORK_FILE ? 'work' : 'case';
}

/** The file of a record named by its path, by <work> or by <work>/<case>. */
function recordFile(root, name) {
  const candidates = [name, `${name}.md`, join(name, WORK_FILE)].flatMap((candidate) => [candidate, join(LEDGER_ROOT, candidate)]);
  const found = candidates.map((candidate) => join(root, candidate)).find((path) => existsSync(path) && statSync(path).isFile());
  if (!found) throw new Error(`No record ${name} (looked under ${LEDGER_ROOT})`);
  return found;
}

/** The files of the cases beside the record of a work. */
function caseFiles(workFile) {
  const directory = dirname(workFile);
  return readdirSync(directory).sort().filter((entry) => /\.md$/.test(entry) && entry !== WORK_FILE).map((entry) => join(directory, entry));
}

/** The files of the records of the ledger: every work, and every case beside one. */
function recordFiles(root) {
  const directory = join(root, LEDGER_ROOT);
  if (!existsSync(directory)) return [];
  return readdirSync(directory).sort().flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? readdirSync(path).sort().filter((file) => /\.md$/.test(file)).map((file) => join(path, file)) : [];
  });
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
  return { text: kind === 'work' ? 'planned, not built yet' : 'proposed, not built yet', waits: 'building' };
}

/** The lines that list the works, the newest first, with their cases, and what waits for a person. */
function listing(root, names) {
  const works = recordFiles(root).filter((file) => kindOf(file) === 'work').map((file) => ({ name: basename(dirname(file)), file, fields: fieldsOf(file) }));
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
    for (const caseFile of caseFiles(file)) {
      const caseName = `${name}/${basename(caseFile, '.md')}`;
      const caseFields = fieldsOf(caseFile);
      const state = standing(caseFields, 'case');
      if (state.waits) waiting[state.waits].push(caseName);
      lines.push(`  ${caseName}: ${caseFields.title} — ${caseFields.assessment}, ${state.text}`);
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

/** Run a command against the repository; returns the lines to print. */
export function run(command, argv, root = REPOSITORY_ROOT) {
  const { options, positional } = parseArguments(argv);
  const rel = (file) => relative(root, file).split('\\').join('/');
  if (command === 'work') {
    const [name] = positional;
    if (!name || !NAME.test(name)) throw new Error('Name the work in lower-case words joined by hyphens, such as request-object-response-mode');
    const file = join(root, LEDGER_ROOT, name, WORK_FILE);
    if (existsSync(file)) throw new Error(`${rel(file)} exists already`);
    const source = newWork({ title: options.title, started: dateOf(options) });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
    return [
      `Wrote ${rel(file)}. Fill in every TODO, and add the cases of the work with ledger:case.`,
      `Once it is built, say under ## ${IMPLEMENTATION_HEADING} what was built, then run pnpm ledger:built ${name}.`,
    ];
  }
  if (command === 'case') {
    const [work, name, ...rest] = (positional[0] ?? '').replace(/\.md$/, '').split('/');
    if (!work || !name || rest.length > 0 || !NAME.test(work) || !NAME.test(name) || name === 'index') {
      throw new Error('Name the case <work>/<case>, such as request-object-response-mode/unverifiable-request-object');
    }
    const workFile = join(root, LEDGER_ROOT, work, WORK_FILE);
    if (!existsSync(workFile)) throw new Error(`No work ${work}: start it with pnpm ledger:work ${work} --title <what the work does>`);
    const file = join(root, LEDGER_ROOT, work, `${name}.md`);
    if (existsSync(file)) throw new Error(`${rel(file)} exists already`);
    const source = newCase({ title: options.title, assessment: options.assessment, specs: options.spec });
    const planned = planCase(readFileSync(workFile, 'utf8'), { name, title: options.title });
    writeFileSync(file, source);
    writeFileSync(workFile, planned);
    return [
      `Wrote ${rel(file)}. Fill in every TODO.`,
      `Added the case to ## ${PLAN_HEADING} of ${rel(workFile)}. Say there how it is implemented.`,
      `Once it is built, say under ## ${IMPLEMENTATION_HEADING} of the case which code does it, then run pnpm ledger:built ${work}/${name}.`,
    ];
  }
  if (command === 'list') return listing(root, positional);
  const update = {
    built: (source, kind) => markBuilt(source, kind),
    agree: (source) => markAgreed(source, options),
    confirm: (source) => markConfirmed(source, options),
    object: (source) => markObjected(source, options),
  }[command];
  if (!update) throw new Error('The command is one of work, case, built, agree, confirm, object, list');
  let files = positional.map((name) => recordFile(root, name));
  if (command === 'confirm' && options.unconfirmed) {
    files = recordFiles(root).filter(isUnconfirmed);
    if (files.length === 0) throw new Error('No record waits for confirmation');
  } else if (command === 'confirm' && options.cases) {
    // A person who read a whole work confirms what is still unconfirmed of it: the work and its cases.
    files = [...new Set(files.flatMap((file) => (kindOf(file) === 'work' ? [file, ...caseFiles(file)] : [file])))].filter(isUnconfirmed);
    if (files.length === 0) throw new Error('No record of the work waits for confirmation');
  }
  if (files.length === 0) throw new Error('Name at least one record');
  const updated = files.map((file) => {
    try {
      return [file, update(readFileSync(file, 'utf8'), kindOf(file))];
    } catch (error) {
      // With several records named, say which one the command stopped at; nothing is written.
      throw files.length > 1 ? new Error(`${rel(file)}: ${error.message}`) : error;
    }
  });
  for (const [file, source] of updated) writeFileSync(file, source);
  const lines = updated.map(([file]) => `Updated ${rel(file)}.`);
  if (command !== 'built') return lines;
  // A work is built once every item of its plan is: say which of its cases still wait to be built.
  const unbuilt = updated
    .filter(([file]) => kindOf(file) === 'work')
    .flatMap(([file]) => caseFiles(file))
    .filter((file) => standing(fieldsOf(file), 'case').waits === 'building')
    .map((file) => `${basename(dirname(file))}/${basename(file, '.md')}`);
  return [...lines, ...unbuilt.map((name) => `The case ${name} is not built yet: run pnpm ledger:built ${name} once it is.`)];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    for (const line of run(process.argv[2], process.argv.slice(3))) console.log(line);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
