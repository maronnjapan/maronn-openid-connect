# ② 実行して計る

[全体像](README.md) ｜ ← [① テストを読む](01-read.md) ｜ ② 実行して計る ｜ [③ 結果と関数に結ぶ](03-join.md) →

```mermaid
flowchart LR
  subgraph IN["入力"]
    direction TB
    T["テストコード<br/>*.test.ts と *.spec.ts"]
    F["機能ファイル<br/>*.feature"]
    M["関数カタログ<br/>地図の解析"]
  end
  P1["① テストを読む"]
  P2["② 実行して計る"]
  P3["③ 結果と関数に結ぶ"]
  P4["④ PR の差分と検査"]
  P5["⑤ データを書き出す"]
  P6["⑥ テストのページ"]
  P7["⑦ ビルドと CI"]
  T --> P1
  F --> P1
  M --> P1
  T --> P2
  P1 --> P3
  P2 --> P3
  M --> P3
  P3 --> P4
  P3 --> P5
  P4 --> P5
  P5 --> P6
  P7 -. 順に動かす .-> P2
  P7 -.-> P5
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class P2 here
  class P1,P3,P4,P5,P6,P7 dim
```

| 項目 | 内容 |
|---|---|
| 入力 | テストコード（Vitest のテスト、E2E の spec、機能ファイルから生成したテスト）、環境変数 `MARONN_REACH` と `MARONN_TEST_REPORTS` |
| 出力 | 報告のディレクトリ（テストの結果の JSON と JUnit、テストごとの到達 `reach/*.jsonl`、テストごとの HTTP のやり取り `exchanges/*.jsonl`、行のカバレッジ `lcov.info`） |
| 実装 | `packages/test-reach/src/`（`env.js`、`vitest.js`、`coverage.js`、`vitest-setup.js`、`exchanges.js`、`vitest-reporter.js`、`source-map.js`、`op.js`）、`testReports` を呼ぶ各 `vitest.config.ts`、`apps/hono/src/test-support/record-exchanges.ts`、`tests/e2e/fixtures.ts`、`tests/e2e/reach/`（`config.ts`、`global-setup.ts`、`global-teardown.ts`、`lcov.mjs`）、`tests/e2e/playwright.config.ts`、`tests/steps/playwright.config.ts`、`tests/steps/support/http.ts`、`apps/hono/src/server.ts`、`apps/nextjs/src/instrumentation.ts`、`apps/nextjs/next.config.mjs`<br>作る順：[再現の手順](README.md#再現の手順)の [5](README.md#5-計測と-http-の実行先) |

計り方は、テストが動く場所で二つに分かれる。
Vitest は Istanbul の計数を、E2E は OP のプロセスの V8 の計数を、テストの前後で比べる。

```mermaid
flowchart TB
  S1["②-1 スイッチと<br/>報告のディレクトリ"]
  subgraph VT["Vitest"]
    direction TB
    S2["②-2 Vitest の設定"]
    S3["②-3 Vitest の<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction TB
    S5["②-5 E2E の実行の設定"]
    S6["②-6 OP の中の計測"]
    S7["②-7 E2E の<br/>テストごとの到達"]
    S8["②-8 E2E の<br/>行のカバレッジ"]
  end
  S4["②-4 ソースマップの<br/>読み取り"]
  OUT["報告のディレクトリ"]
  S1 --> S2
  S2 --> S3
  S1 --> S5
  S5 --> S6
  S6 --> S7
  S6 --> S8
  S3 --> OUT
  S7 --> OUT
  S8 --> OUT
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
```

## ②-1 スイッチと報告のディレクトリ

計るかどうかと報告を書く先を、二つの環境変数で決める。

```mermaid
flowchart LR
  S1["②-1<br/>スイッチ"]
  subgraph VT["Vitest"]
    direction LR
    S2["②-2<br/>設定"] --> S3["②-3<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction LR
    S5["②-5<br/>実行の設定"] --> S6["②-6<br/>OP の中の計測"]
    S6 --> S7["②-7<br/>テストごとの到達"]
    S6 --> S8["②-8<br/>行のカバレッジ"]
  end
  S4["②-4<br/>ソースマップ"]
  S1 --> S2
  S1 --> S5
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S1 here
  class S2,S3,S4,S5,S6,S7,S8 dim
```

| 変数 | 値 | 意味 |
|---|---|---|
| `MARONN_REACH` | `1` のときだけ有効 | テストごとの到達を計り、報告も書く |
| `MARONN_TEST_REPORTS` | ディレクトリの絶対パス | 報告を書く先 |

どちらも無ければ、設定は何も足さない。
`pnpm test` と手で起動した OP は、今までと同じに動く。

報告のディレクトリ（`reportsDirectory`）は、次の順で決まる。

1. `MARONN_TEST_REPORTS` が空でなければ、その値（末尾の `/` を一つ除く）
2. 無くて `MARONN_REACH=1` なら、`<リポジトリ>/work/test-reports`
3. どちらも無ければ無し（報告を書かない）

`<リポジトリ>`（`repositoryRoot`）は、`packages/test-reach/src/` から三つ上のディレクトリである。
末尾に `/` を付けない絶対パスで持つ。

`test-reach` の出口と依存、計測した実行のコマンドは、⑦ にある。

- `test-reach` の出口（`./env`、`./source-map`、`./vitest`、`./op` など）：[⑦-1-d](07-build-ci.md#-1-d-export)
- `test-reach` を devDependency に持つパッケージ：[⑦-1-e](07-build-ci.md#-1-e-依存)
- 計測した実行のコマンドと変数：[⑦-5](07-build-ci.md#-5-ci-の-test-ジョブ)

### ②-1-a 報告のファイル

| パス | 中身 | 書く節 |
|---|---|---|
| `vitest/<名前>.json` | Vitest の JSON の報告 | [②-2](#-2-vitest-の設定) |
| `junit/vitest-<名前>.xml` | Vitest の JUnit | [②-2](#-2-vitest-の設定) |
| `coverage/vitest/<名前>/lcov.info` | Vitest の行のカバレッジ | [②-2](#-2-vitest-の設定) |
| `reach/vitest-<名前>.jsonl` | Vitest のテストごとの到達 | [②-3](#-3-vitest-のテストごとの到達) |
| `exchanges/vitest-<名前>.jsonl` | Vitest のテストごとの HTTP のやり取り（今は `app-hono` だけ） | [②-3-d](#-3-d-http-のやり取り) |
| `playwright/<実行先>.json` | E2E の Playwright の JSON | [②-5](#-5-e2e-の実行の設定) |
| `junit/e2e-<実行先>.junit.xml` | E2E の JUnit | [②-5](#-5-e2e-の実行の設定) |
| `playwright/in-process.json` | プロセス内のシナリオの JSON | [②-5](#-5-e2e-の実行の設定) |
| `junit/features-in-process.junit.xml` | プロセス内のシナリオの JUnit | [②-5](#-5-e2e-の実行の設定) |
| `v8/<実行先>/<役>-<pid>-takes.jsonl` | OP の V8 の生の計数 | [②-6](#-6-op-の中の計測) |
| `v8/<実行先>/<役>-<pid>-sources.jsonl` | 計数のスクリプトとソースマップ | [②-6](#-6-op-の中の計測) |
| `access/<実行先>-<役>.log` | OP のアクセスログ | [②-6](#-6-op-の中の計測) |
| `reach/e2e-<実行先>.jsonl` | E2E のテストごとの到達 | [②-7](#-7-e2e-のテストごとの到達) |
| `coverage/e2e/<実行先>/lcov.info` | E2E の行のカバレッジ | [②-8](#-8-e2e-の行のカバレッジ) |

- `<名前>` は、パッケージ名からスコープを除いたもの（`@maronn-openid-connect/app-hono` は `app-hono`）
- `<実行先>` は `hono` か `nextjs`
- `<役>` は OP のインスタンスで、`main`、`xaa`、`dcr`、`rotation` のどれか
- `<pid>` は OP のプロセスの番号

③ が読むのは、`vitest/`、`playwright/`、`reach/`、`exchanges/` である。
`v8/` と `access/` は lcov と到達の行を作る途中のもので、③ は読まない。
JUnit と lcov は、⑦ が Codecov へ上げる。

### ②-1-b 到達の行

**到達の行**は、テスト一つの到達を一行の JSON にしたものである。
Vitest も E2E も、同じ形 `RawReach` で JSONL に書く。

```ts
// packages/test-catalog/src/model.ts
interface RawReach {
  file: string; // テストのファイル。リポジトリからのパス
  path: string[]; // describe の名前。外から順
  title: string; // テストの名前
  target?: string; // 実行先。E2E だけ
  functions: Array<{ file: string; line: number; name?: string }>; // 走った関数の元の位置
  requests?: Array<{ method: string; url: string; status: number; error?: string }>; // E2E だけ
  retry?: number; // 再試行の番号。E2E は毎回（最初は 0）、Vitest は 1 以上のときだけ
  status?: 'passed' | 'failed' | 'skipped';
  tags?: string[]; // Playwright のタグ。E2E だけ
}
```

`functions` の `file` はリポジトリからのパス、`line` は 1 から数えた行である。
同じ `file` と `line` は一つにし、`file` の順（`localeCompare`）、次に `line` の順に並べる。
関数カタログのディレクトリの外の位置は入れない（[②-1-c](#-1-c-関数カタログのディレクトリ)）。

例：`work/test-reports` の計測した実行では、Vitest の 5 パッケージで 4,880 行、E2E は実行先ごとに 122 行である。

### ②-1-c 関数カタログのディレクトリ

到達に残すのは、関数カタログのディレクトリの中のソースの位置だけである。

ディレクトリ（`FUNCTION_ROOTS`）は次の六つで、`.github/scripts/lint-function-docs.mjs` と同じ並びである。

- `packages/core/src`
- `packages/experimental/src`
- `packages/google-login/src`
- `apps/hono/src/oidc-provider`
- `apps/hono/src/web`
- `apps/nextjs/src/app`

`isCatalogSource(path)` は、リポジトリからのパスが次をすべて満たすとき真である。

1. ディレクトリのどれかに `/` を足したもので始まる
2. `/node_modules/` を含まない
3. `/\.(test|spec)\.[cm]?[jt]sx?$/` に合わない
4. `/(^|\/)test-helpers\.ts$/` に合わない
5. `/(^|\/)test-support\//` に合わない

`repositoryPath(file, root)` は、`\` を `/` にし、`<root>/` で始まればその後ろを返す。
始まらなければ無し（リポジトリの外）である。

実装：

- `packages/test-reach/src/env.js`：`reachEnabled`、`reportsDirectory`、`repositoryRoot`、`repositoryPath`、`isCatalogSource`、`FUNCTION_ROOTS`
- `packages/test-catalog/src/model.ts`：`RawReach`

## ②-2 Vitest の設定

各パッケージの `vitest.config.ts` は、`testReports()` の返す値を `test` に広げて、報告と計測を足す。

```mermaid
flowchart LR
  S1["②-1<br/>スイッチ"]
  subgraph VT["Vitest"]
    direction LR
    S2["②-2<br/>設定"] --> S3["②-3<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction LR
    S5["②-5<br/>実行の設定"] --> S6["②-6<br/>OP の中の計測"]
    S6 --> S7["②-7<br/>テストごとの到達"]
    S6 --> S8["②-8<br/>行のカバレッジ"]
  end
  S4["②-4<br/>ソースマップ"]
  S1 --> S2
  S1 --> S5
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S2 here
  class S1,S3,S4,S5,S6,S7,S8 dim
```

```ts
import { testReports } from '@maronn-openid-connect/test-reach/vitest';

export default defineConfig({
  test: {
    include: ['src/**/*.{test,spec}.{js,ts}'],
    ...testReports({ root: import.meta.url, roots: ['packages/core/src'] }),
  },
});
```

```ts
interface TestReportsOptions {
  root: string | URL; // vitest.config の import.meta.url か、パッケージのディレクトリ
  name?: string; // 報告の名前。既定はパッケージ名からスコープを除いたもの
  roots?: string[]; // テストが届く関数カタログのディレクトリ。無ければ報告だけ
  exchanges?: string; // HTTP のやり取りを記録する setup ファイル。パッケージからのパス。無ければ記録しない
  env?: Record<string, string | undefined>; // 既定は process.env
}
```

```mermaid
flowchart LR
  A["testReports を呼ぶ"] --> B{"報告のディレクトリが<br/>あるか"}
  B -->|"無い"| X["空のオブジェクト<br/>設定は変わらない"]
  B -->|"ある"| C["報告を足す<br/>JSON と JUnit"]
  C --> D{"MARONN_REACH=1 で<br/>roots が一つ以上か"}
  D -->|"いいえ"| Y["報告だけ"]
  D -->|"はい"| E["計測を足す<br/>setup ファイル、Istanbul、<br/>到達の行のファイル"]
  E --> F{"exchanges を<br/>渡したか"}
  F -->|"はい"| G["記録を足す<br/>記録の setup ファイル、<br/>やり取りのファイル"]
```

### ②-2-a 返すもの

| キー | 値 | 足す条件 |
|---|---|---|
| `includeTaskLocation` | `true` | 報告を書く |
| `reporters` | 既定のレポーター（`configDefaults.reporters`）、`vitest-reporter.js`、`junit` の順 | 報告を書く |
| `setupFiles` | `vitest-setup.js` の絶対パス。<br>`exchanges` を渡したときは、その後ろに、`exchanges` をパッケージのディレクトリから解いた絶対パス | 計る |
| `fsModuleCache` | `false`（下の「計るときのモジュールのキャッシュ」） | 計る |
| `coverage` | 下の表 | 計る |

やり取りの一覧をテストごとに空にし、`meta` に置くのは到達の setup ファイルで、記録の setup ファイルは一覧に足すものを入れるだけである（[②-3-d](#-3-d-http-のやり取り)）。

`vitest-reporter.js` には、次のオプションを渡す。

| オプション | 値 |
|---|---|
| `outputFile` | `<報告>/vitest/<名前>.json` |
| `repositoryRoot` | パッケージから上へたどり、最初に `pnpm-workspace.yaml` があるディレクトリ（無ければ投げる） |
| `reachFile` | `<報告>/reach/vitest-<名前>.jsonl`（計るときだけ） |
| `exchangesFile` | `<報告>/exchanges/vitest-<名前>.jsonl`（計り、`exchanges` を渡したときだけ） |

`junit` には `{ outputFile: <報告>/junit/vitest-<名前>.xml }` を渡す。

パッケージのディレクトリは、`root` が URL か `file:` で始まればパスに直し、`/\.[cm]?[jt]s$/` に合えばその親とする。
合わなければ、末尾の `/` を除いたそれ自身である。
`<名前>` は、そのディレクトリの `package.json` の `name` から `/^@[^/]+\//` を除いたものである。

`includeTaskLocation` は、JSON の報告の各テストに行と列を付ける。
③ はこれを読まない（[作らなくてよいもの](README.md#作らなくてよいもの)）。

| `coverage` のキー | 値 |
|---|---|
| `enabled` | `true` |
| `provider` | `'istanbul'` |
| `instrumenter` | `sourceMappedInstrumenter`（下の「入力のソースマップを残す計数の入れ方」） |
| `include` | `roots` のディレクトリごとの `<パッケージからの相対パス>/**/*.{js,jsx,ts,tsx,mjs,mts}`（相対パスが空なら `.`） |
| `exclude` | `**/node_modules/**`、`**/dist/**`、`**/*.d.ts`、`**/*.test.*`、`**/*.spec.*`、`**/test-helpers.ts`、`**/test-support/**` |
| `allowExternal` | `true`（`../core/src` のような、パッケージの外のディレクトリも含める） |
| `reporter` | `[['lcovonly', { file: 'lcov.info', projectRoot: <リポジトリ> }]]`（lcov のパスをリポジトリからにする） |
| `reportsDirectory` | `<報告>/coverage/vitest/<名前>` |
| `reportOnFailure` | `true`（テストが落ちても lcov を書く） |

#### 入力のソースマップを残す計数の入れ方

Istanbul が計数のオブジェクトに書く位置は、Vite が変換した後のコードの座標である。
setup ファイルと記録はワーカーの中で計数を読むので、元のソースの行へ戻すための入力のソースマップ（`inputSourceMap`）が、ワーカーの中の計数のオブジェクトに要る（[②-3-b](#-3-b-元の位置)）。

Vitest 5.1.2 の istanbul のプロバイダーは、入力のソースマップを計数のオブジェクトに入れず（`createInstrumenter` の `inputSourceMap: false`）、本体のプロセスに持つ。
そのままでは、ワーカーが書く位置は変換後のコードの行になる。Vite が落としたコメントと型の行の分だけ、元の行より小さくなる。

そこで計るときは、`coverage.instrumenter` に `sourceMappedInstrumenter` を渡す。
`@vitest/istanbul-lib-instrument` の `createInstrumenter` を、プロバイダーが自分の計数に使うのと同じオプション（`produceSourceMap: true`、`autoWrap: false`、`esModules: true`、`compact: false`、`ignoreLines: true`、`combineSourceMaps: false`）と、Vitest が渡す実行時のオプション（計数を置くグローバルなど）で呼び、`inputSourceMap` だけを `true` にする。
`packages/test-reach` は、そのために `@vitest/istanbul-lib-instrument` を devDependency に持つ。

#### 計るときのモジュールのキャッシュ

Vitest は、変換したモジュールをディスク（`node_modules/.vitest-cache`）に残し、次の実行で使う（`fsModuleCache`、既定は `true`）。
キャッシュの鍵は計数のプロバイダーの名前と版を含むが、`instrumenter` は含まない。
計る実行がほかの実行の残したモジュール（入力のソースマップを持たない計数）を読まないように、また自分のモジュールをほかの実行に残さないように、計るときは `fsModuleCache` を `false` にする。

### ②-2-b パッケージごとのディレクトリ

| パッケージ | `roots` |
|---|---|
| `packages/core` | `packages/core/src` |
| `packages/experimental` | `packages/experimental/src`、`packages/core/src` |
| `packages/google-login` | `packages/google-login/src`、`packages/core/src` |
| `apps/hono` | `apps/hono/src/oidc-provider`、`apps/hono/src/web`、`packages/core/src`、`packages/experimental/src`、`packages/google-login/src` |
| `apps/nextjs` | `apps/nextjs/src/app`、`packages/core/src`、`packages/experimental/src`、`packages/google-login/src` |
| `packages/cli`、`packages/map-analysis`、`packages/test-catalog`、`packages/test-reach`、`apps/map`、`apps/tests` | なし（報告だけを書く） |

`exchanges` を渡すのは `apps/hono` だけで、値は `./src/test-support/record-exchanges.ts` である（[②-3-d](#-3-d-http-のやり取り)）。

アプリとパッケージのテストは、エイリアスでほかのパッケージの `src` を読むので、そのディレクトリも計る。
計る 5 パッケージは、devDependency に `@vitest/coverage-istanbul` を持つ。

`core`、`experimental`、`google-login` は、自前の `coverage`（`provider: 'v8'`）を先に書いている。
`testReports()` を `test` の最後に広げるので、計るときはその `coverage` を丸ごと置き換える。

実装：

- `packages/test-reach/src/vitest.js`：`testReports`、`sourceMappedInstrumenter`、`packageDirectory`、`workspaceRoot`、`packageName`
- `packages/*/vitest.config.ts`
- `apps/*/vitest.config.ts`
- `packages/test-reach/vitest.config.js`

## ②-3 Vitest のテストごとの到達

Istanbul の関数の計数をテストの前後で比べ、増えた関数をそのテストの到達とする。

```mermaid
flowchart LR
  S1["②-1<br/>スイッチ"]
  subgraph VT["Vitest"]
    direction LR
    S2["②-2<br/>設定"] --> S3["②-3<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction LR
    S5["②-5<br/>実行の設定"] --> S6["②-6<br/>OP の中の計測"]
    S6 --> S7["②-7<br/>テストごとの到達"]
    S6 --> S8["②-8<br/>行のカバレッジ"]
  end
  S4["②-4<br/>ソースマップ"]
  S1 --> S2
  S1 --> S5
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S3 here
  class S1,S2,S4,S5,S6,S7,S8 dim
```

```mermaid
sequenceDiagram
  participant R as Vitest の本体とレポーター
  participant W as ワーカー
  participant S as setup ファイル
  participant G as Istanbul の計数
  participant T as テスト
  R->>R: onInit で到達の行のファイル（とやり取りのファイル）を空にする
  R->>W: テストファイルを渡す
  W->>G: 計測つきのコードを読み込む
  S->>G: beforeEach で関数の計数を写し、やり取りの一覧を空にする
  W->>T: テストを走らせる
  T->>G: 走った関数の計数が増える
  S->>G: afterEach で写しと比べる
  S->>W: 増えた関数を task.meta.reach に、やり取りを task.meta.exchanges に置く
  W->>R: テストの結果と meta を送る
  R->>R: onTestCaseResult で到達の行（とやり取りの行）を一行足す
```

やり取りの一覧に足すのは、アプリの setup ファイルが入れる記録である（[②-3-d](#-3-d-http-のやり取り)）。
記録を入れないパッケージでは一覧はいつも空で、`meta.exchanges` を置かない。

差分がそのテストのものになるのは、次の理由による。

- リポジトリのテストは `concurrent` を使わないので、ワーカーの中で一つずつ走る
- テストの間、計数は増えるだけである
- `isolate`（既定）ではテストファイルごとにグローバルが作り直されるが、無効でも差分は同じになる

テストファイルを読み込むときに走る関数は、最初のテストの写しより前に数えられる。
そのため、どのテストの到達にもならない。

### ②-3-a 前後の比べ方

Istanbul の計数は `globalThis.__VITEST_COVERAGE__` にある。
変換後のファイルのパスを鍵に、次の形を持つ。

```ts
interface FileCoverage {
  path: string; // 変換後のファイルの絶対パス
  fnMap: Record<string, { name?: string; decl?: { start: Position }; loc?: { start: Position } }>;
  f: Record<string, number>; // fnMap の鍵ごとの呼ばれた回数
  inputSourceMap?: { sources?: Array<string | null>; sourceRoot?: string; mappings?: string };
}
interface Position { line: number; column: number } // line は 1 から、column は 0 から
```

```ts
beforeEach(() => {
  before = snapshot(); // ファイルごとに { coverage, counts: { ...coverage.f } }
  resetExchanges(); // ②-3-d
});

afterEach(({ task }) => {
  task.meta.reach = reachedSince(before);
  const exchanges = takeExchanges();
  if (exchanges.length > 0) task.meta.exchanges = exchanges;
});

function reachedSince(earlier) {
  const reached = new Map(); // `${file}:${line}` → { file, line, name? }
  for (const [path, coverage] of Object.entries(globalThis.__VITEST_COVERAGE__ ?? {})) {
    const previous = earlier.get(path);
    // テストの間に置き換わった計数は 0 から比べる
    const counts = previous?.coverage === coverage ? previous.counts : {};
    for (const [key, count] of Object.entries(coverage.f)) {
      if (!(count > (counts[key] ?? 0))) continue;
      const entry = coverage.fnMap[key];
      const start = entry && functionStart(coverage, entry); // ②-3-b
      if (!start || reached.has(`${start.file}:${start.line}`)) continue;
      const name = functionName(entry); // `(anonymous_5)` の形の名前は落とす
      reached.set(`${start.file}:${start.line}`, { ...start, ...(name ? { name } : {}) });
    }
  }
  return [...reached.values()];
}
```

`meta.reach` の `file` は絶対パスである。
リポジトリからのパスにするのはレポーターである（[②-3-c](#-3-c-レポーター)）。

### ②-3-b 元の位置

関数の位置は Vite が変換した後のコードの座標なので、`inputSourceMap` で元のソースに戻す。

1. 候補は、あるものだけで、`decl.start`（関数の宣言の名前）、次に `loc.start`（関数の始まり）の順とする
2. `inputSourceMap.mappings` が無ければ、`{ file: coverage.path, line: 最初の候補の line }`
3. あれば、候補の順に `originalPositionFor(map, line, column)`（[②-4-b](#-4-b-位置の引き方)）を引き、最初に引けたものを採る
4. どれも引けなければ、その関数を捨てる

元の `source` は、次の規則で絶対パスにする（`sourcePath`）。

| `source` の形 | 絶対パス |
|---|---|
| `file://` で始まる | `file://` を除き、`decodeURIComponent` する |
| `/` で始まる | そのまま |
| ほか | 変換後のファイルのディレクトリから解く（`..` で一つ上がり、`.` と空は飛ばす） |

ソースマップは、計数のオブジェクトごとに一度だけ読む（`WeakMap`）。

位置の引き方は `coverage.js` にあり、HTTP のやり取りの記録（[②-3-d](#-3-d-http-のやり取り)）も同じものを使う。

| 関数 | すること |
|---|---|
| `originalPosition(coverage, start)` | 一つの位置を元の `{ file, line, column }` にする（マップが無ければそのまま、引けなければ無し） |
| `functionStart(coverage, entry)` | 上の 1 から 4 で、関数の元の `{ file, line }` を求める |
| `functionName(entry)` | `(anonymous_<数>)` の形を除いた関数の名前 |
| `sourcePath(source, generated)` | 上の表の規則で、元の `source` を絶対パスにする |
| `sourceMapOf(coverage)` | 計数のオブジェクトのソースマップを一度だけ読む |

setup ファイルも `coverage.js` も `exchanges.js` も、`node:fs` と `node:path` を使わない。
`core` と `experimental` のワーカーは、`edge-runtime` の環境で動くからである。
ファイルを書くのは、本体のプロセスのレポーターである。

### ②-3-c レポーター

レポーター（`TestReportsReporter`）は Vitest の `JsonReporter` を継ぎ、本体のプロセスで動く。

| 時 | すること |
|---|---|
| 作るとき | `super({ outputFile, filterMeta })` の `filterMeta` で、JSON の報告に `meta.reach` と `meta.exchanges` を入れない |
| `onInit` | `reachFile` と `exchangesFile` のあるものを、親のディレクトリを作って空のファイルにする |
| `onCoverage` | 何もせず、JSON の報告に計数の表を入れない（lcov が持つ） |
| `onTestCaseResult` | `reachFile` があり、`meta.reach` が配列なら、`rawReachOf` の一行を足し、その行の関数を元のソースと照らす（下の「到達とソースの照合」）。<br>`exchangesFile` があり、`meta.exchanges` が空でない配列なら、`rawExchangesOf` の一行を足す（[②-3-d](#-3-d-http-のやり取り)） |
| `onTestRunEnd` | `JsonReporter` の報告を書いた後、照合に落ちた関数が一つでもあれば、エラーを投げて実行を失敗させる |

`rawReachOf(testCase, reached, root)` は、到達の行を次のように作る。

| フィールド | 値 |
|---|---|
| `file` | `testCase.module.moduleId` をリポジトリからのパスにしたもの（外なら絶対パスのまま） |
| `path` | `testCase.parent` から `type` が `suite` の間たどった名前（外から順） |
| `title` | `testCase.name`（`it.each` は値を入れた後の名前） |
| `functions` | `reached` のうち、リポジトリの中にあり `isCatalogSource` が真のもの（[②-1-b](#-1-b-到達の行) の順） |
| `retry` | `testCase.diagnostic()?.retryCount`（1 以上のときだけ） |
| `status` | `testCase.result().state`（`passed`、`failed`、`skipped` のときだけ） |

`skip` のテストはフックが走らず `meta.reach` が無いので、行を書かない。

例（`work/test-reports/reach/vitest-core.jsonl` の一行）：

```json
{"file":"packages/core/src/signing-key.test.ts","path":["createCachedSigningKeyProvider"],"title":"should call the base provider on first call","functions":[{"file":"packages/core/src/signing-key.ts","line":216,"name":"createCachedSigningKeyProvider"},{"file":"packages/core/src/signing-key.ts","line":223}],"status":"passed"}
```

名前の無い二つ目は、返すオブジェクトのメソッド `getSigningKeys`（223 行）である。
Istanbul は、オブジェクトやクラスのメソッドを `(anonymous_5)` のような名前で数える。
setup ファイルは、この形の名前を落とす。
③ は、その行を含む最も内側のフレームに引く。

#### 到達とソースの照合

③ は到達の行を、名前ではなく位置でフレームに引く。
位置が元のソースの行に戻っていないと、テストは別の関数に結び付くか、どの関数にも結び付かない。
どちらも実行は成功したまま進み、PR の「関連するテスト」の検査が、テストを足した関数を「関連するテストが無い」と数えて落ちる。
Vitest を 5.1.2 に上げたときに、入力のソースマップがワーカーから消えて、この形で壊れた。

そこでレポーターは、到達の行を書くたびに、名前のある関数を元のソースと照らす（`misplacedFunctions`）。
Istanbul が名前を付ける関数の位置は、その名前の位置である。その行に名前が単語として無い関数を、照合に落ちたものとする。ソースを読めないとき、行がソースの終わりより後のときも落とす。
名前の無い関数は照らさない。

実行の終わりに、落ちた関数が一つでもあれば、件数と最初の 5 件を書いたエラーを投げる（`reachOutOfStep`）。
Vitest はレポーターのエラーを未処理のエラーとして表示し、0 でない終了コードで終わる。
計る実行（CI の `test` ジョブの `pnpm run test:ci`）がその場で落ちるので、依存の更新で計測が壊れたときは、その更新の PR で分かる。

| 関数 | すること |
|---|---|
| `misplacedFunctions(functions, linesOf)` | 到達の行の関数のうち、名前があり、その行のソースに名前が無いもの |
| `reachOutOfStep(misplaced)` | 落ちた関数があるときのエラー（無ければ `undefined`） |

### ②-3-d HTTP のやり取り

テストがアプリに送ったリクエストと、返った応答と、アプリが答える間に走ったコードを、テストごとに記録する。
③ がこれをテストごとに読み、⑤ がエンドポイントの道筋（ケース）に結んで、ケースのリクエストの例にする（[⑤-11](05-data.md#-11-ケースのファイル)）。

記録するのは、`testReports` に `exchanges` を渡したパッケージだけである（[②-2-a](#-2-a-返すもの)）。
今は `apps/hono` だけで、API のテストが `app.request(url, init)` で送るものを記録する。
Next.js の API のテストは、書き出したルートハンドラーを直に呼ぶので、まだ記録しない。
記録するには、ハンドラーを `(request) => handler(request, context)` の形で `recordExchange` に渡す包み（`recordHandler(method, handler)`）を足す。

```mermaid
sequenceDiagram
  participant T as テスト
  participant H as 記録する Hono
  participant X as recordExchange
  participant G as Istanbul の計数
  participant A as アプリの fetch
  T->>H: app.request(url, init)
  H->>H: 元の request に代わりの fetch を渡し、作る Request を受け取る
  H->>X: Request と、本物の fetch で送る関数
  X->>X: Request の写しから本文を読む
  X->>G: 文、分岐、関数の計数を写す
  X->>A: Request を送る
  A->>G: 走ったコードの計数が増える
  A-->>X: 応答
  X->>X: 応答の写しから本文を読む
  X->>G: 写しと比べる
  X->>X: やり取りをテストの一覧に足す
  X-->>T: 応答（本文はそのまま読める）
```

#### 差し替え

`request` は `Hono` のインスタンスのフィールドなので、クラスを差し替える。
アプリの setup ファイル `apps/hono/src/test-support/record-exchanges.ts` が、`vi.mock` で `Hono` を `recordingHono` の子クラスにする。

```ts
vi.mock('hono', async (importOriginal) => {
  const { recordingHono } = await import('@maronn-openid-connect/test-reach/exchanges');
  return recordingHono(await importOriginal<typeof import('hono')>());
});
```

- `vi.mock` は、アプリの中の setup ファイルに置く。<br>`packages/` の下の setup ファイルの `vi.mock` を、Vitest はアプリのテストに当てない
- 子クラスは、作られたときに `request` を包む（`recordRequests`）。<br>`basePath` が作るアプリ（Hono は親のクラスで作る）も包む
- 包んだ `request` は、最初に呼び出しの履歴を写す（`callerSites`、[送った行](#送った行)）。<br>`await` の後では、呼んだテストの行が履歴に無いからである
- 包んだ `request` は、元の `request` を一度、引数を受け取るだけの `fetch` で呼ぶ（`sentBy`）。<br>Hono が作る Request（パスだけなら `http://localhost` に解いたもの）と、`fetch` への残りの引数を得る
- その Request を、アプリの本物の `fetch` に同じ引数で渡す
- 元の `request` が `fetch` を呼ばなければ投げる。<br>Hono の作りが変わったことを、計測した実行の失敗で知らせる
- `src/test-support` は関数カタログの外で、CLI も写さない

`express` と `fastify` に組み込むテスト（`web/*/apply.test.ts`）では、組み込みのコードが OP の Hono の `request` を呼ぶので、その分も記録される。
ただし、その `request` はフレームワークが後で呼ぶコールバックの中から呼ばれるので、呼び出しの履歴にテストの行が無い。
⑤ は、そのやり取りをテストの例にもテストの「送ったリクエスト」にもしない（[送った行](#送った行)）。
`WebRouter`（`web/web-router.ts`）は Hono ではないので、その単体のテストは記録しない。

#### 一つのやり取り

`recordExchange(request, send, from)` は、一つの送信を次の順に記録する（`from` は、呼んだ側が呼んだときに写した呼び出しの履歴）。

1. 記録を足す一覧を、始めたときのテストのものに決める
2. Request に本文があれば写し（`clone()`）を取り、その本文を読む（アプリは元の本文を全部読める）
3. ほかのやり取りが送信中なら、自分とそのやり取りの両方に `overlapped` の印を付ける
4. 計測されたどのファイルも、文（`s`）、分岐（`b`）、関数（`f`）の計数を写す（`countersNow`）
5. `send(request)` で送る。投げたら、その値を持っておく
6. 応答があれば、写しから本文を読む
7. 計数を写しと比べ、増えたものを元の位置にする（`ranSince`）
8. やり取りを一覧に足す（`from` が空でなければ、それも置く）
9. 送信が投げていれば同じ値を投げ、そうでなければ応答を返す

- 応答の本文を計数を比べる前に読むのは、ストリームの本文では、読む間にアプリのコードが走るからである
- 本文は 16 KiB（16,384 バイト）で切り、`truncated: true` を付ける。<br>切り目にかかる多バイトの文字は入れない
- 本文の無いものと空のものには、`body` を置かない。<br>本文を読めなかったとき（ストリームの失敗）も置かず、テストは同じ失敗に会う
- 写しの読みを途中で止めても、テストとアプリが読む元の本文は止まらない
- 終わる前にテストが終わったやり取りは、どのテストの行にも入らない（一覧はもう渡してある）
- `beforeAll` で送ったものは、最初のテストの `beforeEach` で一覧が空になるので、どのテストにも入らない

テストは一つずつ走るが、一つのテストが `Promise.all` で同時に送ることはある。
そのときは計数が混ざるので、重なったやり取りの両方に印を付ける。
⑤ は、印のあるやり取りを結ばない。

#### 送った行

`callSites(stack)` は、送ったときに作った `Error` の `stack` を、フレームごとの `[場所, 行]` にする（内側から順）。
`callerSites` が `Error.stackTraceLimit` を一時 64 にして呼ぶ（既定の 10 では、ヘルパーとランナーの間でテストの行に届かないことがある）。

- V8 の `at 名前 (場所:行:列)`、`at 場所:行:列`、その前の `async ` を読む
- `file://` の URL はパスにし、モジュールに付いた `?v=…` のようなクエリは取る
- `packages/test-reach/src/` のフレーム（記録するコード自身）、`node_modules` のもの、絶対パスでない場所（`node:`、内部）は捨てる
- 続く同じ場所と同じ行は一つにする

Vitest はソースマップを当てた履歴を作るので、行はテストのファイルの元の行である。
`await` を挟む非同期の関数のフレームも V8 が残すので、`const response = await exchangeCode();` のように、テストがヘルパーを通して送ったものも、テストの行に届く。
フレームワークが後で呼ぶコールバック（`setImmediate` や `process.nextTick` で回るもの）の中から送ったものは、テストの行に届かない。

レポーターは、場所をリポジトリからのパスにし、リポジトリの外のものを捨てる（`repositorySites`）。
どの行がテストの行かは ⑤ が決める（[⑤-11-b の「送った行」](05-data.md#送った行)）。

例：トークンのテストの `should stop accepting an online refresh token once its login session has ended` が 378 行で `refresh(...)` を呼ぶと、`from` は `[["apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts", 56], [同じファイル, 66], [同じファイル, 378]]` になる（56 行は `post`、66 行は `refresh` のヘルパー）。

#### 走ったもの

`ranSince(before)` は、ファイルの計数のオブジェクトごとに比べる。
写した後に置き換わったもの、新しく読み込まれたものは、0 から比べる。

| 種類 | 増えたもの | 元の位置 | 形 |
|---|---|---|---|
| 文 `s` | `s[k]` | `statementMap[k].start` | `[行, 列, 増えた数]` |
| 分岐 `b` | `b[k]` のどれか | `branchMap[k].loc.start`（`loc` の無いものは捨てる） | `[行, 列, 種類, 位置ごとの増えた数]` |
| 関数 `f` | `f[k]` | `functionStart`（[②-3-b](#-3-b-元の位置)） | `[行, 名前]` か `[行]` |

- 元の位置は `originalPosition` で引き、引けないものは捨てる。<br>行は 1 から、列は 0 から数える
- 鍵は元のソースの絶対パスである。<br>レポーターがリポジトリからのパスにし、`isCatalogSource` の真のものだけを残す
- 同じ元の位置の文は一つにし、増えた数の大きい方を採る（変換が一つの文を分けたとき）
- 同じ位置、同じ種類、同じ数の位置を持つ分岐は一つにし、位置ごとに大きい方を採る
- 関数は行ごとに一つにする
- どれも位置の順に並べ、ファイルはパスの順に並べる

分岐の種類と位置は、Istanbul のものそのままである。

| 種類 | 位置 | 位置ごとの数 |
|---|---|---|
| `if` | `if` の字句 | `[成り立った, 成り立たない]`（`else` が無くても二つ） |
| `switch` | `switch` の字句 | `case` ごと（`default` も、書いた位置に） |
| `binary-expr` | 最初の項（`??`、`\|\|`、`&&`） | 項ごと。<br>右の項を評価したかで、どちらに進んだかが分かる |
| `cond-expr` | 条件の式（`?:`） | `[成り立った, 成り立たない]` |
| `default-arg` | 既定値を持つ引数 | 既定値を使った回数 |

文の位置は Istanbul の文の始まりで、`const x = 式` では `式` の始まりである。

#### やり取りの行

レポーターは、やり取りのあったテストごとに、`exchanges/vitest-<名前>.jsonl` に一行を書く（`rawExchangesOf`）。
テストの名前の付け方（`file`、`path`、`title`）は、到達の行と同じである。

```ts
interface RawExchanges {
  file: string; // テストのファイル。リポジトリからのパス
  path: string[]; // describe の名前。外から順
  title: string; // テストの名前
  exchanges: RawExchange[]; // 終わった順
}

interface RawExchange {
  request: { method: string; url: string; headers: Array<[string, string]>; body?: string; truncated?: true };
  response?: { status: number; statusText?: string; headers: Array<[string, string]>; body?: string; truncated?: true };
  overlapped?: true; // ほかのやり取りと重なった
  error?: string; // 送信が投げた値（`TypeError: …`）。このとき response は無い
  from?: Array<[string, number]>; // 送った呼び出しの履歴。リポジトリからのパスと行、内側から順（送った行）
  ran: Record<string, { s: Array<[number, number, number]>; b: Array<[number, number, string, number[]]>; f: Array<[number, string] | [number]> }>;
}
```

- `url` は、送った絶対 URL（クエリを含む）である
- ヘッダーは、名前を小文字にし、`Headers` の並べる順（名前の順）で持つ
- `statusText` は、空でないときだけ置く

例（`exchanges/vitest-app-hono.jsonl` の一行を縮めたもの。`ran` は `pipeline.ts` の分岐と関数だけを残した）：

```json
{
  "file": "apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts",
  "path": ["tokenApp", "refresh_token grant"],
  "title": "should rotate the refresh token and re-issue the tokens with the auth_time of the first authentication",
  "exchanges": [
    {
      "request": {
        "method": "POST",
        "url": "https://op.example.com/token",
        "headers": [["authorization", "Basic Y2xpZW50LTE6Y2xpZW50LTEtc2VjcmV0LXZhbHVl"], ["content-type", "application/x-www-form-urlencoded"]],
        "body": "grant_type=refresh_token&refresh_token=7etWLC_R3TbqqcTgdt7UlCiCwi0r4U4ad2GqLa5m6NI"
      },
      "response": { "status": 200, "headers": [["cache-control", "no-store"], ["content-type", "application/json"]], "body": "{\"access_token\":\"eyJ…\"}" },
      "ran": {
        "apps/hono/src/oidc-provider/endpoints/token/pipeline.ts": {
          "b": [[51, 4, "if", [0, 1]], [55, 4, "if", [0, 1]], [81, 6, "binary-expr", [1, 0]]],
          "f": [[41]]
        }
      }
    }
  ]
}
```

`[51, 4, "if", [0, 1]]` は、`if (clientCredentialsResponse) return clientCredentialsResponse;` が成り立たなかったことを表す。
`[81, 6, "binary-expr", [1, 0]]` は、`refreshTokenRequest ?? (await validateAuthorizationCodeGrant(...))` の右の項を評価しなかったことを表す。
authorization_code の要求では、同じ分岐が `[1, 1]` になる。
`[41]` は、41 行の名前の無い関数（`tokenApp.post('/', async (c) => …)` のハンドラー）である。

例：計測した実行では、`app-hono` の 1,827 テストのうち 211 テストが、246 のやり取りを送る（約 1.9 MB）。
重なったもの、投げたもの、本文を切ったものは無い。

実装：

- `packages/test-reach/src/vitest-setup.js`：`snapshot`、`reachedSince`
- `packages/test-reach/src/coverage.js`：`coverageNow`、`originalPosition`、`functionStart`、`functionName`、`sourcePath`、`sourceMapOf`
- `packages/test-reach/src/exchanges.js`：`recordExchange`、`callSites`、`callerSites`、`countersNow`、`ranSince`、`bodyText`、`resetExchanges`、`takeExchanges`、`recordingHono`、`recordRequests`、`sentBy`
- `packages/test-reach/src/vitest-reporter.js`：`TestReportsReporter`、`rawReachOf`、`rawExchangesOf`、`repositorySites`、`describePath`、`testKeyOf`、`catalogRan`
- `apps/hono/src/test-support/record-exchanges.ts`

## ②-4 ソースマップの読み取り

生成後の位置から元のソースの位置を求める読み取りを、import の無い JavaScript で持つ。
Vitest の `edge-runtime` のワーカーでも、Node でも動かすためである。

```mermaid
flowchart LR
  S1["②-1<br/>スイッチ"]
  subgraph VT["Vitest"]
    direction LR
    S2["②-2<br/>設定"] --> S3["②-3<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction LR
    S5["②-5<br/>実行の設定"] --> S6["②-6<br/>OP の中の計測"]
    S6 --> S7["②-7<br/>テストごとの到達"]
    S6 --> S8["②-8<br/>行のカバレッジ"]
  end
  S4["②-4<br/>ソースマップ"]
  S1 --> S2
  S1 --> S5
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S4 here
  class S1,S2,S3,S5,S6,S7,S8 dim
```

| 関数 | 入力 | 出力 | 使う節 |
|---|---|---|---|
| `decodeMappings(mappings)` | `mappings` の文字列 | 行ごとのセグメントの配列 | [②-3](#-3-vitest-のテストごとの到達)、[②-6](#-6-op-の中の計測)、[②-8](#-8-e2e-の行のカバレッジ) |
| `encodeMappings(lines)` | 行ごとのセグメントの配列 | `mappings` の文字列 | `flattenSourceMap` |
| `decodeSourceMap(map)` | `.map` の JSON か `inputSourceMap` | `{ sources, sourceRoot?, names, lines }` | [②-3](#-3-vitest-のテストごとの到達)、[②-6](#-6-op-の中の計測)、[②-8](#-8-e2e-の行のカバレッジ) |
| `originalPositionFor(map, line, column)` | 1 からの行と 0 からの列 | 元の `{ source, line, column }` | [②-3](#-3-vitest-のテストごとの到達) |
| `firstOriginalPositionIn(map, start, end)` | 生成後の範囲 | 範囲の中の最初の元の位置 | [②-6](#-6-op-の中の計測) |
| `flattenSourceMap(map)` | `sections` を持つソースマップ | 一枚のソースマップ | [②-6](#-6-op-の中の計測)、[②-8](#-8-e2e-の行のカバレッジ) |

**セグメント**は `[生成の列, ソースの番号, 元の行, 元の列, 名前の番号]` の数の配列で、どれも 0 から数える。
長さは 1、4、5 のどれかで、長さ 4 以上のものだけが元の位置を持つ。

### ②-4-a mappings の読み方

1. 文字を `A-Za-z0-9+/` の並びの番号（6 ビット）にし、ほかの文字なら投げる
2. 数の n 文字目（0 から）の下の 5 ビットを、`5n` ビット上げて足す
3. 32 のビットが立っていれば、次の文字へ続ける
4. 32 のビットの無い文字で一つの数が終わり、その最下位のビットが符号、残りが絶対値になる
5. `,` でセグメントを、`;` で行を区切る
6. 生成の列は同じ行の前のセグメントからの差で、行が変わると 0 から数え直す
7. ソースの番号、元の行、元の列、名前の番号は、マップ全体の前のセグメントからの差である
8. 各行のセグメントを、生成の列の順に並べる

例：`AAAA,EAAE;AACA,IAAI` は、`[[0,0,0,0],[2,0,0,2]]` と `[[0,0,1,2],[4,0,1,6]]` の二行になる。

`encodeMappings(lines)` は、その逆を行う。
`flattenSourceMap`（[②-4-c](#-4-c-索引つきのソースマップ)）が使うので、読み戻して同じセグメントになる必要がある。

1. 各行のセグメントを、生成の列の順に並べる
2. 上の 6 と 7 と同じ差を取る（列は行ごとに 0 から）
3. 差 `v` を、負なら `(-v << 1) | 1`、ほかは `v << 1` にする
4. 下から 5 ビットずつ文字にし、後ろに続きがある文字には 32 のビットを立てる
5. セグメントを `,` で、行を `;` でつなぐ

### ②-4-b 位置の引き方

| 関数 | 採るセグメント | 採ったもののソースが `null` か無いとき |
|---|---|---|
| `originalPositionFor(map, line, column)` | `line` の行で、列が `column` 以下の最後のもの（無ければ `column` より後の最初のもの） | ほかを見ずに無しを返す |
| `firstOriginalPositionIn(map, start, end)` | `start` から `end` の前までの最初のもの（範囲の前には戻らない） | それを飛ばし、次のセグメントを見る |

どちらも、元の位置を持たないセグメント（長さ 1）は見ない。
返す `source` には、`sourceRoot` を `/` で終わる形にして前に付ける。
返す `line` は 1 から、`column` は 0 から数える。

`firstOriginalPositionIn` が前に戻らないのは、バンドルが関数の最初の文字ではなく、最初の字句に対応を書くからである。
前に戻ると、コメントやほかのモジュールの終わりに当たる。

### ②-4-c 索引つきのソースマップ

Turbopack は、`sections` を持つ索引つきのソースマップを書く。
`flattenSourceMap(map)` は、これを一枚のマップにする。

1. `sections` が無ければ、そのまま返す
2. 各 section の `map` を、先に平らにする
3. `sources` に、section の `sourceRoot`（`/` で終わる形）を前に付けたものを足していく
4. `sourcesContent` を同じ順に足していく（無ければ `null`）
5. `names` を足していく
6. 各セグメントの行に `offset.line` を足し、section の最初の行だけ列に `offset.column` も足す
7. ソースの番号と名前の番号に、それまでの `sources` と `names` の数を足す
8. `{ version: 3, sources, sourcesContent, names, mappings }` を返す

実装：`packages/test-reach/src/source-map.js`（`decodeMappings`、`encodeMappings`、`decodeSourceMap`、`originalPositionFor`、`firstOriginalPositionIn`、`flattenSourceMap`）

## ②-5 E2E の実行の設定

`tests/e2e/reach/config.ts` は、実行先と計るかどうかを決め、Playwright の設定に足すものを返す。

```mermaid
flowchart LR
  S1["②-1<br/>スイッチ"]
  subgraph VT["Vitest"]
    direction LR
    S2["②-2<br/>設定"] --> S3["②-3<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction LR
    S5["②-5<br/>実行の設定"] --> S6["②-6<br/>OP の中の計測"]
    S6 --> S7["②-7<br/>テストごとの到達"]
    S6 --> S8["②-8<br/>行のカバレッジ"]
  end
  S4["②-4<br/>ソースマップ"]
  S1 --> S2
  S1 --> S5
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S5 here
  class S1,S2,S3,S4,S6,S7,S8 dim
```

### ②-5-a 実行先

| `E2E_OP_PACKAGE` | 実行先（`target`） | 計るか |
|---|---|---|
| 無し、または `@maronn-openid-connect/app-hono` | `hono` | 計る |
| `@maronn-openid-connect/app-nextjs` | `nextjs` | 計る |
| `@maronn-openid-connect/sample-hono-cloudflare` など | スコープと `sample-` を除いた名前（`hono-cloudflare`） | 計らない |

計る（`reachOn`）のは、`MARONN_REACH=1` で、OP が二つのアプリのどちらかのときである。
`test-reach` を起動するのは二つのアプリだけで、サンプルは CLI が生成したコードだからである。

到達の行のファイル（`reachFile`）は `<報告>/reach/e2e-<実行先>.jsonl` である。
報告のディレクトリが無ければ、空の文字列になる。

### ②-5-b 設定に足すもの

| 関数 | 返すもの | 条件（満たさなければ空） |
|---|---|---|
| `reportReporters()` | `['json', { outputFile: <報告>/playwright/<実行先>.json }]` と `['junit', { outputFile: <報告>/junit/e2e-<実行先>.junit.xml }]` | 報告のディレクトリがある |
| `reachRun()` | `{ workers: 1, globalSetup, globalTeardown }` | `reachOn` |
| `reachEnv(role, issuer)` | OP のインスタンスに渡す環境変数（[②-5-c](#-5-c-op-のインスタンス)） | `reachOn` で、報告のディレクトリがある |

`playwright.config.ts` は、`reporter` の `list` と `html` の後に `reportReporters()` を足し、`reachRun()` を設定に広げる。
ワーカーを一つにするのは、OP の計数とアクセスログを、テストごとに切り分けるためである。
`retries` は、CI で 2、手元で 0 である。

`globalSetup`（`reach/global-setup.ts`）は、到達の行のファイルを空にする。
ワーカーでなく本体で空にするのは、Playwright が失敗の後に新しいワーカーを立てるからである。
`globalTeardown` は [②-8](#-8-e2e-の行のカバレッジ) で扱う。

### ②-5-c OP のインスタンス

`reachEnv(role, issuer)` は、OP のインスタンス一つの環境変数を作り、そのインスタンスを記録する。

1. 制御のポートは、`issuer` のポート（無ければ `https:` で 443、ほかで 80）に 1 を足した数
2. アクセスログは `<報告>/access/<実行先>-<role>.log`
3. `{ role, issuer: issuer の origin, control, accessLog }` を `process.env.MARONN_REACH_OPS` の JSON の配列に入れ、同じ `role` のものは置き換える
4. 次の環境変数を返す

| 変数 | 値 |
|---|---|
| `MARONN_REACH` | `1` |
| `MARONN_TEST_REPORTS` | 報告のディレクトリ |
| `MARONN_REACH_PORT` | 制御のポート |
| `MARONN_REACH_TARGET` | 実行先 |
| `MARONN_REACH_ROLE` | `role` |
| `MARONN_REACH_ACCESS_LOG` | アクセスログのパス |

ワーカーは `MARONN_REACH_OPS` を受け継ぎ、`reachOps()` で読む。

`playwright.config.ts` の `webServer` は、インスタンスごとに `pnpm --filter <OP> start` を走らせ、その `env` の最後に `reachEnv` を広げる。

| 役 | 起動する OP | issuer |
|---|---|---|
| `main` | いつも | `E2E_ISSUER`（無ければ `http://<ホスト>:<E2E_OP_PORT、既定 3010>`） |
| `xaa` | 二つのアプリと `sample-hono-cloudflare` | `E2E_XAA_ISSUER`（無ければ `http://<ホスト>:<E2E_XAA_OP_PORT、既定 3040>`） |
| `dcr` | 二つのアプリ、`sample-hono-cloudflare`、`sample-express-flyio` | `E2E_DCR_ISSUER`（無ければ `http://<ホスト>:<E2E_DCR_OP_PORT、既定 3050>`） |
| `rotation` | `apps/hono` と四つの sample | `E2E_ROTATION_ISSUER`（無ければ `http://<ホスト>:<E2E_ROTATION_OP_PORT、既定 3060>`） |

`<ホスト>` は `E2E_HOST`、無ければ `127.0.0.1` である。
制御のポートは issuer の URL から決まり、`*_PORT` の変数からではない。
`test:e2e:app-hono` は 3410、`test:e2e:app-nextjs` は 3510 を、`E2E_OP_PORT` と `E2E_ISSUER` の両方に設定する。
そのため、制御のポートは `main` が 3411 か 3511、`xaa` が 3041、`dcr` が 3051、`rotation` が 3061 になる。

`reuseExistingServer` は CI の外で真なので、手元では起動中の OP が使い回される。
計測の無い OP が使い回されたときは、[②-7](#-7-e2e-のテストごとの到達) の fixture がテストを落とす。

`tests/e2e` の `test:e2e:app-hono` と `test:e2e:app-nextjs` は、OP をビルドし、`bddgen` の後に `playwright test` を走らせる。
`MARONN_REACH=1` のまま走らせると、Next.js のビルドも計るためのビルドになる（[②-6-a](#-6-a-計測を始める場所)）。

### ②-5-d 機能ファイルのテスト

機能ファイルのシナリオは、タグで二つの設定に分かれ、報告の置き場もそれで決まる。

| シナリオのタグ | 設定 | 到達 | 報告 |
|---|---|---|---|
| `@http` | `tests/e2e/playwright.config.ts` の project `http` | 計る | E2E と同じ `playwright/<実行先>.json`、`junit/e2e-<実行先>.junit.xml`、`reach/e2e-<実行先>.jsonl` |
| `@hono`、`@nextjs` | `tests/steps/playwright.config.ts` の project `in-process-hono` と `in-process-nextjs` | 計らない | `playwright/in-process.json` と `junit/features-in-process.junit.xml` |

`@http` の報告の `<実行先>` は、その E2E の実行の実行先（`hono` か `nextjs`）である。
③ は、`@http` のシナリオの結果と到達を、その実行先のものにする。

`@http` のテストは、`tests/steps/support/http.ts` が `mergeTests(target, reach)` で作る。
`reach` は `tests/e2e/fixtures.ts` の `test` なので、E2E の spec と同じに到達を記録する。
その到達の行の `file` は、`bddgen` が生成した `tests/e2e/.features-gen/http/…/*.feature.spec.js` である。
③ は、シナリオを `file` でなく `@id:` のタグで引く（[③-2-a](03-join.md#-2-a-引き当ての索引)）。

プロセス内の設定は、報告のディレクトリを自分で決める。

```ts
// tests/steps/playwright.config.ts
const reports = process.env['MARONN_TEST_REPORTS']
  ?? (process.env['MARONN_REACH'] === '1' ? new URL('../../work/test-reports', import.meta.url).pathname : undefined);
```

この規則は、`reportsDirectory`（[②-1](#-1-スイッチと報告のディレクトリ)）と三つの点で違う。

| 場合 | プロセス内の設定 | `reportsDirectory` |
|---|---|---|
| `MARONN_TEST_REPORTS` が空の文字列 | そのまま使う | 無いとみなす |
| `MARONN_TEST_REPORTS` の末尾の `/` | 残す | 一つ除く |
| 無くて `MARONN_REACH=1` | 設定のファイルから `../../work/test-reports` の URL の `pathname`（デコードしない） | `<リポジトリ>/work/test-reports`（`fileURLToPath` でデコードしたパス） |

二つの project の結果は一つのファイルに入り、③ は project の名前から実行先を読む。

E2E の spec は、`test` を `tests/e2e/fixtures.ts` から取る。
`@playwright/test` の `test` では到達が記録されないので、⑦ の lint が見張る。

実装：

- `tests/e2e/reach/config.ts`：`target`、`reachOn`、`reachFile`、`reportReporters`、`reachRun`、`reachEnv`、`reachOps`
- `tests/e2e/reach/global-setup.ts`
- `tests/e2e/playwright.config.ts`
- `tests/steps/playwright.config.ts`
- `tests/steps/support/http.ts`
- `tests/e2e/package.json`：`test:e2e:app-hono`、`test:e2e:app-nextjs`

## ②-6 OP の中の計測

OP のプロセスは V8 の precise coverage を取り、テストごとに計数を消して読む口を、別のポートに開く。

```mermaid
flowchart LR
  S1["②-1<br/>スイッチ"]
  subgraph VT["Vitest"]
    direction LR
    S2["②-2<br/>設定"] --> S3["②-3<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction LR
    S5["②-5<br/>実行の設定"] --> S6["②-6<br/>OP の中の計測"]
    S6 --> S7["②-7<br/>テストごとの到達"]
    S6 --> S8["②-8<br/>行のカバレッジ"]
  end
  S4["②-4<br/>ソースマップ"]
  S1 --> S2
  S1 --> S5
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S6 here
  class S1,S2,S3,S4,S5,S7,S8 dim
```

OP に Istanbul を使わないのは、計測の変換を差し込む先が、OP の起動の仕方で違うからである。
hono のアプリは `tsx` で動き、ライブラリは tsc が書いた `packages/*/dist` から読む（[②-6-a](#-6-a-計測を始める場所)）。
Next.js は、`next build`（Turbopack）がサーバーのコードをバンドルする。
V8 の計数はランタイムが持つので、同じ口で両方の OP を計れる。

```mermaid
sequenceDiagram
  participant C as Playwright の本体
  participant O as OP のプロセス
  participant G as global setup と teardown
  participant W as ワーカー
  C->>C: reachEnv で OP ごとの環境を作る
  C->>O: webServer で main、xaa、dcr、rotation を起動する
  O->>O: startReach が計測と制御のポートを始める
  C->>G: global setup が到達の行のファイルを空にする
  loop テストごと、ワーカーは一つ
    W->>O: reset、テスト、collect（②-7）
  end
  C->>G: global teardown が lcov を書く（②-8）
  C->>O: OP を止める
```

Playwright は、`webServer` を起動してから `globalSetup` を、`globalTeardown` の後に `webServer` を止める。

### ②-6-a 計測を始める場所

計測は、OP がアプリのモジュールを読む前に、`startReach`（[②-6-b](#-6-b-startreach-の手順)）で始める。
V8 がアプリのモジュールを最初の行から数えるためである。
設計書の「確かめたこと」では、遅れて始めると走らなかった関数が結果から抜け、lcov がそれを走ったと数えた。

| OP | 始める場所 | 呼び方 |
|---|---|---|
| hono | `apps/hono/src/server.ts`（`start` は `tsx src/server.ts`） | `startReach({ target: 'hono' })` |
| Next.js | `apps/nextjs/src/instrumentation.ts` の `register()`（`next start` が呼ぶ） | `startReach({ target: 'nextjs', accessLog: true })` |

`apps/hono/src/server.ts` は、次の順に動く。

1. `MARONN_REACH=1` なら、`@maronn-openid-connect/test-reach/op` を動的に import し、`startReach` を待つ
2. `./app.js` と `./settings.js` を動的に import して、アプリを作る
3. 計るときは、アプリを `withAccessLog`（[②-6-g](#-6-g-アクセスログ)）で包んでから `serve` する

hono の OP の中で、ライブラリは `packages/*/dist` の JavaScript として動く。
`core`、`experimental`、`google-login` の `exports` が `./dist/` を指すからである（`core` は `./dist/index.js`）。
tsc は `sourceMap: true` で隣に `.js.map` を書き、[②-6-e](#-6-e-スクリプトの読み方) と [②-6-f](#-6-f-走った関数) はそれで `packages/*/src` に戻す。
`test:e2e:app-hono` は、先にアプリの `build`（ライブラリの tsc）を走らせて、これらを作る。

ソースマップの無い `dist` では、そのスクリプトは関数カタログのコードを含まないとみなされる（[②-6-e](#-6-e-スクリプトの読み方)）。
そのため、hono の OP の到達に `packages/*/src` が出なくなる。

`register()` は、次の順に動く。

1. `NEXT_RUNTIME` が `nodejs` でなければ戻る
2. `MARONN_REACH=1` なら、`import(/* webpackIgnore: true */ /* turbopackIgnore: true */ '@maronn-openid-connect/test-reach/op')` で読み、`startReach` を待つ
3. `registerDevelopmentData()` を呼ぶ

Next.js の import の注釈は、`test-reach` をバンドルせず、実行時に解くためである。

`apps/nextjs/next.config.mjs` は、`MARONN_REACH=1` でビルドするときだけ、次を足す。

```js
experimental: { serverSourceMaps: true, serverMinification: false }
```

サーバーのコードのソースマップで、計数を `app/` と `packages/*/src` の行に戻す。
縮めないので、位置は関数の位置になり、V8 は関数をソースと同じ名前で呼ぶ。

### ②-6-b startReach の手順

`startReach` は、計測のセッションと制御のポートを、決まった順に用意する。

```ts
startReach(options?: {
  port?: number; // 既定は MARONN_REACH_PORT
  target?: string; // 既定は MARONN_REACH_TARGET、無ければ 'op'
  role?: string; // 既定は MARONN_REACH_ROLE、無ければ 'main'
  accessLog?: boolean | string; // 文字列ならそのパス、true なら MARONN_REACH_ACCESS_LOG
  env?: Record<string, string | undefined>; // 既定は process.env
}): Promise<{ port: number; close(): Promise<void> } | undefined>;
```

1. `MARONN_REACH` が `1` でなければ、何もせず `undefined` を返す
2. `port` が正の整数でなければ、`MARONN_REACH=1 needs MARONN_REACH_PORT, the control port of the reach` を投げる
3. 生の計数のディレクトリ `<報告>/v8/<target>/` を作る（報告のディレクトリが無ければ `<報告>` は `<リポジトリ>/work/test-reports`）
4. その中の `<role>-` で始まるファイルを消し、`<role>-<pid>-takes.jsonl` と `<role>-<pid>-sources.jsonl` を空で作る
5. `process.setSourceMapsEnabled(true)` で、`findSourceMap` がソースマップを返すようにする
6. `node:inspector/promises` の `Session` をつなぎ、`Profiler.enable`、`Debugger.enable`、`Debugger.setSkipAllPauses({ skip: true })`、`Profiler.startPreciseCoverage({ callCount: true, detailed: true })` を順に送る
7. `accessLog` があれば、アクセスログを始める（[②-6-g](#-6-g-アクセスログ)）
8. 制御のポートを `127.0.0.1` で開く

古い `<role>-` のファイルを消すのは、[②-8](#-8-e2e-の行のカバレッジ) がディレクトリのファイルを全部読むからである。
`Debugger` を有効にするのは、`tsx` がメモリに置く生成後のコードを `Debugger.getScriptSource` で得るためである。
このスレッドが止まると再開する者がいないので、`setSkipAllPauses` で止まらないようにする。

`close()` は、ポートを閉じ、`Profiler.stopPreciseCoverage` を送って、セッションを切る。

### ②-6-c 制御のポート

`Profiler.takePreciseCoverage` は、前の呼び出しからの計数を返し、計数を 0 に戻す。
この一回を**取り出し**と呼ぶ。
テストの前に取り出して捨て、後にもう一度取り出せば、そのテストの計数だけが残る。

| 要求 | すること | 応答 |
|---|---|---|
| `POST /reset` | 取り出して捨てる | `200 { target, role }` |
| `POST /collect` | 取り出し、走った関数を返す | `200 { target, role, functions }` |
| ほかの要求 | 何もしない | `404 {"error":"not_found"}` |
| 取り出しに失敗したとき | | `500 { error: スタック }` |

応答はどれも `Content-Type: application/json` である。
受けるのは、メソッドが POST で、URL がちょうど `/reset` か `/collect` の要求だけである。
クエリの付いた URL（`/collect?x=1`）は 404 になる。
ポートを開けなければ、`startReach` は listen のエラーで投げる。

取り出しは Promise の列で一つずつ行い、`reset` と `collect` が交わらないようにする。
`functions` は `[{ file, line, name? }]` で、[②-1-b](#-1-b-到達の行) と同じ規則で並べる。

### ②-6-d 一回の取り出し

一回の取り出しは、スクリプトを一つずつ見て、全部を見た後に takes の行を書く。

```mermaid
flowchart TB
  A["takePreciseCoverage<br/>スクリプトごとの計数"]
  subgraph PER["スクリプトごと"]
    direction TB
    B{"走った関数があり<br/>関数カタログのコードを<br/>含むか"}
    C["行のカバレッジ用の<br/>関数を残す ②-8-a"]
    D{"collect か"}
    F["走った関数を<br/>元の位置に戻す ②-6-f"]
    N{"次のスクリプトが<br/>あるか"}
    B -->|"はい"| C
    C --> D
    D -->|"collect"| F
    D -->|"reset"| N
    F --> N
    B -->|"いいえ<br/>飛ばす"| N
  end
  G["残したスクリプトがあれば<br/>takes に一行を足す"]
  H["走った関数を返す"]
  A --> B
  N -->|"ある"| B
  N -->|"無い"| G
  G --> H
```

「走った関数がある」は、`ranges[0].count` が 1 以上の関数が一つでもあることである。
最初の分岐を通ったスクリプトは、残す関数が空でも takes の行に入る。
takes の一行は次の形である。

```ts
// <役>-<pid>-takes.jsonl の一行。取り出しごとに一つ
interface Take {
  kind: 'reset' | 'collect';
  at: number; // Date.now()
  scripts: Array<{ scriptId: string; url: string; functions: FunctionCoverage[] }>;
}
// V8 の形
interface FunctionCoverage {
  functionName: string;
  isBlockCoverage: boolean;
  ranges: Array<{ startOffset: number; endOffset: number; count: number }>; // [0] が関数の全体
}
```

行のカバレッジ用には、`functionsForLines`（[②-8-a](#-8-a-取り出しに残す関数)）が残す関数を、さらに絞る。
残すのは、`startOffset` が 0 か、関数カタログの範囲（`spans`）に重なるものである。
バンドルには React や Next.js も入っているからである。

ファイルは取り出しのたびに、その場で足して書く（`appendFileSync`）。
Playwright は実行の終わりに、OP が受け取れるシグナル無しで OP を止めるからである。

### ②-6-e スクリプトの読み方

スクリプトは、`scriptId` ごとに一度だけ読み、覚えておく（`scriptOf`）。

1. `url` が `file://` でないか、リポジトリの外か、`/node_modules/` を含めば、知らないスクリプトとする
2. `Debugger.getScriptSource` で生成後のコードを得る
3. `findSourceMap(url)`、無ければ `findSourceMap(path)` でソースマップを得る
4. 関数カタログのコードを含むか（`catalog`）を、下の表で決める
5. `catalog` なら、関数カタログのソースに戻る範囲（`spans`）を求める
6. `catalog` なら、sources のファイルに一行を足す

| ソースマップ | `catalog` が真になる条件 | `spans` |
|---|---|---|
| 無い | スクリプトのファイルが `isCatalogSource` | ファイルの全体 `[0, コードの長さ)` |
| ある | `sources`（`sections` の中も）のどれかが、`sourcePathOf` で関数カタログのソースに戻る | 平らにしたマップ（[②-4-c](#-4-c-索引つきのソースマップ)）からの `spansOf` |

```ts
interface Script {
  url: string;
  path: string; // スクリプトの絶対パス
  source: string; // 生成後のコード
  lineStarts: number[]; // 各行の始まりのオフセット
  map?: DecodedSourceMap; // catalog のときだけ
  catalog: boolean;
  spans: Array<[number, number]>; // 関数カタログのソースに戻る範囲。終わりを含まない
}
```

ソースマップの `source` は、次の規則で絶対パスにする（`sourcePathOf`）。

| `source` の形 | 絶対パス |
|---|---|
| `file://` で始まる | `fileURLToPath` |
| `/^[a-z-]+:\/\/\/?\[project\]\/(.*)$/` に合う（Turbopack） | `<リポジトリ>/` に、残りを `decodeURIComponent` して付ける |
| ほかの `/^[a-z-]+:/`（`webpack://next/...` など） | 無し |
| ほか | 生成後のファイルのディレクトリから、`decodeURIComponent` して解く |

`spansOf(map, lineStarts, keeps)` は、範囲を次のように作る。

1. マップの行を順に見て、生成後のコードの行を越えたら止める
2. 元の位置を持ち、ソースが `keeps` に合うセグメントごとに、範囲を作る
3. 範囲の始まりは、そのセグメントの位置である
4. 終わりは、同じ行の次のセグメントの位置である（元の位置やソースは問わない）
5. 次のセグメントが無ければ次の行の始まり、それも無ければ始まり + 1 を終わりとする
6. 前の範囲の終わりが今の始まり以上なら、前の範囲の終わりを大きいほうに延ばす
7. そうでなければ、長さを 1 以上にして足す

`meets(spans, range)` は、`range` と重なる範囲があるかを二分探索で答える。
範囲はどれも終わりを含まない。
`range.startOffset` より後で終わる最初の範囲が、`range.endOffset` より前で始まれば重なる。

| `spans` が `[[0, 10], [20, 40]]` のときの `range` | 重なるか |
|---|---|
| 5 から 8 | 重なる |
| 10 から 20 | 重ならない（`[0, 10)` は 10 を含まない） |
| 15 から 25 | 重なる |

sources のファイルの一行は次の形である。

```ts
// <役>-<pid>-sources.jsonl の一行。関数カタログのコードを含むスクリプトごとに一度
interface ScriptSource {
  scriptId: string;
  url: string;
  sourceFile?: string; // ディスクのファイルが生成後のコードと同じとき（Turbopack のチャンク、packages/*/dist）
  source?: string; // そうでないとき（tsx がメモリに置くコード）
  sourceMapFile?: string; // 末尾の sourceMappingURL がファイルを名指し、それがあるとき
  sourceMap?: object | null; // そうでないとき（findSourceMap の payload）
}
```

`sourceMapFile` は、ソースマップがあるときだけ、コードの末尾 1,024 文字の `/\/\/[#@] sourceMappingURL=([^\s'"]+)\s*$/` から取る。
`data:` の URL は名指しとみなさない。
`file://` の URL はパスに直し、ほかはスクリプトのディレクトリから `decodeURIComponent` して解く。
ディスクにあるものは、写さずにファイルを名指す（Turbopack のチャンクは数 MB ある）。

例：`work/test-reports` の hono の `main` では、313 のスクリプトのうち 81 が `packages/*/dist` のファイルを名指す。
残る 232 は `apps/hono/src` のもので、`source` と `sourceMap` を行に持つ。

### ②-6-f 走った関数

`collect` の取り出しは、スクリプトの関数のうち、次のどれにも当たらないものを走った関数とする。

| 除く関数 | 理由 |
|---|---|
| `ranges[0]` が無いか、その `count` が 0 | 走っていない |
| `startOffset` が 0 | モジュールの最上位 |
| `functionName` が `<` で始まる | クラスのフィールドの初期化（`<instance_members_initializer>`、`<static_initializer>`） |
| `spans` に重ならない | 関数カタログの外のコード |
| その位置のコードが `(__turbopack_context__` で始まる | Turbopack がモジュールを包む関数 |
| 元の位置が無いか、関数カタログの外 | 元のソースに戻せないか、戻した先が関数カタログでない |

元の位置（`originalOf`）は次のように求める。

1. `startOffset` と `endOffset` を、0 から数えた行と列にする（`lineStarts` の二分探索）
2. ソースマップがあれば、行に 1 を足した `firstOriginalPositionIn(map, 始まり, 終わり)`（[②-4-b](#-4-b-位置の引き方)）で元の位置を引き、`sourcePathOf` で絶対パスにする
3. ソースマップが無ければ、スクリプトのパスと、始まりの行に 1 を足した行
4. リポジトリからのパスにし、`isCatalogSource` が真なら `{ file, line }` とする

`name` は、`functionName` が空でなければその値である。
同じ `file` と `line` は、最初のものだけを残す。

### ②-6-g アクセスログ

アクセスログは、OP の HTTP の応答ごとに一行を書く。
ブラウザに見えない要求、E2E の RP（`tests/e2e/apps/client.mjs`）が裏で送る `/token` などを知るためである。

| OP | 書くところ | 方法 |
|---|---|---|
| hono | `apps/hono/src/server.ts` の `withAccessLog` | アプリの前に置いた `hono/logger` の `-->` で始まる行から色（`/\x1b\[[0-9;]*m/g`）を除き、`Date.now()` と空白を前に付けて足す |
| Next.js | `op.js`（`startReach({ accessLog: true })`） | `node:diagnostics_channel` の `http.server.response.finish` を購読し、制御のポート以外の応答ごとに一行を足す |

どちらも、始めにファイルを空にする。
行の形は次のとおりで、hono は後ろに所要時間（`18ms`）が付く。

```text
<epoch ミリ秒> --> <メソッド> <パスとクエリ> <ステータス>
1794041669571 --> GET /authorize?response_type=code&client_id=e2e-client&... 302 5ms
```

### ②-6-h 生成物からの切り離し

計測の口は、CLI が生成するコードに入らない。

- `server.ts` と `instrumentation.ts` は、CLI が写すディレクトリ（`include` の `oidc-provider`、`web`、`app`）の外にある
- どちらも `MARONN_REACH=1` のときだけ、`test-reach` を動的に import する
- `test-reach` は devDependency である
- `packages/cli/src/__tests__/test-reach-isolation.test.ts` が、テンプレートに `test-reach` の名と `server.ts`、`instrumentation.ts` が無いことを確かめる
- 同じテストが、どのフレームワーク、DB（`sql`、`kv`）、機能の組み（既定と全部）の生成物にも `test-reach` の名が無いことを確かめる

実装：

- `apps/hono/src/server.ts`：`withAccessLog`
- `apps/hono/package.json`：`start`、`build`
- `apps/nextjs/src/instrumentation.ts`：`register`
- `apps/nextjs/next.config.mjs`
- `packages/test-reach/src/op.js`：`startReach`、`take`、`scriptOf`、`originalOf`、`sourcePathOf`、`spansOf`、`meets`、`functionsForLines`、`sourceMapFileOf`
- `packages/cli/src/__tests__/test-reach-isolation.test.ts`

## ②-7 E2E のテストごとの到達

`tests/e2e/fixtures.ts` の `test` は、各テストの前後に全部の OP の計数を消して読み、リクエストの列と合わせて到達の行を書く。

```mermaid
flowchart LR
  S1["②-1<br/>スイッチ"]
  subgraph VT["Vitest"]
    direction LR
    S2["②-2<br/>設定"] --> S3["②-3<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction LR
    S5["②-5<br/>実行の設定"] --> S6["②-6<br/>OP の中の計測"]
    S6 --> S7["②-7<br/>テストごとの到達"]
    S6 --> S8["②-8<br/>行のカバレッジ"]
  end
  S4["②-4<br/>ソースマップ"]
  S1 --> S2
  S1 --> S5
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S7 here
  class S1,S2,S3,S4,S5,S6,S8 dim
```

```mermaid
sequenceDiagram
  participant F as reach の fixture
  participant O as OP の制御のポート
  participant B as ブラウザと request
  participant A as OP のアプリ
  participant L as アクセスログ
  participant J as 到達の行のファイル
  F->>O: 全部の OP に POST /reset
  O-->>F: 200
  F->>F: 記録を始め、開始の時刻を取る
  B->>A: テストの本体が要求を送る
  A->>L: 応答ごとに一行
  A-->>B: 応答
  B->>F: 応答を記録する
  F->>F: 記録をやめ、本文の読み取りを待ち、終了の時刻を取る
  F->>O: 全部の OP に POST /collect
  O-->>F: 走った関数
  F->>L: 開始から終了までの行を読む
  F->>J: 一行を足す
```

### ②-7-a fixture の差し替え

`reachOn` が偽なら、どの fixture も Playwright のものをそのまま渡す。

| fixture | `reachOn` のとき | 理由 |
|---|---|---|
| `browser`（worker） | `newContext` と `newPage` を包み、作った context を見張る | テストが自分で開く context も記録する |
| `context` | 見張る | 既定の context を記録する |
| `request` | `Proxy` で包み、送るメソッドの応答を記録する | API の呼び出しを記録する |
| `reach`（`auto`、`timeout` 60 秒） | [②-7-c](#-7-c-一行の組み立て) の手順 | |

context を見張るのは一度だけである（`WeakSet`）。
見張りは、記録の最中の `response` のうち、`resourceType()` が `document`、`fetch`、`xhr` のものを記録する。
画像やスクリプトは、エンドポイントの呼び出しではないからである。

`request` の送るメソッドは `get`、`post`、`put`、`patch`、`delete`、`head`、`fetch` である。
`fetch` のメソッドは、`options.method`、無ければ URL の文字列なら `GET`、Request なら `request.method()` を大文字にしたものである。

### ②-7-b リクエストの記録

記録する一件は `{ at: Date.now(), method, url, status, error? }` である。
`url` の origin が、どれかの OP の `issuer` と同じものだけを残す。

`error` は、OAuth のエラーコードを次の順に探す。

| 順 | もと | 規則 |
|---|---|---|
| 1 | `Location` ヘッダー | 応答の URL を基にした URL の、クエリか、無ければフラグメントの `error` |
| 2 | `WWW-Authenticate` ヘッダー | `/\berror="([^"]+)"/` |
| 3 | 本文 | ステータスが 400 以上で、`content-type` に `json` を含むとき、JSON の文字列の `error` |

ブラウザの応答の本文は、読み取りの Promise を積んでおく。
fixture は、終了の時刻を取る前にその読み取りを待つ。
`request` の応答の本文は、呼び出しの中で読み終えてから応答を返す。

### ②-7-c 一行の組み立て

`reach` の fixture は、テストごとに次の手順で到達の行を一行書く。

1. `reachOps()` の全部の OP に、並べて `POST /reset` を送る
2. 答えない OP か、`ok` でない応答があれば、テストを落とす
3. 記録を始め、開始の時刻を取る
4. テストの本体を走らせ（`use()`）、成否によらず記録をやめる
5. 本文の読み取りを待ち、終了の時刻を取る
6. 全部の OP に `POST /collect` を送り、走った関数を `file:line` で一つにする（後の OP の値が残る）
7. 各 OP のアクセスログから、開始から終了までの行を読む
8. 下のフィールドで一行を作り、到達の行のファイルに足す

`/reset` と `/collect` が失敗したときは、次のメッセージで落とす。
答えない OP に計測の無い OP を止めるよう言うのは、手元では `reuseExistingServer` がそれを使い回しうるからである。

| 場合 | メッセージ |
|---|---|
| OP が答えない | `MARONN_REACH=1, but the <role> OP (<issuer>) does not answer its reach control port <port>. Stop an OP started without MARONN_REACH (reuseExistingServer reuses it) and run again.` |
| 応答が `ok` でない | `The reach control port of the <role> OP answered <path> with <status>: <本文>` |

| フィールド | 値 |
|---|---|
| `file` | `testInfo.file` のリポジトリからのパス（`\` は `/` にする） |
| `path` | `testInfo.titlePath.slice(1, -1)`（ファイルとテストの名前を除いた describe） |
| `title` | `testInfo.title` |
| `target` | 実行先 |
| `tags` | `testInfo.tags`（シナリオは `@id:` を持つ） |
| `retry` | `testInfo.retry`（最初の試行は 0） |
| `status` | `passed` と `skipped` はそのまま、ほかは `failed` |
| `functions` | 6 の関数（[②-1-b](#-1-b-到達の行) の順） |
| `requests` | 7 の行と、記録したリクエストを合わせたもの（下の規則） |

アクセスログの行は `/^(\d+) --> (\S+) (\S+) (\d{3})/` で読む。
時刻が開始以上で終了以下のものを残し、パスが `/_next/` で始まるもの（Next.js の静的ファイル）は除く。
`url` は、その OP の `issuer` にパスを付けたものである。

`requestsOf(logged, seen)` は、二つの記録を合わせる。

1. アクセスログの行を全部、当て先の列に入れる
2. 記録したリクエストごとに、列のまだ当てていないものから、`method`、`status`、`url` が同じ最初のものを探す
3. 見つかれば当てたものとし、記録に `error` があればそれに写す
4. 見つからなければ、記録を列の後ろに足す
5. 列を `at` の順に並べ、`at` を除く

足した記録も、後の記録の当て先になる。
そのため、ログに無い同じ要求が二度あれば一件にまとまり、後の記録の `error` が写る。

例（`reach/e2e-hono.jsonl` の一行の `requests` の始まり）：

```json
[{"method":"GET","url":"http://127.0.0.1:3410/authorize?response_type=code&...","status":302},{"method":"GET","url":"http://127.0.0.1:3410/login","status":200},{"method":"POST","url":"http://127.0.0.1:3410/login","status":302},{"method":"GET","url":"http://127.0.0.1:3410/consent","status":200},{"method":"POST","url":"http://127.0.0.1:3410/consent","status":302},{"method":"POST","url":"http://127.0.0.1:3410/token","status":200}]
```

前のテストが残した処理は、次のテストの要求と計数に入りうる（設計書の「残っていること」）。
例は、落ちたテストが途中で止めた RP のポーリング（デバイスと CIBA）である。

実装：`tests/e2e/fixtures.ts`（`test`、`watch`、`watchBrowser`、`recordedRequest`、`recordApi`、`redirectErrorOf`、`challengeErrorOf`、`jsonErrorOf`、`control`、`loggedHops`、`requestsOf`、`statusOf`）

## ②-8 E2E の行のカバレッジ

OP が取り出しごとに書いた生の計数を、実行の終わりに一つの lcov にまとめる。

```mermaid
flowchart LR
  S1["②-1<br/>スイッチ"]
  subgraph VT["Vitest"]
    direction LR
    S2["②-2<br/>設定"] --> S3["②-3<br/>テストごとの到達"]
  end
  subgraph EE["E2E"]
    direction LR
    S5["②-5<br/>実行の設定"] --> S6["②-6<br/>OP の中の計測"]
    S6 --> S7["②-7<br/>テストごとの到達"]
    S6 --> S8["②-8<br/>行のカバレッジ"]
  end
  S4["②-4<br/>ソースマップ"]
  S1 --> S2
  S1 --> S5
  S4 -.-> S3
  S4 -.-> S6
  S4 -.-> S8
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S8 here
  class S1,S2,S3,S4,S5,S6,S7 dim
```

lcov は、`tests/e2e` の devDependency の四つのライブラリで書く（版は [⑦-1-e](07-build-ci.md#-1-e-依存)）。

| ライブラリ | 使い道 |
|---|---|
| `v8-to-istanbul` | V8 の計数を、ソースマップを通して Istanbul の形にする |
| `istanbul-lib-coverage` | 取り出しごとの計数を、一つの表に足す |
| `istanbul-lib-report` | 書き出す先のディレクトリと表から、報告の文脈を作る |
| `istanbul-reports` | `lcovonly` で `lcov.info` を書く |

この節の検査（`reach/lcov.test.mjs`）は、`tests/e2e` の `test:unit`（`node --test reach/*.test.mjs`）で走る。

### ②-8-a 取り出しに残す関数

`functionsForLines(functions)` は、取り出しの関数のうち、行のカバレッジに要るものを残す。

1. 関数を、始まりの小さい順、同じなら終わりの大きい順に並べる（外が先）
2. 囲む関数の積み上げを持ち、今の関数の始まり以下で終わるものを降ろす
3. 次のどれかに当たる関数を残す
   - 最上位である（`startOffset` が 0）
   - 走った（`count` が 1 以上）
   - 囲む関数が無い
   - すぐ外の関数が最上位である
   - すぐ外の関数が走った
4. 今の関数を積み上げに載せる

落とすのは、走らなかった関数のうち、すぐ外の関数が最上位でなく、走ってもいないものである。
その行は、すでに 0 だからである。

最上位とその直下を残すのには、二つの理由がある。

- v8-to-istanbul は、どの範囲にも入らない行を走ったと数える
- tsx のモジュールの最上位は、元のソースに戻らない

そのため、最上位の直下の関数は、走らなかったことを自分の範囲で示す必要がある。

例（`op.test.js`）：外から順に次の関数があり、走ったのは `ran` だけとする。

| 関数 | すぐ外の関数 | 残すか |
|---|---|---|
| `''`（最上位） | 無し | 残す |
| `wrapper` | 最上位 | 残す |
| `ran` | `wrapper` | 残す（走った） |
| `callbackOfRan` | `ran` | 残す（外が走った） |
| `idle` | `wrapper` | 落とす |
| `insideIdle` | `idle` | 落とす |
| `topIdle` | 最上位 | 残す |

### ②-8-b lcov の組み立て

`coverageOf` は、生の計数をスクリプトごとに Istanbul の形にし、一つの表に足す。

```mermaid
flowchart LR
  subgraph PREP["スクリプトごとに一度"]
    direction TB
    A["コードを読む"] --> B["ソースマップを<br/>正規化する"]
    B --> C["ソースごとの<br/>範囲を求める"]
  end
  subgraph TAKE["取り出しのスクリプトごと"]
    direction TB
    D["v8-to-istanbul<br/>で変換する"] --> E["範囲に囲む関数の<br/>回数を当てる"]
    E --> F["V8 の範囲を当てる"]
    F --> G["計数の表に足す"]
  end
  subgraph LAST["最後に一度"]
    direction TB
    H["関数カタログの<br/>ファイルだけ残す"] --> I["lcov.info を書く"]
  end
  PREP --> TAKE
  TAKE --> LAST
```

`coverageOf(directory, root)` は、`<prefix>-sources.jsonl` ごとに、同じ `<prefix>` の `-takes.jsonl` を読む（名前の順）。
takes が無ければ、その組を飛ばす。
ディレクトリが無ければ、空の表を返す。
JSONL の空の行は飛ばす。

スクリプトの準備は、`scriptId` ごとに一度だけ行う。

1. コードは、行の `source`、無ければ `sourceFile`、無ければ `url` のファイルを読む
2. ソースマップは、`sourceMapFile` を読むか、行の `sourceMap` を使う
3. ソースマップを正規化する（下の表）
4. ソースごとの範囲（`sourceSpans`）を求める

ソースマップが無いスクリプトは、ソースマップ無しで変換し、範囲を当てない。

| 正規化 | 規則 |
|---|---|
| 平らにする | `flattenSourceMap`（[②-4-c](#-4-c-索引つきのソースマップ)） |
| `sources` | 絶対パスにし（下の表）、file URL にする |
| `sourcesContent` | 関数カタログのソースはマップの中身かディスクのファイル、ほかは空の文字列 |
| `sourceRoot` | 除く |

| `source` の形 | 絶対パス（`absoluteSource`） |
|---|---|
| `file://` で始まる | `fileURLToPath` |
| Turbopack の `[project]`（[②-6-e](#-6-e-スクリプトの読み方) と同じ正規表現） | `<リポジトリ>/` に、残りを `decodeURIComponent` して付ける |
| ほか | `webpack://<名前>/` を除いて `decodeURIComponent` し、絶対パスでなければ生成後のファイルのディレクトリから解く |

tsx はソースの中身を持たないので、ディスクから読む。
バンドルのほかのソース（React、Next.js）を空にするので、その行は報告に出ない。

`sourceSpans` は、関数カタログのソースごとに、生成後の範囲を一つ決める。

1. ソースの番号ごとに、生成の位置で最初と最後のセグメント、元の位置（行、列）で最も前と最も後のセグメントを求める
2. 最も前の位置が最も後の位置より前（`earliest.offset < latest.offset + 1`）なら、範囲は `[earliest.offset, latest.offset + 1)`
3. そうでなければ、`[first.offset, last.offset + 1)`

生成の最後の対応までにしないのは、tsx が関数の後に置く `__name(fn, "fn")` が、関数の名前の位置に戻るからである。
そこまでにすると、最後の関数の本体の行が 1 のまま残る。

取り出しのスクリプトごとに、次を行う。
sources のファイルに無い `scriptId` は飛ばす。

1. `v8ToIstanbul(path, 0, { source, sourceMap: { sourcemap } }, (file) => !関数カタログのソース(file))` を作り、`load()` する
2. `applyCoverage` に、ソースごとの範囲を関数として先に、取り出しの関数を後に渡す
3. 範囲の関数の回数は、その範囲を囲む最も小さい関数の回数（無ければ 0）とする（`enclosingCount`）
4. `toIstanbul()` の結果を、計数の表（`istanbul-lib-coverage`）に足す

範囲を先に当てるのは、v8-to-istanbul がどの行も 1 から始め、V8 の範囲で下げるからである。
tsx のモジュールの最上位と Turbopack の包みは元に戻らないので、走らなかった関数の行が 1 のまま残る。
範囲の回数は、リセットの後は 0、モジュールを読み込んだ取り出しでは 1 になる。

最後に、計数の表を関数カタログのソースだけに絞る。
v8-to-istanbul は、除いたソースもファイルとして残すからである。

`writeLcov({ target, reports?, root? })` は、次を行う。

1. 報告のディレクトリが無ければ投げる
2. `coverageOf(<報告>/v8/<target>)` を求める
3. `istanbul-lib-report` の出力先を `<報告>/coverage/e2e/<target>` にする
4. `istanbul-reports` の `lcovonly`（`{ file: 'lcov.info', projectRoot: <リポジトリ> }`）を書く
5. ファイルの数を返す

`globalTeardown`（`reach/global-teardown.ts`）は `writeLcov({ target, reports })` を呼び、`[reach] coverage/e2e/<実行先>/lcov.info: <数> files` を出す。

手では、`MARONN_TEST_REPORTS`（か `MARONN_REACH=1`）を付けて `node tests/e2e/reach/lcov.mjs <実行先>...` で書く。
実行先が無ければ、使い方を出して終了コードを 2 にする。
あれば実行先ごとに、`coverage/e2e/<実行先>/lcov.info: <数> files` を出す（`[reach] ` は付かない）。

例：`work/test-reports` では、`coverage/e2e/hono/lcov.info` が 313 ファイル、`nextjs` が 194 ファイルを持つ。

実装：

- `packages/test-reach/src/op.js`：`functionsForLines`
- `tests/e2e/reach/lcov.mjs`：`coverageOf`、`writeLcov`、`normalizedSourceMap`、`absoluteSource`、`sourceSpans`、`enclosingCount`
- `tests/e2e/reach/global-teardown.ts`
- `tests/e2e/reach/lcov.test.mjs`

## この章の出力

- 報告のディレクトリ（書く側は `MARONN_TEST_REPORTS`、③ は `MAP_TEST_REPORTS` で同じディレクトリを名指す）
- ③ が読むもの：`vitest/*.json`、`playwright/*.json`、`reach/*.jsonl`（到達の行、`RawReach`）
- ⑦ が Codecov へ上げるもの：`coverage/vitest/<名前>/lcov.info`、`coverage/e2e/<実行先>/lcov.info`、`junit/*.xml`
- CI では、`v8/` と `access/` を除いて artifact `test-reports` に入れ、③ の動く `map` ジョブへ渡す（[⑦-5](07-build-ci.md#-5-ci-の-test-ジョブ)、[⑦-7](07-build-ci.md#-7-ci-の-map-ジョブ)）

[全体像](README.md) ｜ ← [① テストを読む](01-read.md) ｜ ② 実行して計る ｜ [③ 結果と関数に結ぶ](03-join.md) →
