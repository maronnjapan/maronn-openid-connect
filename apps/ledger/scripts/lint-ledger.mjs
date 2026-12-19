/**
 * The shape the ledger keeps, so anyone can trace what was done, why and how,
 * and whether a person agreed to it before it was built or confirmed it after.
 *
 * The ledger has three levels, each a page that says first why to read it and
 * what it asks the reader to judge.
 *
 *   - A work (対応) is the frame: what is done and why, with a diagram of the
 *     flow it touches (全体像) and its plans in the order to read them.
 *   - A plan (実装方針) is one part of the work: how it is implemented, with
 *     the code, and the cases that came up in it.
 *   - A case (ケース) is one thing the OP does that had to be decided within
 *     a plan: on which clause of a spec, and how a person agreed.
 *
 * Only a case that needs a choice (`needs-choice`) is agreed before it is
 * built. A work, a plan, and a case the spec leaves no choice in
 * (`spec-defined`), may be built before a person agrees; the record then
 * stands implemented and unconfirmed until a person confirms it or objects
 * (which turns it back to `discussing`).
 *
 * A work is apps/ledger/src/content/docs/<work>/index.md, a plan is
 * <work>/<plan>/index.md, and a case is <work>/<plan>/<case>.md beside its
 * plan. The files directly under docs/ (the page that tells how to read the
 * ledger) are not records. Rules:
 *
 *   - a record is a work, a plan of one, or a case of a plan (`layout`); a
 *     plan and a case have the record of their work (`work-missing`), a case
 *     has the record of its plan (`plan-missing`), a work has at least one
 *     plan (`no-plan`), and the names of works, plans and cases, which are
 *     their URLs, are lower-case words joined by hyphens (`name`)
 *   - the file starts with YAML front matter (`front-matter`) that holds only
 *     the fields of its kind (`unknown-field`): a `title` (`title`) and a
 *     `description` (`description`), each on one line, as the sidebar and the
 *     map of a work read them, and a `status` (`status`); a work says the day
 *     it `started` (`started`); a case has Claude's `assessment`
 *     (`assessment`) and the `specs` it rests on (`specs`)
 *   - an agreed record, and an implemented case that needed a choice, say
 *     when, how, where and whether before or after building it was agreed
 *     (`agreed`); a proposed or discussed one has no agreement yet
 *     (`agreed-too-early`); an agreed case that needed a choice names the
 *     option chosen (`chose`)
 *   - an implemented case names its tests, or why it has none
 *     (`tests-missing`); every test named exists (`test-not-found`) and every
 *     conformance module named is one tests/conformance runs (`conformance`)
 *   - the body has the headings of its kind, in order (`headings`): first why
 *     to read the page and what to judge; no heading is left without text
 *     (`empty-section`), and no TODO of the templates of `pnpm ledger:work`,
 *     `ledger:plan` and `ledger:case` is left (`todo`)
 *   - a work draws the flow it touches as a Mermaid diagram under ## 全体像
 *     (`overview`); a plan and a case name the nodes of that diagram they deal
 *     with in `focus`, on one line (`focus`), so their pages show the diagram
 *     with those nodes marked
 *   - a work links every plan of it under ## 実装方針 (`plan-not-linked`) and
 *     a plan links every case of it under ## 検討事項 (`case-not-linked`), in
 *     the order to read them, so each page says how the next one follows
 *   - a plan shows the code under ## 実装, in at least one code block that
 *     names its file in `title="..."` (`code`)
 *   - under 根拠 of a case, the text first says what is implemented and what
 *     had to be decided (`rationale-lead`); every quotation follows a
 *     paragraph that says why this clause is quoted and is followed by one
 *     that says what it decides (`quote-unexplained`); every quotation ends
 *     with `— <spec> §<section>` naming one of the `specs` (`quote-source`),
 *     and every spec is quoted (`spec-not-quoted`)
 *   - a record shows the words of a spec, not only what they come to: on
 *     every page, every quotation outside ## 合意 (a person's words) ends with
 *     `— <spec> §<section>` (`quote-source`), the repository keeps a copy of
 *     the spec (`spec-copy-missing`, apps/ledger/specs.mjs names the copies),
 *     and the quotation is word for word in the text of that very section,
 *     not of a section above it (`quote-not-in-spec`), so the link the site
 *     makes from the source goes to the words; text outside ## 合意 and
 *     ## 経緯 that names a section of a spec, or says MUST, SHOULD, MAY and
 *     the like of a spec, has on its page a quotation of that section or of
 *     a clause with that word (`spec-not-shown`)
 *
 * Usage: node apps/ledger/scripts/lint-ledger.mjs (pnpm run lint)
 *        node apps/ledger/scripts/lint-ledger.mjs --hook (the Stop hook of Claude Code, .claude/settings.json)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  BRIEF_HEADINGS,
  CASES_HEADING,
  FOCUS_HEADING,
  IMPLEMENTATION_HEADING,
  NODE_ID,
  OVERVIEW_HEADING,
  PLANS_HEADING,
  codeBlocksOf,
  diagramNodes,
  fencedLines,
  frontMatterList,
  frontMatterValue,
  headingsOf,
  linkedPages,
  overviewOf,
  sectionOf,
  splitRecord,
} from '../tree.mjs';
import { parseSpecReference, specFileOf, specNameBefore } from '../specs.mjs';

export { specFileOf };

let parseYaml;
try {
  ({ parse: parseYaml } = await import('yaml'));
} catch (error) {
  // Before pnpm install the Stop hook stays quiet; pnpm run lint and CI still fail.
  if (process.argv.includes('--hook')) process.exit(0);
  throw error;
}
/** The root of the repository: the records name its tests and conformance modules by their paths from here. */
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** The directory of the ledger pages; its subdirectories are the works. */
export const LEDGER_ROOT = 'apps/ledger/src/content/docs';
/** The directory of the copies of the specs the records quote. */
export const SPECS_ROOT = 'apps/ledger/specs';
const CONFORMANCE_ROOT = 'tests/conformance';

