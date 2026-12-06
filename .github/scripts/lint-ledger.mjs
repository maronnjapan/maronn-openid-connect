/**
 * The shape the ledger records keep, so anyone can trace, case by case, what
 * the OP does, why, and whether a person agreed to it before it was built or
 * confirmed it after.
 *
 * A case the spec leaves no choice in (`spec-defined`) may be built before a
 * person agrees; its record then stands implemented and unconfirmed until a
 * person confirms it or objects (which turns it back to `discussing`). A case
 * that needs a choice (`needs-choice`) is agreed before it is built.
 *
 * A record is one Markdown file, docs/library-document/src/content/docs/ledger/<area>/<case>.md.
 * The files directly under ledger/ (its index) are not records. Rules:
 *
 *   - the file starts with YAML front matter (`front-matter`) that holds only
 *     the known fields (`unknown-field`): a `title`, the case (`title`), a
 *     `status` (`status`), Claude's `assessment` (`assessment`) and the
 *     `specs` the case rests on (`specs`)
 *   - an agreed record, and an implemented case that needed a choice, say
 *     when, how, where and whether before or after building it was agreed
 *     (`agreed`); a proposed or discussed one has no agreement yet
 *     (`agreed-too-early`); an agreed case that needed a choice names the
 *     option chosen (`chose`)
 *   - an implemented record names its tests, or why it has none
 *     (`tests-missing`); every test named exists (`test-not-found`) and every
 *     conformance module named is one tests/conformance runs (`conformance`)
 *   - the body has the headings of a record, in order (`headings`), and no
 *     TODO the template of `pnpm ledger:new` left (`todo`)
 *   - the sidebar of the documentation site lists the area of every record
 *     (`area-not-in-sidebar`), so no record is left where no reader looks
 *   - under 根拠, every quotation ends with `— <spec> §<section>` naming one of
 *     the `specs` (`quote-source`), every spec is quoted (`spec-not-quoted`),
 *     the repository keeps a copy of the spec (`spec-copy-missing`), and the
 *     quotation is word for word in that section of the copy (`quote-not-in-spec`)
 *
 * Usage: node .github/scripts/lint-ledger.mjs (pnpm run lint)
 *        node .github/scripts/lint-ledger.mjs --hook (the Stop hook of Claude Code, .claude/settings.json)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../packages/test-catalog/package.json', import.meta.url));
let parseYaml;
try {
  ({ parse: parseYaml } = require('yaml'));
} catch (error) {
  // Before pnpm install the Stop hook stays quiet; pnpm run lint and CI still fail.
  if (process.argv.includes('--hook')) process.exit(0);
  throw error;
}
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The directory of the ledger pages; its subdirectories are the areas. */
export const LEDGER_ROOT = 'docs/library-document/src/content/docs/ledger';
/** The directory of the copies of the specs the records quote. */
export const SPECS_ROOT = 'docs/library-document/specs';
const CONFORMANCE_ROOT = 'tests/conformance';
const SIDEBAR_CONFIG = 'docs/library-document/astro.config.mjs';

export const STATUSES = ['proposed', 'discussing', 'agreed', 'implemented'];
export const ASSESSMENTS = ['spec-defined', 'needs-choice'];
const AGREEMENT_WAYS = ['individual', 'bulk'];
const AGREEMENT_TIMINGS = ['before', 'after'];
const AGREEMENT_PLACES = ['chat', 'board'];
const FIELDS = new Set(['title', 'description', 'sidebar', 'status', 'assessment', 'specs', 'agreed', 'tests', 'untested_reason', 'conformance', 'prs']);
const AGREED_FIELDS = new Set(['on', 'how', 'where', 'timing', 'chose']);
const HEADINGS = ['したこと', '根拠', '比べた案', '確かめ方', '合意', '経緯'];
const CHOICE_ONLY_HEADING = '比べた案';
const SPEC_REFERENCE = /^([^§]+?)(?: §((?:\d+|[A-Z])(?:\.\d+)*))?$/;
const SOURCE_LINE = /^— (.+)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MODULE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TEST_SEPARATOR = ' › ';

/**
 * The copies of the specs that are not RFCs, by the name the records give them
 * (`OIDC Core 1.0 §6.3.3`). Each is the text version its publisher serves, or,
 * where the publisher serves none, the Markdown source it serves (`.md`).
 */
export const SPEC_FILES = {
  'OIDC Core 1.0': 'openid-connect-core-1_0.txt',
  'FAPI 2.0 Security Profile': 'fapi-security-profile-2_0-final.md',
};

