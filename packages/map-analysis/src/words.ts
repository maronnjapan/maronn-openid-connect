/**
 * The words of the nodes of a flow tree, made from the code first: the code
 * of a node on one line, what a condition checks, what a statement does.
 * The comment above a statement and the JSDoc of what a call reaches replace
 * them when there are some (tree.ts), but nothing here needs either, so a
 * function nobody commented still reads.
 */

/** Collapse the whitespace of a text and cut it to a width, with an ellipsis. */
export function shorten(text: string, width = 60): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return [...flat].length <= width ? flat : `${[...flat].slice(0, width - 1).join('')}…`;
}

/** A character of Japanese text (kana, kanji, full-width forms and punctuation). */
const WIDE = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/;

/**
 * The lines of a paragraph on one line: joined with nothing between two
 * Japanese characters (the repository writes a sentence a line), with a
 * space otherwise.
 */
export function joinLines(text: string): string {
  return text.trim().replace(/[ \t]*\n\s*/g, (match: string, offset: number, whole: string) => (WIDE.test(whole[offset - 1] ?? '') && WIDE.test(whole[offset + match.length] ?? '') ? '' : ' '));
}

/** The operators of a comparison, the longest first. */
const COMPARISONS = ['===', '!==', '==', '!=', '>=', '<=', '>', '<'];

/** The words of a comparison operator. */
const COMPARISON_WORDS: Readonly<Record<string, string>> = {
  '===': 'と等しいか',
  '==': 'と等しいか',
  '!==': 'と異なるか',
  '!=': 'と異なるか',
  '>': 'より大きいか',
  '<': 'より小さいか',
  '>=': '以上か',
  '<=': '以下か',
};

/**
 * The places of code outside brackets and strings where an operator starts:
 * `test` is asked at each such index whether one of the operators starts
 * there, and returns its length (0 for none).
 */
function topLevel(text: string, test: (index: number) => number): Array<{ index: number; length: number }> {
  const found: Array<{ index: number; length: number }> = [];
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] as string;
    if (char === '"' || char === "'" || char === '`') {
      for (index += 1; index < text.length && text[index] !== char; index += text[index] === '\\' ? 2 : 1);
      continue;
    }
    if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if (depth === 0) {
      const length = test(index);
      if (length > 0) {
        found.push({ index, length });
        index += length - 1;
      }
    }
  }
  return found;
}

/** The parts of code between its top-level occurrences of an operator (`a && b && c` → a, b, c). */
function splitAt(text: string, operator: string): string[] {
  const places = topLevel(text, (index) => (text.startsWith(operator, index) ? operator.length : 0));
  const parts: string[] = [];
  let from = 0;
  for (const place of places) {
    parts.push(text.slice(from, place.index).trim());
    from = place.index + place.length;
  }
  parts.push(text.slice(from).trim());
  return parts;
}

/** Code without the parentheses around the whole of it (`(a || b)` → `a || b`). */
function unparenthesize(text: string): string {
  let current = text.trim();
  while (current.startsWith('(') && current.endsWith(')')) {
    const inner = current.slice(1, -1);
    // `(a) || (b)` is not one parenthesized expression.
    let depth = 0;
    let closesEarly = false;
    for (const char of inner) {
      if (char === '(') depth += 1;
      else if (char === ')') depth -= 1;
      if (depth < 0) {
        closesEarly = true;
        break;
      }
    }
    if (closesEarly) break;
    current = inner.trim();
  }
  return current;
}

/**
 * What a condition checks, in words (the rules the map has used since its
 * first version): `x === y` is "x が y と等しいか", `!x` is "x が偽として評価されるか",
 * `a.includes(b)` is "a に b が含まれるか". A chain of `&&` (or of `||`) reads
 * part by part, joined by 「かつ」 (「または」). Empty for a condition the rules
 * do not read, a part of a chain included: `??`, `?:`, `&&` and `||` mixed,
 * a call (the comment above it, or the JSDoc of the function it calls, says it).
 */
export function conditionWords(condition: string): string {
  const text = unparenthesize(condition.replace(/\s+/g, ' '));
  for (const [operator, joiner] of [['||', 'または'], ['&&', 'かつ']] as const) {
    const parts = splitAt(text, operator);
    if (parts.length === 1) continue;
    const words = parts.map((part) => singleConditionWords(unparenthesize(part)));
    if (words.some((word) => word === '')) return '';
    if (words.every((word) => word === words[0])) return words[0] as string;
    return words.map((word, index) => (index === words.length - 1 ? word : word.replace(/か$/, '').trim())).join(`、${joiner} `);
  }
  return singleConditionWords(text);
}