export const STATUSES = ['proposed', 'discussing', 'agreed', 'implemented'];
export const ASSESSMENTS = ['spec-defined', 'needs-choice'];
/** The name of a work, a plan or a case, which is its file name and its URL. */
export const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const AGREEMENT_WAYS = ['individual', 'bulk'];
const AGREEMENT_TIMINGS = ['before', 'after'];
const AGREEMENT_PLACES = ['chat', 'board'];
const FIELDS = {
  work: ['title', 'description', 'sidebar', 'status', 'started', 'agreed', 'prs'],
  plan: ['title', 'description', 'sidebar', 'status', 'focus', 'agreed', 'prs'],
  case: ['title', 'description', 'sidebar', 'status', 'assessment', 'specs', 'focus', 'agreed', 'tests', 'untested_reason', 'conformance', 'prs'],
};
const AGREED_FIELDS = new Set(['on', 'how', 'where', 'timing', 'chose']);
const RATIONALE_HEADING = '根拠';
const CHOICE_ONLY_HEADING = '比べた案';
/** The headings of each kind of record, in order. Every page starts with why to read it and what to judge. */
export const HEADINGS = {
  work: [...BRIEF_HEADINGS, OVERVIEW_HEADING, 'したこと', '背景', PLANS_HEADING, '合意', '経緯'],
  plan: [...BRIEF_HEADINGS, FOCUS_HEADING, IMPLEMENTATION_HEADING, CASES_HEADING, '合意', '経緯'],
  case: [...BRIEF_HEADINGS, FOCUS_HEADING, 'したこと', RATIONALE_HEADING, CHOICE_ONLY_HEADING, '確かめ方', '合意', '経緯'],
};
/** How the paragraph above a quotation starts: it says which part of the implementation the clause decides. */
export const WHY_QUOTED = '**なぜこの条文を引くか**';
/** How the paragraph below a quotation starts: it says what the clause decides, and what it leaves open. */
export const WHAT_IT_DECIDES = '**この条文から決まること**';
/** The headings whose text is a person's words or the history of the record: what they say of a spec is not checked. */
const UNCHECKED_HEADINGS = ['合意', '経緯'];
/** A section of a spec named in the text: `§6.3.3`, `§A.1`. */
const SECTION_MENTION = /§\s?((?:\d+|[A-Z])(?:\.\d+)*)/g;
/** The words of RFC 2119 that say how strongly a spec requires something. */
const REQUIREMENT_WORDS = /\b(?:MUST(?: NOT)?|SHALL(?: NOT)?|SHOULD(?: NOT)?|(?:NOT )?RECOMMENDED|REQUIRED|MAY|OPTIONAL)\b/g;
const SOURCE_LINE = /^— (.+)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TEST_SEPARATOR = ' › ';
const LAYOUT = `${LEDGER_ROOT}/<work>/index.md (the work), <work>/<plan>/index.md (a plan of it) or <work>/<plan>/<case>.md (a case of the plan)`;

