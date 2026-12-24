/**
 * 生成される OP のエンドポイントのページを、CLI が持つステップの定義から作る。
 *
 * ページの中身（エンドポイントの要約、ステップの名前と順番、根拠の仕様、生成先のファイル）は、
 * `maronn-oidc explain <framework> --format json` の出力から取る。その出力は、ステップのファイルの
 * `meta` とエンドポイントの定義から作られるので、OP のコードを変えると、ページも同じ内容に変わる。
 * 手で書く説明は、このスクリプトの中の決まった文だけである。
 *
 * 出力先は `src/content/docs/endpoints/` で、Git には入れない（.gitignore）。`build:doc` と `dev:doc` が、
 * astro の前にこのスクリプトを実行する。CLI のビルド（`packages/cli/dist`）が要る。
 *
 * 使い方: node scripts/generate-endpoint-pages.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI_ENTRY = join(PACKAGE_ROOT, '..', '..', 'packages', 'cli', 'dist', 'index.js');
const DOCS_ROOT = join(PACKAGE_ROOT, 'src', 'content', 'docs');
const OUTPUT_DIRECTORY = join(DOCS_ROOT, 'endpoints');

/** 機能の区分（tier）ごとの呼び名。 */
const TIER_LABELS = { stable: '既定で有効', extension: '拡張機能', experimental: 'Experimental 機能' };

