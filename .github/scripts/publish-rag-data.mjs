/**
 * RAG 用のデータ（地図のビルドが書く chunks.jsonl）を、専用のブランチ rag-data に置く。
 *
 *   node .github/scripts/publish-rag-data.mjs <chunks.jsonl のパス>
 *
 * rag-data は、いつも親の無いコミット 1 つだけを持ち、中身は chunks.jsonl だけである。
 * 前のコミットにつなげずに強制 push で置き換えるので、前のデータは履歴にも残らない。
 * main のファイルにしないのは、コードを変える PR のそれぞれが同じファイルを書き換え、競合するためである。
 *
 * 環境変数 GITHUB_SHA（データを作った main のコミット）が main の先でなければ、置き換えない。
 * 古いランを再実行したときに、新しいデータを古いデータで上書きしないためである。
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DATA_BRANCH = 'rag-data';
const DATA_FILE = 'chunks.jsonl';
const SOURCE_BRANCH = 'main';

/** コミットの作者。GitHub Actions が GITHUB_TOKEN で push するコミットの名義にそろえる。 */
const BOT = { name: 'github-actions[bot]', email: '41898282+github-actions[bot]@users.noreply.github.com' };

/**
 * `file` を、リモートの rag-data のただ 1 つのコミットにする。
 * `sha` が main の先でなければ何もせずに false を、置き換えたら true を返す。
 */
export function publishRagData({ repository, file, sha, remote = 'origin', log = console.log }) {
  const git = (args, options = {}) => execFileSync('git', args, { cwd: repository, encoding: 'utf8', ...options }).trim();

  const tip = git(['ls-remote', remote, `refs/heads/${SOURCE_BRANCH}`]).split('\t')[0];
  if (tip !== sha) {
    log(`${sha} は ${SOURCE_BRANCH} の先（${tip || 'なし'}）ではないので、${DATA_BRANCH} を置き換えません。`);
    return false;
  }

  const blob = git(['hash-object', '-w', '--no-filters', '--', file]);
  const tree = git(['mktree'], { input: `100644 blob ${blob}\t${DATA_FILE}\n` });
  const commit = git(['commit-tree', tree, '-m', `chore: replace ${DATA_FILE} with the one of ${SOURCE_BRANCH} at ${sha}`], {
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: BOT.name,
      GIT_AUTHOR_EMAIL: BOT.email,
      GIT_COMMITTER_NAME: BOT.name,
      GIT_COMMITTER_EMAIL: BOT.email,
    },
  });
  git(['push', '--force', remote, `${commit}:refs/heads/${DATA_BRANCH}`]);
  log(`${DATA_BRANCH} を、${SOURCE_BRANCH} の ${sha} の ${DATA_FILE} に置き換えました（${commit}）。`);
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file] = process.argv.slice(2);
  const sha = process.env.GITHUB_SHA;
  if (file === undefined || !sha) {
    console.error('使い方: GITHUB_SHA=<main のコミット> node .github/scripts/publish-rag-data.mjs <chunks.jsonl のパス>');
    process.exit(1);
  }
  publishRagData({ repository: fileURLToPath(new URL('../..', import.meta.url)), file: resolve(file), sha });
}