/** The headings of a record of a kind: 比べた案 only for a case that needs a choice. */
export function headingsFor(kind, assessment) {
  return HEADINGS[kind].filter((heading) => heading !== CHOICE_ONLY_HEADING || assessment === 'needs-choice');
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

/**
 * The text of a section without its subsections: from its heading to the next heading of any level.
 *
 * `numbers` is as in sectionText.
 */
export function ownSectionText(lines, number, numbers = lines.map(headingNumber)) {
  const start = numbers.indexOf(number);
  if (start < 0) return undefined;
  let end = start + 1;
  while (end < lines.length && numbers[end] === undefined) end += 1;
  return lines.slice(start, end).join('\n');
}

/**
 * The sections of a copy whose own text, without their subsections, holds the
 * words. A quotation names such a section, so the link to the original on the
 * site goes to the words themselves. `numbers` is as in sectionText.
 */
export function sectionsHolding(lines, words, numbers = lines.map(headingNumber)) {
  return numbers
    .filter((number) => number !== undefined)
    .filter((number) => normalize(ownSectionText(lines, number, numbers)).includes(words));
}

/** Text compared word for word: runs of white space are one space, and a line broken after a hyphen is joined. */
export function normalize(text) {
  return text.replace(/-\s+/g, '-').replace(/\s+/g, ' ').trim();
}

/**
 * The place of a record in the ledger, by its path: its kind, the work it
 * belongs to and, below a work, its plan and its own name. Undefined when the
 * path is none of the three.
 */
export function placeOf(path) {
  const segments = path.slice(LEDGER_ROOT.length + 1).split('/');
  const name = segments.at(-1).replace(/\.mdx?$/, '');
  if (segments.length === 2 && name === 'index') return { kind: 'work', work: segments[0] };
  if (segments.length === 3 && name === 'index') return { kind: 'plan', work: segments[0], plan: segments[1] };
  if (segments.length === 3) return { kind: 'case', work: segments[0], plan: segments[1], name };
  return undefined;
}

/** The name of a record as the commands take it: <work>, <work>/<plan> or <work>/<plan>/<case>. */
export function recordName(place) {
  return [place.work, place.plan, place.name].filter(Boolean).join('/');
}

/** The line of a front matter field, counted from the start of the file. */
function fieldLine(yaml, key) {
  const at = yaml.split('\n').findIndex((line) => line.startsWith(`${key}:`));
  return at < 0 ? 1 : at + 2;
}

/**
 * The quotations among lines, outside code blocks: their text, the source they
 * name on their last line, where they stand among the lines, and their line in
 * the file (firstLine is the line of the first of the lines).
 */
function quotationsIn(lines, firstLine) {
  const fenced = fencedLines(lines);
  const quotations = [];
  let current;
  lines.forEach((text, at) => {
    const quoted = !fenced[at] && /^>\s?(.*)$/.exec(text);
    if (!quoted) {
      current = undefined;
      return;
    }
    if (!current) {
      current = { lines: [], start: at, end: at, line: firstLine + at };
      quotations.push(current);
    }
    current.lines.push(quoted[1]);
    current.end = at;
  });
  return quotations.map(({ lines: quoted, line, start, end }) => {
    const filled = quoted.filter((text) => text.trim());
    const source = SOURCE_LINE.exec(filled.at(-1) ?? '');
    return { line, start, end, source: source?.[1].trim(), text: (source ? filled.slice(0, -1) : filled).join(' ') };
  });
}

/** The lines under a heading and the quotations among them. */
function quotationsUnder(body, firstLine, heading) {
  const section = sectionOf(body, heading);
  if (!section) return { lines: [], quotations: [] };
  return { lines: section.lines, quotations: quotationsIn(section.lines, firstLine + section.at + 1) };
}

/** The first line of the paragraph that ends just above a line, past blank lines; undefined at the top. */
function paragraphAbove(lines, at) {
  let end = at - 1;
  while (end >= 0 && !lines[end].trim()) end -= 1;
  if (end < 0) return undefined;
  let start = end;
  while (start > 0 && lines[start - 1].trim()) start -= 1;
  return lines[start];
}

/** The first line of the paragraph that starts just below a line, past blank lines; undefined at the bottom. */
function paragraphBelow(lines, at) {
  let start = at + 1;
  while (start < lines.length && !lines[start].trim()) start += 1;
  return lines[start];
}

/** Whether a test file names a describe or test block with this exact title. */
function namesBlock(source, title) {
  return [`'${title}'`, `"${title}"`, `\`${title}\``].some((literal) => source.includes(literal));
}

/** The violations of one record: of a work, of a plan of one, or of a case of a plan. */
function lintRecord({ path, source }, context) {
  const violations = [];
  const report = (line, rule, message) => violations.push({ path, line, rule, message });
  const place = placeOf(path);
  if (!place) {
    report(1, 'layout', `A record is ${LAYOUT}`);
    return violations;
  }
  const { kind } = place;
  const name = kind === 'work' ? place.work : kind === 'plan' ? place.plan : place.name;
  if (!NAME.test(name)) report(1, 'name', `"${name}" is the URL of the ${kind}: lower-case words joined by hyphens`);
  if (kind !== 'work' && !context.works.has(place.work)) {
    report(1, 'work-missing', `A ${kind} belongs to a work: start it with pnpm ledger:work ${place.work} --title <what the work does>`);
  }
  if (kind === 'case' && !context.plansOf(place.work).includes(place.plan)) {
    report(1, 'plan-missing', `A case belongs to a plan: start it with pnpm ledger:plan ${place.work}/${place.plan} --title <what the plan implements>`);
  }
  const parts = splitRecord(source);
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
    if (!FIELDS[kind].includes(key)) report(line(key), 'unknown-field', `"${key}" is not a field of a ${kind}: ${FIELDS[kind].join(', ')}`);
  }
  if (typeof data.title !== 'string' || !data.title.trim()) {
    report(line('title'), 'title', kind === 'case' ? 'The title names the case' : `The title says what the ${kind} does`);
  } else if (frontMatterValue(source, 'title') !== data.title) {
    report(line('title'), 'title', 'The title is on one line, as the sidebar reads it: put it in double quotes when it holds ": " or " #"');
  }
  if (typeof data.description !== 'string' || !data.description.trim()) {
    report(line('description'), 'description', 'The description says in one sentence what the page deals with: the pages that link to it show it');
  } else if (frontMatterValue(source, 'description') !== data.description) {
    report(line('description'), 'description', 'The description is on one line, as the map of the work reads it: put it in double quotes when it holds ": " or " #"');
  }
  if (!STATUSES.includes(data.status)) report(line('status'), 'status', `The status is one of ${STATUSES.join(', ')}`);

  if (data.status === 'agreed' || data.status === 'implemented') {
    // A work, a plan, and a case the spec decides, may be built first and confirmed later; until then they have no agreement.
    const required = data.status === 'agreed' || (kind === 'case' && data.assessment !== 'spec-defined');
    if (required || data.agreed !== undefined) lintAgreement(data, line('agreed'), report);
  } else if (data.agreed !== undefined) {
    report(line('agreed'), 'agreed-too-early', `A ${data.status} record has no agreement yet`);
  }
  if (data.prs !== undefined && (!Array.isArray(data.prs) || data.prs.some((pr) => !Number.isInteger(pr) || pr <= 0))) {
    report(line('prs'), 'prs', 'The prs are a list of pull request numbers');
  }

  const expected = headingsFor(kind, data.assessment);
  const headings = headingsOf(parts.body);
  const lineOf = (heading) => parts.bodyLine + (sectionOf(parts.body, heading)?.at ?? 0);
  if (headings.map(({ text }) => text).join('|') !== expected.join('|')) {
    report(parts.bodyLine + (headings[0]?.at ?? 0), 'headings', `The body of a ${kind} has the headings ${expected.map((heading) => `## ${heading}`).join(', ')}, in this order`);
  } else {
    for (const heading of expected) {
      if (!sectionOf(parts.body, heading).lines.some((text) => text.trim())) report(lineOf(heading), 'empty-section', `## ${heading} says nothing: write it, or say why there is nothing to say`);
    }
  }

  const record = { source, data, parts, place };
  if (kind === 'work') lintWork(record, context, line, lineOf, report);
  else if (kind === 'plan') lintPlan(record, context, line, lineOf, report);
  else lintCase(record, context, line, report);
  lintSpecWords(record, context, report);
  return violations;
}

/** Report the pages under a record that the text under a heading does not link. */
function lintLinks({ parts }, heading, names, lineOf, report, rule, what) {
  const linked = linkedPages(sectionOf(parts.body, heading)?.lines.join('\n') ?? '');
  for (const name of names) {
    if (!linked.includes(name)) report(lineOf(heading), rule, `## ${heading} ${what}, with a link to it: [<title>](./${name}/)`);
  }
}

/** Report a work that does not say when it started, draws no diagram, or leaves out a plan of it. */
function lintWork(record, context, line, lineOf, report) {
  const { source, place } = record;
  const started = frontMatterValue(source, 'started');
  if (started === undefined || !DATE.test(started)) {
    report(line('started'), 'started', 'A work says the day it started, on one line: started: YYYY-MM-DD');
  }
  if (overviewOf(source) === undefined) {
    report(lineOf(OVERVIEW_HEADING), 'overview', `## ${OVERVIEW_HEADING} draws the flow the work touches as a diagram, in a \`\`\`mermaid code block`);
  }
  const plans = context.plansOf(place.work);
  if (plans.length === 0) {
    report(lineOf(PLANS_HEADING), 'no-plan', `A work says how it is implemented in at least one plan: pnpm ledger:plan ${place.work}/<plan> --title <what the plan implements>`);
  }
  lintLinks(record, PLANS_HEADING, plans, lineOf, report, 'plan-not-linked', 'says what each plan of the work decides and how it follows the one before');
}

/** Report a plan that names no node of the diagram of its work, shows no code, or leaves out a case of it. */
function lintPlan(record, context, line, lineOf, report) {
  const { parts, place } = record;
  lintFocus(record, context, line, report);
  const implementation = sectionOf(parts.body, IMPLEMENTATION_HEADING);
  const shown = codeBlocksOf(implementation?.lines ?? []).some(({ info }) => !/^mermaid\b/.test(info) && /\btitle=(["'])[^"']+\1/.test(info));
  if (!shown) {
    report(lineOf(IMPLEMENTATION_HEADING), 'code', `## ${IMPLEMENTATION_HEADING} shows the code, in a code block that names its file: \`\`\`ts title="apps/hono/src/oidc-provider/core/<file>.ts"`);
  }
  lintLinks(record, CASES_HEADING, context.casesOf(place.work, place.plan), lineOf, report, 'case-not-linked', 'says where in the implementation each case of the plan came up');
}

/** Report a focus that is not a list, on one line, of nodes of the diagram of the work. */
function lintFocus({ source, data, place }, context, line, report) {
  const { focus } = data;
  if (!Array.isArray(focus) || focus.length === 0 || focus.some((id) => typeof id !== 'string' || !NODE_ID.test(id))) {
    report(line('focus'), 'focus', `focus names the nodes of the diagram of the work (## ${OVERVIEW_HEADING}) the page deals with: focus: [nodeA, nodeB]`);
    return;
  }
  if (frontMatterList(source, 'focus')?.join('|') !== focus.join('|')) {
    report(line('focus'), 'focus', 'focus is a list on one line, as the diagram reads it: focus: [nodeA, nodeB]');
    return;
  }
  const overview = context.overviewOf(place.work);
  // A work without a diagram is reported on the work.
  if (overview === undefined) return;
  const nodes = diagramNodes(overview);
  for (const id of focus) {
    if (!nodes.has(id)) report(line('focus'), 'focus', `"${id}" is not a node of the diagram of the work (${[...nodes].join(', ')})`);
  }
}

/** Report a case without its assessment, specs, focus, tests or explained word-for-word quotations. */
function lintCase(record, context, line, report) {
  const { data, parts } = record;
  if (!ASSESSMENTS.includes(data.assessment)) report(line('assessment'), 'assessment', `The assessment is one of ${ASSESSMENTS.join(', ')}`);
  const specs = Array.isArray(data.specs) ? data.specs : [];
  if (specs.length === 0 || specs.some((spec) => typeof spec !== 'string' || !parseSpecReference(spec)?.section)) {
    report(line('specs'), 'specs', 'The specs are a list of at least one section of a spec, such as "RFC 6749 §4.1.2"');
  }
  lintFocus(record, context, line, report);

  const tests = Array.isArray(data.tests) ? data.tests : [];
  const reason = typeof data.untested_reason === 'string' && data.untested_reason.trim();
  if (data.status === 'implemented' && tests.length === 0 && !reason) {
    report(line('tests'), 'tests-missing', 'An implemented case names its tests, or why it has none in untested_reason');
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
    const known = typeof module === 'string' && NAME.test(module) && new RegExp(`(^|[^a-z0-9-])${module}([^a-z0-9-]|$)`, 'm').test(context.conformanceText);
    if (!known) report(line('conformance'), 'conformance', `"${module}" is not a module ${CONFORMANCE_ROOT} runs`);
  }
  const rationale = quotationsUnder(parts.body, parts.bodyLine, RATIONALE_HEADING);
  lintRationale(rationale, report);
  lintQuotations(rationale.quotations, specs, context, report, line('specs'));
}

/**
 * Report a rationale that quotes a clause without saying why. The text first
 * says what is implemented and what had to be decided; each quotation then
 * stands between a paragraph that says why this clause is the one to read and
 * a paragraph that says what it decides.
 */
function lintRationale({ lines, quotations }, report) {
  const first = lines.find((text) => text.trim());
  if (quotations.length > 0 && first !== undefined && (first.startsWith('>') || first.startsWith(WHY_QUOTED))) {
    report(quotations[0].line, 'rationale-lead', `## ${RATIONALE_HEADING} starts by saying what is implemented and what had to be decided to implement it, before the first clause`);
  }
  for (const { line, start, end } of quotations) {
    if (!paragraphAbove(lines, start)?.startsWith(WHY_QUOTED)) {
      report(line, 'quote-unexplained', `A quotation follows a paragraph that starts with ${WHY_QUOTED} and says which part of the implementation this clause decides`);
    }
    if (!paragraphBelow(lines, end)?.startsWith(WHAT_IT_DECIDES)) {
      report(line, 'quote-unexplained', `A quotation is followed by a paragraph that starts with ${WHAT_IT_DECIDES} and says what the clause decides and what it leaves open`);
    }
  }
}

/** Report an agreement that does not say when, how and where it was made. */
function lintAgreement(data, at, report) {
  const agreed = data.agreed;
  if (typeof agreed !== 'object' || agreed === null || Array.isArray(agreed)) {
    const why = data.status === 'agreed'
      ? 'An agreed record says how it was agreed'
      : data.assessment === 'needs-choice'
        ? 'A case that needs a choice is built only once agreed'
        : 'A confirmed record says how it was confirmed';
    report(at, 'agreed', `${why}: agreed: { on, how, where, timing }`);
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

/** Report the quotations of a rationale whose source is not one of the specs of the case, and the specs never quoted. */
function lintQuotations(quotations, specs, context, report, specsLine) {
  const quoted = new Set();
  for (const quotation of quotations) {
    if (!quotation.source || !specs.includes(quotation.source)) {
      report(quotation.line, 'quote-source', `A quotation ends with "— <spec> §<section>", one of the specs (${specs.join(', ')})`);
      continue;
    }
    quoted.add(quotation.source);
    lintQuotationWords(quotation, context, report);
  }
  for (const spec of specs) {
    if (typeof spec === 'string' && !quoted.has(spec)) report(specsLine, 'spec-not-quoted', `${spec} is quoted under ## ${RATIONALE_HEADING}, ending with "— ${spec}"`);
  }
}

/**
 * Report a quotation that does not show the words of a spec as they are: its
 * source does not name a section of a spec, the repository keeps no copy of the
 * spec, or the words are not in that section of the copy. The section is the
 * one whose own text holds the words, not a section above it.
 */
function lintQuotationWords({ line, source, text }, context, report) {
  const reference = source === undefined ? undefined : parseSpecReference(source);
  if (!reference?.section) {
    report(line, 'quote-source', 'A quotation shows the words of a spec and ends with the section they are in: "— RFC 6749 §4.1.2"');
    return;
  }
  const { name, section } = reference;
  const file = specFileOf(name);
  const copy = file === undefined ? undefined : context.specText(file);
  if (copy === undefined) {
    report(line, 'spec-copy-missing', `${SPECS_ROOT} has no copy of ${name}${file ? ` (${file})` : ''}: add it, and its name to apps/ledger/specs.mjs`);
    return;
  }
  const { lines, numbers } = specSections(file, copy);
  const words = normalize(text);
  if (sectionText(lines, section, numbers) === undefined) {
    report(line, 'quote-not-in-spec', `${name} has no section ${section}`);
    return;
  }
  if (!words) {
    report(line, 'quote-not-in-spec', `The quotation holds no words of ${source} above its source`);
    return;
  }
  const holding = sectionsHolding(lines, words, numbers);
  if (holding.includes(section)) return;
  report(line, 'quote-not-in-spec', holding.length > 0
    ? `The quotation is in ${name} §${holding.join(', §')}, not in the text of §${section} itself: end it with "— ${name} §${holding[0]}"`
    : `The quotation is not word for word in ${source}: copy the sentences as they are, from ${SPECS_ROOT}/${file}`);
}

/**
 * Report what a record says of a spec without showing its words. Every
 * quotation shows the words of a section as they are; a case checks those under
 * ## 根拠 against its specs. Outside the person's words (## 合意) and the
 * history (## 経緯), text that names a section of a spec, or says how strongly
 * a spec requires something (MUST, SHOULD, MAY), has on the same page a
 * quotation of that section, or of a clause that says that word.
 */
function lintSpecWords({ parts, place }, context, report) {
  const lines = parts.body.split('\n');
  const headings = headingsOf(parts.body);
  const quotations = quotationsIn(lines, parts.bodyLine);
  const headingAt = (at) => headings.filter((heading) => heading.at <= at).at(-1)?.text;
  const rationale = place.kind === 'case' ? sectionOf(parts.body, RATIONALE_HEADING) : undefined;
  const inRationale = (at) => rationale !== undefined && at > rationale.at && at < rationale.end;
  for (const quotation of quotations) {
    // A case checks its rationale against its specs; the person's words in ## 合意 are not a spec.
    if (inRationale(quotation.start) || headingAt(quotation.start) === '合意') continue;
    lintQuotationWords(quotation, context, report);
  }

  const shown = quotations.flatMap(({ source, text }) => {
    const reference = source === undefined ? undefined : parseSpecReference(source);
    return reference?.section ? [{ ...reference, words: normalize(text) }] : [];
  });
  const quoting = new Set(quotations.flatMap(({ start, end }) => Array.from({ length: end - start + 1 }, (_, at) => start + at)));
  const fenced = fencedLines(lines);
  lines.forEach((text, at) => {
    const heading = headingAt(at);
    if (fenced[at] || quoting.has(at) || heading === undefined || UNCHECKED_HEADINGS.includes(heading)) return;
    // Code in the text, and the targets of links, are not what the text says of a spec.
    const prose = text.replace(/`[^`]*`/g, ' ').replace(/\]\([^)]*\)/g, ']');
    for (const match of prose.matchAll(SECTION_MENTION)) {
      const name = specNameBefore(prose.slice(0, match.index));
      const section = match[1];
      const quoted = shown.some((shownSection) => (name === undefined || shownSection.name === name) && (shownSection.section === section || shownSection.section.startsWith(`${section}.`)));
      if (!quoted) {
        report(parts.bodyLine + at, 'spec-not-shown', `The text names ${name ? `${name} ` : ''}§${section}: show the words it relies on in a quotation on this page, ending with "— ${name ?? '<spec>'} §${section}"`);
      }
    }
    for (const [word] of prose.matchAll(REQUIREMENT_WORDS)) {
      if (!shown.some(({ words }) => words.includes(word))) {
        report(parts.bodyLine + at, 'spec-not-shown', `The text says ${word} of a spec: show the clause that says ${word} in a quotation on this page`);
      }
    }
  });
}

/** The violations of the records given as { path, source }, read against the context. */
export function lintLedger(records, context) {
  const works = new Set();
  const plans = new Map();
  const cases = new Map();
  const overviews = new Map();
  for (const { path, source } of records) {
    const place = placeOf(path);
    if (place?.kind === 'work') {
      works.add(place.work);
      overviews.set(place.work, overviewOf(source));
    }
    if (place?.kind === 'plan') plans.set(place.work, [...(plans.get(place.work) ?? []), place.plan]);
    if (place?.kind === 'case') {
      const plan = `${place.work}/${place.plan}`;
      cases.set(plan, [...(cases.get(plan) ?? []), place.name]);
    }
  }
  const ledger = {
    ...context,
    works,
    plansOf: (work) => plans.get(work) ?? [],
    casesOf: (work, plan) => cases.get(`${work}/${plan}`) ?? [],
    overviewOf: (work) => overviews.get(work),
  };
  return records.flatMap((record) => lintRecord(record, ledger));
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

/** The records of the repository, how many there are of each kind, and their violations. */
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
  };
  const count = (kind) => records.filter(({ path }) => placeOf(path)?.kind === kind).length;
  return { records: records.length, works: count('work'), plans: count('plan'), cases: count('case'), violations: lintLedger(records, context) };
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
  const { works, plans, cases, violations } = lintRepository(REPOSITORY_ROOT);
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
    console.log(`Ledger verified: ${works} work(s), ${plans} plan(s), ${cases} case(s).`);
  }
}