/** The file name of the copy of a spec, or undefined when no copy can be named. */
export function specFileOf(name) {
  const rfc = /^RFC (\d{4})$/.exec(name);
  return rfc ? `rfc${rfc[1]}.txt` : SPEC_FILES[name];
}

/**
 * The lines of a paged plain-text spec without the page headers, footers and form feeds.
 *
 * The copies are the text versions xml2rfc makes, of an RFC or of an OpenID
 * Foundation spec. A page ends with a footer that ends in `[Page N]`, and every
 * page after the first starts with the running header of the document: `RFC 6749
 * OAuth 2.0 October 2012` in an RFC, the title and the date in an OpenID
 * Foundation spec. The first line of such a page is dropped when it starts with
 * `RFC <number>`, or when every page after the first starts with that line.
 */
export function specLines(text) {
  const pages = text.split('\f').map((page) => page.split(/\r?\n/));
  const starts = pages.slice(1).map((lines) => lines.find((line) => line.trim())).filter((line) => line !== undefined);
  const runningHeader = starts.length > 1 && starts.every((line) => line === starts[0]) ? starts[0] : undefined;
  return pages.flatMap((lines, index) => {
    const filled = lines.map((line, at) => (line.trim() ? at : -1)).filter((at) => at >= 0);
    const drop = new Set();
    if (filled.length > 0 && /\[Page \d+\]\s*$/.test(lines[filled.at(-1)])) drop.add(filled.at(-1));
    if (index > 0 && filled.length > 0 && (/^RFC \d+ /.test(lines[filled[0]]) || lines[filled[0]] === runningHeader)) drop.add(filled[0]);
    return lines.filter((_, at) => !drop.has(at));
  });
}

/** The number of the section a line heads, or undefined. Headings start at the first column. */
function headingNumber(line) {
  const appendix = /^Appendix ([A-Z])\.\s+\S/.exec(line);
  if (appendix) return appendix[1];
  return /^((?:\d+|[A-Z])(?:\.\d+)*)\.\s+\S/.exec(line)?.[1];
}

/**
 * The number of the section each line of a Markdown spec source heads, or undefined.
 *
 * The copy is the mmark source of the spec. Its headings carry no number:
 * xml2rfc numbers them by their depth, in order, from `{mainmatter}` on. The
 * headings before it (`.# Abstract`) have no number, and the top-level
 * headings after `{backmatter}` are the appendices A, B and so on. A source
 * without `{mainmatter}` is numbered from its first heading.
 */