/** What one condition checks (see conditionWords): empty for one with `&&`, `||`, `??` or `?:` outside its brackets. */
function singleConditionWords(text: string): string {
  if (topLevel(text, (index) => (['&&', '||', '??'].some((operator) => text.startsWith(operator, index)) ? 2 : text[index] === '?' && text[index + 1] !== '.' ? 1 : 0)).length > 0) return '';
  const includes = /^(!?)([\w.$?]+)\.(includes|startsWith|endsWith|has)\(([^()]*)\)$/.exec(text);
  if (includes) {
    const [, negate, value, method, expected] = includes;
    if (method === 'includes' || method === 'has') return `${value} に ${expected} が${negate ? '含まれないか' : '含まれるか'}`;
    const verb = method === 'startsWith' ? (negate ? '始まらないか' : '始まるか') : negate ? '終わらないか' : '終わるか';
    return `${value} が ${expected} で${verb}`;
  }
  const typeOf = /^typeof (.+?) (===|!==) ['"](\w+)['"]$/.exec(text);
  if (typeOf) return `${typeOf[1]} の型が ${typeOf[3]} ${typeOf[2] === '===' ? 'か' : 'でないか'}`;
  const [comparison] = topLevel(text, (index) => {
    if (text.startsWith('=>', index) || (text[index] === '>' && text[index - 1] === '=')) return 0;
    return COMPARISONS.find((operator) => text.startsWith(operator, index))?.length ?? 0;
  });
  if (comparison !== undefined) {
    const left = text.slice(0, comparison.index).trim();
    const operator = text.slice(comparison.index, comparison.index + comparison.length);
    const right = text.slice(comparison.index + comparison.length).trim();
    if (left === '' || right === '') return '';
    if (right === 'undefined' || right === 'null') {
      const missing = operator === '===' || operator === '==';
      return `${left} が ${missing ? '無いか' : 'あるか'}`;
    }
    return `${left} が ${right} ${COMPARISON_WORDS[operator] as string}`;
  }
  const instance = /^(.+) instanceof (.+)$/.exec(text);
  if (instance) return `${instance[1]} が ${instance[2]} 型の値か`;
  const property = /^(['"]?[\w$]+['"]?) in (.+)$/.exec(text);
  if (property) return `${property[2]} に ${property[1]} プロパティがあるか`;
  const truthy = /^(!?)([\w.$?]+)$/.exec(text);
  if (truthy) return `${truthy[2]} が${truthy[1] ? '偽' : '真'}として評価されるか`;
  return '';
}

/** The endings of a JSDoc that says when a predicate returns true, and the words of the condition before each (「正しければ」 → 「正しい」). */
const PREDICATE_ENDINGS: ReadonlyArray<[RegExp, (base: string) => string]> = [
  [/^(.+?)(?:なら|ならば|であれば|のとき|の場合)、?\s*`?true`?\s*を返す$/, (base) => base],
  [/^(.+?)ければ、?\s*`?true`?\s*を返す$/, (base) => `${base}い`],
  [/^(.+?)れば、?\s*`?true`?\s*を返す$/, (base) => `${base}る`],
  [/^(.+?)えば、?\s*`?true`?\s*を返す$/, (base) => `${base}う`],
  [/^(.+?)か(?:どうか)?を返す$/, (base) => base],
];

/**
 * What a condition that calls one predicate checks, from the JSDoc of the
 * predicate: 「パブリッククライアントなら true を返す。」 is 「パブリッククライアントか」,
 * and with `!` 「「パブリッククライアント」が成り立たないか」. Empty for a JSDoc
 * that does not say when the predicate is true (「クレームを返す。」).
 */
export function predicateWords(doc: string, negated: boolean): string {
  const text = doc.trim().replace(/[。.]$/, '').trim();
  for (const [pattern, base] of PREDICATE_ENDINGS) {
    const match = pattern.exec(text);
    if (match === null) continue;
    const condition = base((match[1] as string).trim());
    return negated ? `「${condition}」が成り立たないか` : `${condition}か`;
  }
  return '';
}

/** The words of a side of a decision. */
export const SIDE_WORDS: Readonly<Record<string, string>> = {
  true: '成立',
  false: '不成立',
  nullish: 'null または undefined',
  defined: '値あり',
  body: '繰り返す',
  skip: '繰り返さない',
  try: '例外なし',
  catch: '例外が起きたとき',
  finally: '最後に必ず',
  default: 'どの case にも当たらない',
};

/** The names a binding pattern binds, in order (`{ a, b: c, ...d }` → a, c, d). */
export function bindingNames(text: string): string[] {
  const names: string[] = [];
  const inner = text.replace(/^[[{]|[\]}]$/g, '');
  for (const part of splitTopLevel(inner)) {
    const entry = part.trim().replace(/^\.\.\./, '');
    if (entry === '') continue;
    const colon = topLevelIndex(entry, ':');
    const target = (colon === -1 ? entry : entry.slice(colon + 1)).split('=')[0]?.trim() ?? '';
    if (target.startsWith('{') || target.startsWith('[')) names.push(...bindingNames(target));
    else if (/^[A-Za-z_$][\w$]*$/.test(target)) names.push(target);
  }
  return names;
}

/** The parts of a list separated by commas outside brackets. */
export function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if ('([{<'.includes(char)) depth += 1;
    else if (')]}>'.includes(char)) depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else current += char;
  }
  if (current.trim() !== '') parts.push(current);
  return parts;
}

/** The index of a character outside brackets, or -1. */
function topLevelIndex(text: string, wanted: string): number {
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] as string;
    if ('([{<'.includes(char)) depth += 1;
    else if (')]}>'.includes(char)) depth -= 1;
    else if (char === wanted && depth === 0) return index;
  }
  return -1;
}