/** CLI の `explain --format json` を実行し、その JSON を返す。 */
function explain(framework, enable) {
  const directory = join(tmpdir(), `maronn-oidc-docs-${process.pid}`);
  mkdirSync(directory, { recursive: true });
  const file = join(directory, `${framework}-${enable.length}.json`);
  const flags = enable.length > 0 ? ['--enable', enable.join(',')] : [];
  try {
    execFileSync(process.execPath, [CLI_ENTRY, 'explain', framework, ...flags, '--format', 'json', '-o', file], {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    return JSON.parse(readFileSync(file, 'utf8'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** 機能の ID（`wag-draft-02`）を、フロー文書が使うキー（`wagDraft02`）にする。 */
function featureKeyOf(id) {
  const [head, ...rest] = id.split('-');
  return head + rest.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
}

/** 表のセルに入れる文字列にする（`|` を逃がし、改行を空白にする）。 */
function cell(text) {
  return String(text ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
}

/** 文字列を YAML の二重引用符の文字列にする。 */
function yaml(text) {
  return JSON.stringify(String(text));
}

/** 要約を文に分ける。括弧の中とコードの中の「。」では分けない。 */
function sentencesOf(text) {
  const sentences = [];
  let depth = 0;
  let inCode = false;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '`') inCode = !inCode;
    else if (inCode) continue;
    else if (char === '（' || char === '(') depth += 1;
    else if (char === '）' || char === ')') depth = Math.max(0, depth - 1);
    else if (char === '。' && depth === 0) {
      sentences.push(text.slice(start, index + 1).trim());
      start = index + 1;
    }
  }
  const rest = text.slice(start).trim();
  if (rest) sentences.push(rest);
  return sentences;
}

/** 要約がこの文の数より長いエンドポイントでは、冒頭に 1 文目だけを置き、残りを「振る舞い」の節に箇条書きで並べる。 */
const LEAD_ONLY_ABOVE = 2;

/** 機能のガイドのページがあれば、そのページへの相対リンクを返す。`from` はリンクを書くページの階層の深さ。 */
function featureLink(feature, depth) {
  const up = '../'.repeat(depth);
  for (const section of ['guides', 'experimental']) {
    if (existsSync(join(DOCS_ROOT, section, `${feature.id}.md`))) return `[\`${feature.id}\`](${up}${section}/${feature.id}/)`;
  }
  return `\`${feature.id}\``;
}

/** エンドポイントが生成される条件を、文で返す。 */
function conditionOf(feature) {
  if (!feature) return 'どの構成でも生成される';
  if (feature.tier === 'stable') return `既定で生成される。\`${feature.flag}\` を付けると生成されない`;
  const packages = feature.packages.length > 0 ? `。\`${feature.packages.join('`、`')}\` のインストールが要る` : '';
  return `\`${feature.flag}\` を付けたときに生成される（${TIER_LABELS[feature.tier]}）${packages}`;
}

/** メソッドとパスを `GET /token` の形で返す。 */
function requestLineOf(endpoint) {
  return `${endpoint.methods.join(' / ')} ${endpoint.path}`;
}

/** エンドポイント 1 つのページの Markdown を返す。 */
function endpointPage({ endpoint, nextEndpoint, order, features, flow }) {
  const featureOf = (key) => features.find((feature) => featureKeyOf(feature.id) === key);
  const endpointById = new Map(flow.endpoints.map((item) => [item.id, item]));
  const feature = endpoint.feature ? featureOf(endpoint.feature) : undefined;
  const nextStepModules = new Map((nextEndpoint?.steps ?? []).map((step) => [step.id, step.module]));
  const sameLayout = endpoint.steps.every((step) => nextStepModules.get(step.id) === `_oidc-provider/${step.module}`);
  const branches = endpoint.edges.filter((edge) => edge.kind === 'branch' || (edge.kind === 'flow' && edge.label));
  const hasBranches = branches.length > 0;
  const sentences = sentencesOf(endpoint.summary);
  const behaviours = sentences.length > LEAD_ONLY_ABOVE ? sentences.slice(1) : [];

  const lines = [
    '---',
    `title: ${yaml(`${endpoint.label}（${requestLineOf(endpoint)}）`)}`,
    `description: ${yaml(sentences[0])}`,
    'sidebar:',
    `  order: ${order}`,
    `  label: ${yaml(endpoint.path)}`,
    '---',
    '',
    behaviours.length > 0 ? sentences[0] : endpoint.summary,
    '',
    '| 項目 | 内容 |',
    '| --- | --- |',
    `| パス | \`${endpoint.path}\` |`,
    `| HTTP メソッド | ${endpoint.methods.map((method) => `\`${method}\``).join('、')} |`,
    ...(endpoint.spec ? [`| 根拠の仕様 | ${cell(endpoint.spec)} |`] : []),
    `| 生成される条件 | ${cell(conditionOf(feature))} |`,
    ...(feature ? [`| 機能 | ${featureLink(feature, 2)}：${cell(feature.summary)} |`] : []),
    `| 生成先（Hono、Express、Fastify） | \`${endpoint.module}\` |`,
    ...(nextEndpoint ? [`| 生成先（Next.js） | \`${nextEndpoint.module}\` |`] : []),
    '',
    '## ステップ',
    '',
    'このエンドポイントの処理は、次のステップに分かれている。',
    endpoint.rearrangeable
      ? 'ステップは、表の上から順に実行される。'
      : '画面の流れがステップの順番を決めるので、表の並びは、実行される順と同じとは限らない。',
    ...(hasBranches ? ['条件によって進む先が変わるステップは、「分岐」の表にある。'] : []),
    '「機能」の欄に名前があるステップは、その機能を有効にしたときだけ生成される。',
    '',
    '| ステップ | すること | 根拠の仕様 | 機能 | ファイル |',
    '| --- | --- | --- | --- | --- |',
  ];

  for (const step of endpoint.steps) {
    const stepFeature = step.feature ? featureOf(step.feature) : undefined;
    const nextModule = nextStepModules.get(step.id);
    const modules = sameLayout || !nextModule ? `\`${step.module}\`` : `\`${step.module}\`<br/>Next.js: \`${nextModule}\``;
    lines.push(
      `| \`${step.id}\` | ${cell(step.label)} | ${cell(step.spec)} | ${stepFeature ? featureLink(stepFeature, 2) : ''} | ${modules} |`,
    );
  }
  lines.push('');
  lines.push(`各ステップの関数は、「ファイル」の欄のファイルにある。${sameLayout && nextEndpoint ? 'Next.js では、同じパスが `_oidc-provider/` の下にある。' : ''}`);

  if (hasBranches) {
    lines.push('', '### 分岐', '', '次のステップでは、条件によって進む先が変わる。', '', '| ステップ | 条件 | 進む先 |', '| --- | --- | --- |');
    for (const edge of branches) lines.push(`| \`${edge.from}\` | ${cell(edge.label)} | \`${edge.to}\` |`);
  }

  const errorTargets = [...new Set(endpoint.edges.filter((edge) => edge.kind === 'error').map((edge) => edge.to))];
  if (errorTargets.length > 0) {
    lines.push('', '### 失敗したとき', '', `ステップが失敗すると、${errorTargets.map((id) => `\`${id}\``).join('、')} がエラーのレスポンスで応答する。`);
  }

  const removable = endpoint.steps.filter((step) => step.removable);
  if (removable.length > 0) {
    lines.push(
      '',
      '### 消せるステップ',
      '',
      `${removable.map((step) => `\`${step.id}\``).join('、')} は、フロー文書から外して生成できる（[処理を足す・変える](../../guides/customize/#ステップを消す並べ替える)）。`,
    );
  }

  if (behaviours.length > 0) {
    lines.push('', '## 振る舞い', '', ...behaviours.map((sentence) => `- ${sentence}`));
  }

  const incoming = flow.edges.filter((edge) => edge.to === endpoint.id);
  const outgoing = flow.edges.filter((edge) => edge.from === endpoint.id);
  if (incoming.length + outgoing.length > 0) {
    lines.push('', '## 前後のエンドポイント', '', '| 向き | エンドポイント | 渡るもの |', '| --- | --- | --- |');
    const link = (id) => `[\`${endpointById.get(id).path}\`](../${id}/)`;
    for (const edge of incoming) lines.push(`| 前 | ${link(edge.from)} | ${cell(edge.label)} |`);
    for (const edge of outgoing) lines.push(`| 後 | ${link(edge.to)} | ${cell(edge.label)} |`);
  }

  lines.push(
    '',
    '## 処理を確かめる・変える',
    '',
    `- ステップが呼ぶ関数を core までたどるには、\`maronn-oidc explain ${endpoint.id}\` を実行する。ステップ 1 つを見るときは \`maronn-oidc explain ${endpoint.id}/<ステップ>\` とする。`,
    `- ステップを図にするには、\`maronn-oidc graph --detail steps --endpoint ${endpoint.id}\` を実行する。`,
    '- ステップの後に処理を足す方法と、ステップを書き換える方法は、[処理を足す・変える](../../guides/customize/)にある。',
    '',
  );
  return lines.join('\n');
}

/** エンドポイントの一覧のページの Markdown を返す。 */
function indexPage({ flow, features }) {
  const featureOf = (key) => features.find((feature) => featureKeyOf(feature.id) === key);
  const row = (endpoint) => {
    const feature = endpoint.feature ? featureOf(endpoint.feature) : undefined;
    return `| [\`${endpoint.path}\`](./${endpoint.id}/) | ${endpoint.methods.join(' / ')} | ${cell(endpoint.label)} | ${cell(endpoint.spec)} | ${
      feature ? `\`${feature.flag}\`` : ''
    } |`;
  };
  const isDefault = (endpoint) => !endpoint.feature || featureOf(endpoint.feature)?.tier === 'stable';
  const header = ['| パス | HTTP メソッド | 役割 | 根拠の仕様 | 外す・加える指定 |', '| --- | --- | --- | --- | --- |'];
  const endpointById = new Map(flow.endpoints.map((item) => [item.id, item]));

  return [
    '---',
    'title: エンドポイントの一覧',
    'description: CLI が生成する OP のエンドポイントと、各エンドポイントが処理をどのステップに分けているかの一覧。',
    'sidebar:',
    '  order: 0',
    '  label: 一覧',
    '---',
    '',
    'CLI が生成する OP のエンドポイントを並べる。',
    'パスを開くと、そのエンドポイントが何をするかと、処理を分けたステップの一覧を読める。',
    '',
    'この節のページは、ステップのファイルが持つ定義（`meta`）から、ドキュメントをビルドするたびに作っている。',
    'そのため、ページの内容は、その版の CLI が生成するコードと一致する。',
    'ステップの中の処理は書いていない。中の処理は、生成されたコードか、`maronn-oidc explain` か、[Provider Map](../tools/#provider-map) で読む。',
    '',
    '## 既定で生成されるエンドポイント',
    '',
    ...header,
    ...flow.endpoints.filter(isDefault).map(row),
    '',
    '## 機能を有効にすると増えるエンドポイント',
    '',
    ...header,
    ...flow.endpoints.filter((endpoint) => !isDefault(endpoint)).map(row),
    '',
    '## エンドポイントの間で渡るもの',
    '',
    '| 前のエンドポイント | 後のエンドポイント | 渡るもの |',
    '| --- | --- | --- |',
    ...flow.edges.map((edge) => `| \`${endpointById.get(edge.from).path}\` | \`${endpointById.get(edge.to).path}\` | ${cell(edge.label)} |`),
    '',
    '## ページの読み方',
    '',
    '- ステップ：エンドポイントの処理を 1 段階ずつに分けたもの。生成されたコードでは、ステップ 1 つが関数 1 つで、ファイルも 1 つである。',
    '- 機能：`--enable` と `--disable` で切り替える単位。機能の一覧は [実装している機能](../reference/features/#feature-toggles) にある。',
    '',
  ].join('\n');
}