export function markdownHeadingNumbers(lines) {
  const counters = [];
  let numbered = !lines.some((line) => line.trim() === '{mainmatter}');
  let appendix = false;
  let fenced = false;
  return lines.map((line) => {
    if (/^(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) return undefined;
    if (line.trim() === '{mainmatter}') numbered = true;
    if (line.trim() === '{backmatter}') {
      appendix = true;
      counters.length = 0;
    }
    const depth = numbered ? /^(#{1,6})\s+\S/.exec(line)?.[1].length : undefined;
    if (depth === undefined) return undefined;
    counters.length = depth;
    for (let at = 0; at < depth; at += 1) counters[at] ??= 0;
    counters[depth - 1] += 1;
    const [first, ...rest] = counters;
    return [appendix ? String.fromCharCode(64 + first) : first, ...rest].join('.');
  });
}

/**
 * The lines of the copy of a spec and the number of the section each line
 * heads, by the form of the copy: paged plain text, or Markdown (`.md`).
 */
export function specSections(file, text) {
  if (file.endsWith('.md')) {
    const lines = text.split(/\r?\n/);
    return { lines, numbers: markdownHeadingNumbers(lines) };
  }
  const lines = specLines(text);
  return { lines, numbers: lines.map(headingNumber) };
}

/**
 * The text of a section and its subsections, or undefined when the copy has no such heading.
 *
 * `numbers` holds the number of the section each line heads; by default the
 * numbers the headings of a plain-text copy carry.
 */
export function sectionText(lines, number, numbers = lines.map(headingNumber)) {
  const start = numbers.indexOf(number);
  if (start < 0) return undefined;
  const inside = (other) => other === number || other.startsWith(`${number}.`);
  let end = start + 1;
  while (end < lines.length) {
    const other = numbers[end];
    if (other !== undefined && !inside(other)) break;
    end += 1;
  }
  return lines.slice(start, end).join('\n');
}

/** Text compared word for word: runs of white space are one space, and a line broken after a hyphen is joined. */
export function normalize(text) {
  return text.replace(/-\s+/g, '-').replace(/\s+/g, ' ').trim();
}

/** The front matter and body of a record, with the line the body starts on. */
function split(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return undefined;
  return { yaml: match[1], body: source.slice(match[0].length), bodyLine: match[0].split('\n').length };
}

/** The line of a front matter field, counted from the start of the file. */
function fieldLine(yaml, key) {
  const at = yaml.split('\n').findIndex((line) => line.startsWith(`${key}:`));
  return at < 0 ? 1 : at + 2;
}

/** The level-2 headings of a body outside code fences, with their lines. */
function headingsOf(body, firstLine) {
  const found = [];
  let fenced = false;
  body.split('\n').forEach((line, at) => {
    if (/^(```|~~~)/.test(line)) fenced = !fenced;
    const heading = !fenced && /^## (.+?)\s*$/.exec(line);
    if (heading) found.push({ text: heading[1], line: firstLine + at });
  });
  return found;
}

/** The quotations under a heading: their text, the source they name and their line. */
function quotationsUnder(body, firstLine, heading) {
  const lines = body.split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (start < 0) return [];
  const quotations = [];
  let current;
  for (let at = start + 1; at < lines.length && !lines[at].startsWith('## '); at += 1) {
    const quoted = /^>\s?(.*)$/.exec(lines[at]);
    if (!quoted) {
      current = undefined;
      continue;
    }
    if (!current) {
      current = { lines: [], line: firstLine + at };
      quotations.push(current);
    }
    current.lines.push(quoted[1]);
  }
  return quotations.map(({ lines: quoted, line }) => {
    const filled = quoted.filter((text) => text.trim());
    const source = SOURCE_LINE.exec(filled.at(-1) ?? '');
    return { line, source: source?.[1].trim(), text: (source ? filled.slice(0, -1) : filled).join(' ') };
  });
}

/** Whether a test file names a describe or test block with this exact title. */
function namesBlock(source, title) {
  return [`'${title}'`, `"${title}"`, `\`${title}\``].some((literal) => source.includes(literal));
}

/** The violations of one record. */
function lintRecord({ path, source }, context) {
  const violations = [];
  const report = (line, rule, message) => violations.push({ path, line, rule, message });
  const parts = split(source);
  if (!parts) {
    report(1, 'front-matter', 'A record starts with YAML front matter between --- lines');
    return violations;
  }
  let data;
  try {
    data = parseYaml(parts.yaml) ?? {};
  } catch (error) {
    report(1, 'front-matter', `The front matter is not YAML: ${error.message}`);
    return violations;
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    report(1, 'front-matter', 'The front matter is a mapping of fields');
    return violations;
  }
  const line = (key) => fieldLine(parts.yaml, key);
  const todo = source.split('\n').findIndex((text) => /\bTODO\b/.test(text));
  if (todo >= 0) report(todo + 1, 'todo', 'A TODO of the template is left: write what it asks for');
  for (const key of Object.keys(data)) {
    if (!FIELDS.has(key)) report(line(key), 'unknown-field', `"${key}" is not a field of a record: ${[...FIELDS].join(', ')}`);
  }
  if (typeof data.title !== 'string' || !data.title.trim()) report(line('title'), 'title', 'The title names the case');
  if (!STATUSES.includes(data.status)) report(line('status'), 'status', `The status is one of ${STATUSES.join(', ')}`);
  if (!ASSESSMENTS.includes(data.assessment)) report(line('assessment'), 'assessment', `The assessment is one of ${ASSESSMENTS.join(', ')}`);
  const specs = Array.isArray(data.specs) ? data.specs : [];
  if (specs.length === 0 || specs.some((spec) => typeof spec !== 'string' || !SPEC_REFERENCE.test(spec))) {
    report(line('specs'), 'specs', 'The specs are a list of at least one reference such as "RFC 6749 §4.1.2"');
  }

  if (data.status === 'agreed' || data.status === 'implemented') {
    // A spec-defined case may be built first and confirmed later; until then it has no agreement.
    const required = data.status === 'agreed' || data.assessment !== 'spec-defined';
    if (required || data.agreed !== undefined) lintAgreement(data, line('agreed'), report);
  } else if (data.agreed !== undefined) {
    report(line('agreed'), 'agreed-too-early', `A ${data.status} record has no agreement yet`);
  }

  const tests = Array.isArray(data.tests) ? data.tests : [];
  const reason = typeof data.untested_reason === 'string' && data.untested_reason.trim();
  if (data.status === 'implemented' && tests.length === 0 && !reason) {
    report(line('tests'), 'tests-missing', 'An implemented record names its tests, or why it has none in untested_reason');
  }
  for (const test of tests) {
    if (typeof test !== 'string') {
      report(line('tests'), 'test-not-found', 'Each test is a string "<file> › <describe> › <test>"; quote it when a title holds ": "');
      continue;
    }
    const [file, ...titles] = test.split(TEST_SEPARATOR);
    const text = context.fileText(file);
    const missing = text === undefined ? file : titles.find((title) => !namesBlock(text, title));
    if (text === undefined || missing !== undefined || titles.length === 0) {
      report(line('tests'), 'test-not-found', `"${test}" names no test (${text === undefined ? `no file ${file}` : `no block "${missing ?? ''}"`}); write "<file> › <describe> › <test>"`);
    }
  }
  for (const module of Array.isArray(data.conformance) ? data.conformance : data.conformance === undefined ? [] : [data.conformance]) {
    const known = typeof module === 'string' && MODULE_NAME.test(module) && new RegExp(`(^|[^a-z0-9-])${module}([^a-z0-9-]|$)`, 'm').test(context.conformanceText);
    if (!known) report(line('conformance'), 'conformance', `"${module}" is not a module ${CONFORMANCE_ROOT} runs`);
  }
  if (data.prs !== undefined && (!Array.isArray(data.prs) || data.prs.some((pr) => !Number.isInteger(pr) || pr <= 0))) {
    report(line('prs'), 'prs', 'The prs are a list of pull request numbers');
  }

  const expected = HEADINGS.filter((heading) => data.assessment === 'needs-choice' || heading !== CHOICE_ONLY_HEADING);
  const headings = headingsOf(parts.body, parts.bodyLine);
  if (headings.map(({ text }) => text).join('|') !== expected.join('|')) {
    report(headings[0]?.line ?? parts.bodyLine, 'headings', `The body has the headings ${expected.map((heading) => `## ${heading}`).join(', ')}, in this order`);
  }
  lintQuotations(quotationsUnder(parts.body, parts.bodyLine, '根拠'), specs, context, report, line('specs'));
  return violations;
}

/** Report an agreement that does not say when, how and where it was made. */
function lintAgreement(data, at, report) {
  const agreed = data.agreed;
  if (typeof agreed !== 'object' || agreed === null || Array.isArray(agreed)) {
    report(at, 'agreed', data.status === 'agreed'
      ? 'An agreed record says how it was agreed: agreed: { on, how, where, timing }'
      : 'A case that needs a choice is built only once agreed: agreed: { on, how, where, timing }');
    return;
  }
  for (const key of Object.keys(agreed)) {
    if (!AGREED_FIELDS.has(key)) report(at, 'unknown-field', `"agreed.${key}" is not a field of an agreement: ${[...AGREED_FIELDS].join(', ')}`);
  }
  const on = agreed.on instanceof Date ? agreed.on.toISOString().slice(0, 10) : agreed.on;
  if (typeof on !== 'string' || !DATE.test(on)) report(at, 'agreed', 'agreed.on is the date of the agreement, YYYY-MM-DD');
  if (!AGREEMENT_WAYS.includes(agreed.how)) report(at, 'agreed', `agreed.how is one of ${AGREEMENT_WAYS.join(', ')}`);
  if (!AGREEMENT_PLACES.includes(agreed.where)) report(at, 'agreed', `agreed.where is one of ${AGREEMENT_PLACES.join(', ')}`);
  if (!AGREEMENT_TIMINGS.includes(agreed.timing)) {
    report(at, 'agreed', 'agreed.timing is before (agreed, then built) or after (built, then confirmed)');
  } else if (data.status === 'agreed' && agreed.timing === 'after') {
    report(at, 'agreed', 'An agreed record is not built yet, so it was agreed before: timing: before');
  }
  if (data.assessment === 'needs-choice' && (typeof agreed.chose !== 'string' || !agreed.chose.trim())) {
    report(at, 'chose', 'A case that needed a choice names the option chosen in agreed.chose');
  }
}

/** Report quotations whose source is not a listed spec or whose words are not in that section of its copy. */
function lintQuotations(quotations, specs, context, report, specsLine) {
  const quoted = new Set();
  for (const { line, source, text } of quotations) {
    if (!source || !specs.includes(source)) {
      report(line, 'quote-source', `A quotation ends with "— <spec>", one of the specs (${specs.join(', ')})`);
      continue;
    }
    quoted.add(source);
    const [, name, section] = SPEC_REFERENCE.exec(source);
    const file = specFileOf(name);
    const copy = file === undefined ? undefined : context.specText(file);
    if (copy === undefined) {
      report(line, 'spec-copy-missing', `${SPECS_ROOT} has no copy of ${name}${file ? ` (${file})` : ''}`);
      continue;
    }
    const { lines, numbers } = specSections(file, copy);
    const scope = section === undefined ? lines.join('\n') : sectionText(lines, section, numbers);
    if (scope === undefined) {
      report(line, 'quote-not-in-spec', `${name} has no section ${section}`);
    } else if (!normalize(scope).includes(normalize(text))) {
      const elsewhere = section !== undefined && normalize(lines.join('\n')).includes(normalize(text));
      report(line, 'quote-not-in-spec', elsewhere
        ? `The quotation is in ${name}, but not in §${section}`
        : `The quotation is not word for word in ${source}`);
    }
  }
  for (const spec of specs) {
    if (typeof spec === 'string' && !quoted.has(spec)) report(specsLine, 'spec-not-quoted', `${spec} is quoted under ## 根拠, ending with "— ${spec}"`);
  }
}

/** The violations of the records given as { path, source }, read against the context. */
export function lintLedger(records, context) {
  const violations = records.flatMap((record) => lintRecord(record, context));
  const listed = new Set();
  for (const { path } of records) {
    const area = path.slice(LEDGER_ROOT.length + 1).split('/')[0];
    if (listed.has(area)) continue;
    listed.add(area);
    const directory = `ledger/${area}`;
    if (![`'${directory}'`, `"${directory}"`].some((literal) => context.sidebarText.includes(`directory: ${literal}`))) {
      violations.push({ path, line: 1, rule: 'area-not-in-sidebar', message: `${SIDEBAR_CONFIG} lists no group of this area: { label, items: [{ autogenerate: { directory: '${directory}' } }] }` });
    }
  }
  return violations;
}

/** The Markdown files of a directory and its subdirectories, in a stable order. */
function markdownFiles(directory) {
  return readdirSync(directory).sort().flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return entry === 'node_modules' ? [] : markdownFiles(path);
    return /\.mdx?$/.test(entry) ? [path] : [];
  });
}

/** The text of every file of a directory and its subdirectories, outside node_modules. */
function allText(directory) {
  if (!existsSync(directory)) return '';
  return readdirSync(directory).sort().map((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return ['node_modules', 'work', 'dist'].includes(entry) ? '' : allText(path);
    return /\.(md|mjs|js|ts|json|ya?ml)$/.test(entry) ? readFileSync(path, 'utf8') : '';
  }).join('\n');
}

/** The records of the repository and their violations. */
export function lintRepository(repositoryRoot) {
  const directory = join(repositoryRoot, LEDGER_ROOT);
  const records = existsSync(directory)
    ? markdownFiles(directory)
      .filter((file) => dirname(file) !== directory)
      .map((file) => ({ path: `${LEDGER_ROOT}/${relative(directory, file).split('\\').join('/')}`, source: readFileSync(file, 'utf8') }))
    : [];
  const read = (path) => (existsSync(path) && statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined);
  const context = {
    fileText: (file) => read(join(repositoryRoot, file)),
    specText: (file) => read(join(repositoryRoot, SPECS_ROOT, file)),
    conformanceText: allText(join(repositoryRoot, CONFORMANCE_ROOT)),
    sidebarText: read(join(repositoryRoot, SIDEBAR_CONFIG)) ?? '',
  };
  return { records: records.length, violations: lintLedger(records, context) };
}

/** The JSON a Claude Code hook receives on standard input, or nothing when run by hand. */
function hookInput() {
  if (process.stdin.isTTY) return {};
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { records, violations } = lintRepository(REPOSITORY_ROOT);
  const lines = violations.map((violation) => `${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  if (process.argv.includes('--hook')) {
    // Exit 2 keeps Claude working and shows it the violations. Once it already
    // continued for this hook, let it stop and show the person instead (exit 1).
    if (violations.length > 0) {
      const again = hookInput().stop_hook_active === true;
      console.error([`The ledger records do not pass lint-ledger (${violations.length}). Fix them before you finish.`, ...lines].join('\n'));
      process.exitCode = again ? 1 : 2;
    }
  } else if (violations.length > 0) {
    for (const line of lines) console.error(line);
    console.error(`\n${violations.length} ledger violation(s).`);
    process.exitCode = 1;
  } else {
    console.log(`Ledger verified: ${records} record(s).`);
  }
}