/**
 * What a statement that calls nothing of the catalog does, in a few words:
 * `const { a, b } = ...` takes out a and b, `x.y = ...` sets x.y. Empty when
 * the code says it as well (a call of the framework, for one).
 */
export function actionWords(code: string): string {
  const text = code.replace(/\s+/g, ' ').trim();
  const pattern = /^(?:export\s+)?(?:const|let|var)\s+([{[])/.exec(text);
  if (pattern) {
    // A destructuring: the names up to the bracket that closes the pattern.
    const open = pattern[0].length - 1;
    let depth = 0;
    let close = -1;
    for (let index = open; index < text.length; index += 1) {
      const char = text[index];
      if (char === '{' || char === '[') depth += 1;
      else if (char === '}' || char === ']') {
        depth -= 1;
        if (depth === 0) {
          close = index;
          break;
        }
      }
    }
    const names = close === -1 ? [] : bindingNames(text.slice(open, close + 1));
    return names.length === 0 ? '' : `${names.map((name) => `\`${name}\``).join('、')} を取り出す`;
  }
  const declaration = /^(?:export\s+)?(?:const|let|var)\s+([^=]+?)(?:\s*:\s*[^=]+)?\s*(=|;|$)/.exec(text);
  if (declaration) {
    const target = (declaration[1] as string).trim();
    const names = target.split(',').map((name) => name.trim().split(/\s*:/)[0]?.trim() ?? '').filter((name) => /^[A-Za-z_$][\w$]*$/.test(name));
    if (names.length === 0) return '';
    return declaration[2] === '=' ? `${names.map((name) => `\`${name}\``).join('、')} を求める` : `${names.map((name) => `\`${name}\``).join('、')} を宣言する`;
  }
  const assignment = /^([\w$.[\]'"?]+)\s*(=|\+=|-=|\?\?=|\|\|=|&&=)\s*[^=]/.exec(text);
  if (assignment) return `\`${assignment[1]}\` に入れる`;
  if (/^delete\s/.test(text)) return `\`${shorten(text.slice(7), 40)}\` を消す`;
  if (/^(break|continue)\b/.test(text)) return text.startsWith('break') ? '抜ける' : '次へ進む';
  return '';
}

/** `throw new TokenError(TokenErrorCode.InvalidClient, ...)` → `TokenError(invalid_client)`, with the code the analysis read. */
export function errorWords(name: string, code: string | undefined): string {
  return code === undefined ? name : `${name}(${code})`;
}

/** What the code of a call calls: `verifyClient()`, or `<Layout>` for a component, whose attributes may hold a call of their own. */
export function calledIn(code: string): string {
  const component = /^(?:[^<=]*=\s*)?<([\w$.]+)/.exec(code)?.[1];
  return component === undefined ? code.replace(/\(.*$/, '()') : `<${component}>`;
}