if (!existsSync(CLI_ENTRY)) {
  console.error(`CLI のビルドが無い（${CLI_ENTRY}）。先に pnpm --filter @maronn-openid-connect/cli build を実行する。`);
  process.exit(1);
}

// 既定の構成の出力から機能の一覧を読み、既定で無効の機能をすべて有効にした構成の出力からページを作る。
const disabledByDefault = explain('hono', []).features.filter((feature) => !feature.enabled).map((feature) => feature.id);
const hono = explain('hono', disabledByDefault);
const nextjs = explain('nextjs', disabledByDefault);
const nextEndpoints = new Map(nextjs.flow.endpoints.map((endpoint) => [endpoint.id, endpoint]));

rmSync(OUTPUT_DIRECTORY, { recursive: true, force: true });
mkdirSync(OUTPUT_DIRECTORY, { recursive: true });
writeFileSync(join(OUTPUT_DIRECTORY, 'index.md'), indexPage(hono));
hono.flow.endpoints.forEach((endpoint, index) => {
  const page = endpointPage({ endpoint, nextEndpoint: nextEndpoints.get(endpoint.id), order: index + 1, features: hono.features, flow: hono.flow });
  writeFileSync(join(OUTPUT_DIRECTORY, `${endpoint.id}.md`), page);
});
console.log(`エンドポイントのページを ${readdirSync(OUTPUT_DIRECTORY).length} 件書いた（${OUTPUT_DIRECTORY}）。`);
