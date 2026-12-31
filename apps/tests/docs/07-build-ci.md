# ⑦ ビルドと CI

[全体像](README.md) ｜ ← [⑥ テストのページ](06-viewer.md) ｜ ⑦ ビルドと CI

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
  class P7 here
  class P1,P2,P3,P4,P5,P6 dim
```

| 項目 | 内容 |
|---|---|
| 入力 | ① から ⑥ のパッケージとスクリプト。<br>GitHub の PR と、シークレットの `CODECOV_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` |
| 出力 | artifact の `test-reports`、`oidc-provider-map`、`oidc-e2e-reports`、Codecov への報告、`apps/map/dist`（`dist/tests/` にテストのページ）、プレビューと本番の Worker、PR のコメント、CI の合否 |
| 実装 | `package.json` の `scripts`（ルート、`apps/map`、`apps/tests`、`packages/test-catalog`、`packages/test-reach`、`tests/e2e`、`tests/steps`）、`apps/map/scripts/build-data.mjs`、`copy-tests-viewer.mjs`、`check-map.mjs`、`.github/workflows/ci.yml`、`map-preview.yml`、`codecov.yml`、`.github/scripts/lint-e2e-fixtures.mjs`、`lint-features.mjs`、`lint-steps.mjs`、`lint-tests.mjs`、`map-comment.mjs`、`map-job.mjs`、`verify-ci-gate.mjs`、`.gitignore`、`apps/map/README.md`、`apps/map/changes/README.md`、`.changeset/test-map-no-release.md`<br>作る順：[再現の手順](README.md#再現の手順)の [4](README.md#4-データの段への接続-2)、[10](README.md#10-ビルドと-ci) |

```mermaid
flowchart TB
  S1["⑦-1 スクリプトと依存"]
  subgraph BUILD["地図のビルドと配信"]
    S2["⑦-2 データの段"]
    S3["⑦-3 地図のビルドと検査"]
    S4["⑦-4 /tests/ での配信"]
  end
  subgraph CI["GitHub Actions"]
    S5["⑦-5 CI の test ジョブ"]
    S6["⑦-6 Codecov"]
    S7["⑦-7 CI の map ジョブ"]
  end
  S8["⑦-8 lint"]
  S9["⑦-9 CI の構成の検査"]
  S10["⑦-10 貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S2 --> S3 --> S4
  S5 --> S6
  S5 -- "artifact test-reports" --> S7
  S7 -- "pnpm run build:map" --> S2
  S5 -- "pnpm run lint" --> S8
  S5 -- "pnpm run test:ci" --> S9
  S8 -. "検査する" .-> S10
  S3 -. "検査する" .-> S10
```

点線は、lint と地図の検査が貢献者の規則を確かめることを表す。

## ⑦-1 スクリプトと依存

ほかの部を動かすコマンドと、そのために足した依存を決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S1 here
  class S2,S3,S4,S5,S6,S7,S8,S9,S10 dim
```

### ⑦-1-a ルートのスクリプト

`build:map`、`lint`、`test:ci` は `&&` でつなぐので、一つが落ちると後のコマンドは走らない。

| スクリプト | 中身 |
|---|---|
| `build` | `experimental`、`google-login`、`cli`、`map-analysis`、`test-catalog` の `build`（`cli` の `build` は、先に `code-graph` をビルドする） |
| `build:map` | `cli` の `build` → `map-analysis` の `build` → `test-catalog` の `build` → `map` の `build` |
| `lint` | `lint-import-boundaries.mjs` → `lint-provider-layers.mjs` → `lint-function-docs.mjs` → `lint-function-forms.mjs` → `lint-e2e-fixtures.mjs` → `lint-features.mjs` → `lint-steps.mjs` → `lint-tests.mjs` → `test-steps` の `lint` |
| `test:ci` | `test:ci-gate` → `test:supply-chain` → `test:release-contract` → `packages/*` の `test` → `apps/*` の `test` → `e2e` の `test:unit` → `cli` の `test:matrix` → `test:conformance` |
| `test:features` | `test-steps` の `test` |
| `test:e2e` | `e2e` の `test:e2e` |
| `test:ci-gate` | `node .github/scripts/verify-ci-gate.mjs` |
| `test:map-job` | `node .github/scripts/map-job.mjs`。<br>`test` ジョブの計測と `map` ジョブの検査を、手元で順に走らせる（[⑦-9](#-9-ci-の構成の検査)） |
| `test:supply-chain` | `node --test .github/scripts/*.test.mjs` |
| `typecheck` | `packages/*`、`apps/*`、`samples/*`、`tests/*` の `typecheck`（前からある） |

- `build` に `map-analysis` と `test-catalog` を入れるのは、`lint-tests.mjs` が `packages/test-catalog/dist/index.js` を読むからである
- `build:map` が `test-catalog` を地図より先にビルドするのは、データの段がその `dist` を import するからである
- `test:ci` の `e2e` の `test:unit` は、`tests/e2e/reach/*.test.mjs` を `node --test` で走らせる

### ⑦-1-b パッケージのスクリプト

| パッケージ | スクリプト | 中身 |
|---|---|---|
| `apps/map` | `data` | `node scripts/build-data.mjs`（[⑦-2](#-2-データの段)） |
| | `build` | `pnpm run data && vite build && pnpm run viewer && pnpm run check && pnpm run check:wiring`（[⑦-3](#-3-地図のビルドと検査)） |
| | `viewer` | `pnpm --filter @maronn-openid-connect/tests build && node scripts/copy-tests-viewer.mjs` |
| | `check` | `node scripts/check-map.mjs` |
| | `changes:draft` | `node scripts/draft-notes.mjs`（[④-9](04-pull-request.md#-9-変更メモの雛形)） |
| | `dev`、`preview` | `vite` と `vite preview` を `--host ${HOST:-127.0.0.1} --port ${PORT:-3610}` で。<br>`dev` は先に `data` を走らせる |
| | `test` | `vitest run`。<br>`src/**/*.test.ts` と `scripts/**/*.test.mjs` |
| `apps/tests` | `dev`、`preview`、`build`、`test`、`typecheck` | [⑥-1-a](06-viewer.md#-1-a-パッケージとビルド)。<br>`build` はデータを作らない |
| `packages/test-catalog` | `build`、`typecheck`、`test` | `tsc`、`tsc --noEmit`、`vitest run` |
| `packages/test-reach` | `test`、`typecheck` | `vitest run`、`tsc --noEmit`。<br>ビルドは無い |
| `tests/e2e` | `test:e2e` | `test:e2e:app-hono` → `test:e2e:app-nextjs` |
| | `test:e2e:app-hono`、`test:e2e:app-nextjs` | アプリの `build` → `bddgen` → 下の表の変数で `playwright test` |
| | `test:unit` | `node --test reach/*.test.mjs` |
| | `typecheck` | `tsc --noEmit` と、`apps/client.mjs`、`apps/resource-server.mjs`、`reach/lcov.mjs` の `node --check` |
| `tests/steps` | `test` | `bddgen && playwright test`。<br>プロセス内の実行先を走らせる |
| | `lint` | `bddgen && bddgen -c ../e2e/playwright.config.ts`（[⑦-8-e](#-8-e-未定義と曖昧なステップ)） |
| | `typecheck` | `tsconfig.json`、`tsconfig.hono.json`、`tsconfig.nextjs.json` のそれぞれで `tsc --noEmit -p`（中身は [①-8-g](01-read.md#-8-g-ステップ定義の-tsconfig)） |

E2E のスクリプトは、ポートを次の値に固定する。

| スクリプト | `E2E_OP_PACKAGE` | OP | RP | リソースサーバー | ほか |
|---|---|---|---|---|---|
| `test:e2e:app-hono` | `@maronn-openid-connect/app-hono` | 3410 | 3420 | 3430 | |
| `test:e2e:app-nextjs` | `@maronn-openid-connect/app-nextjs` | 3510 | 3520 | 3530 | `OIDC_SQLITE_PATH=.data/oidc-e2e.sqlite` |

列の値から `E2E_OP_PORT`、`E2E_CLIENT_PORT`、`E2E_RESOURCE_SERVER_PORT` を渡す。
`E2E_ISSUER`、`E2E_CLIENT_BASE_URL`、`E2E_RESOURCE_SERVER_URL` は `http://127.0.0.1:<ポート>` である。
計測の変数と制御のポートは [②-5-c](02-measure.md#-5-c-op-のインスタンス) が決める。

### ⑦-1-c 機能ファイルの project

`bddgen` は、playwright-bdd の project ごとに、機能ファイルからテストを生成する。
生成先は、設定のファイルのディレクトリの `.features-gen/<project>` である。
`defineBddProject` は `{ name, testDir }` を返し、`testDir` がその生成先を指す。

| 設定のファイル | project | `tags` | `use` |
|---|---|---|---|
| `tests/steps/playwright.config.ts` | `in-process-hono` | `@hono` | `{ target: 'hono' }` |
| `tests/steps/playwright.config.ts` | `in-process-nextjs` | `@nextjs` | `{ target: 'nextjs' }` |
| `tests/e2e/playwright.config.ts` | `http` | `@http` | `devices['Desktop Chrome']` |

三つとも `features: '../features/**/*.feature'`、`featuresRoot: '../features'` である。
`steps` は次の四つの glob で、`http` の project では各 glob の前に `../steps/` が付く。

- `support/*.ts`
- `common/*.steps.ts`
- `in-process/*.steps.ts`
- `http/*.steps.ts`

どの project もすべての定義を読み、実行先に合わない定義は `createBdd` のタグで外す（[⑦-8-e](#-8-e-未定義と曖昧なステップ)）。

`tests/steps/playwright.config.ts` の project の外の設定は次のとおりである。

| 設定 | 値 |
|---|---|
| `outputDir` | `./test-results` |
| `fullyParallel` | `true` |
| `forbidOnly` | `!!process.env.CI` |
| `reporter` | `list`。<br>報告のディレクトリがあれば、`json` と `junit` を足す（[②-5-d](02-measure.md#-5-d-機能ファイルのテスト)） |
| `retries`、`workers`、`webServer` | 書かない（Playwright の既定） |

`http` の project は E2E の設定の中にある。
OP、`retries`、レポーター、`reachRun()` は E2E の spec と同じである（[②-5](02-measure.md#-5-e2e-の実行の設定)）。
そのシナリオは、OP に登録したクライアント `e2e-features-client` として動く。
登録は `tests/e2e/playwright.config.ts` の `OIDC_CLIENTS_JSON` の最後の要素である。

| 欄 | 値 |
|---|---|
| `clientSecret` | `e2e-features-client-secret` |
| `redirectUris` | `<RP の URL>/features-callback` |
| `clientType` | `confidential` |
| `grantTypes` | `authorization_code`、`refresh_token` |
| `tokenEndpointAuthMethods` | `client_secret_basic` |
| `responseTypes` | `code` |

専用のクライアントにするのは、シナリオが記録する同意で、ほかの spec の同意の画面が飛ばないためである。
redirect URI は何も配らず、ステップがブラウザの行き着いた URL から code を読む。

### ⑦-1-d export

| パッケージ | export | 指すもの |
|---|---|---|
| `packages/test-catalog` | `.` | `dist/index.js`（型は `dist/index.d.ts`） |
| | `./model` | 型だけ（`src/model.ts`、[⑤-1](05-data.md#-1-ファイルの一覧)） |
| `packages/test-reach` | `./env`、`./source-map`、`./vitest`、`./vitest-setup`、`./vitest-reporter`、`./exchanges`、`./op` | `src` の同じ名前の `.js`。<br>`./env`、`./vitest`、`./exchanges`、`./op` には `.d.ts` を添える |

### ⑦-1-e 依存

公開するパッケージには devDependencies だけを足し、公開するコードの依存は変えない。

| 足したもの | 版 | 足したパッケージ | 使い道 |
|---|---|---|---|
| `@vitest/coverage-istanbul` | `5.0.5` | `experimental`、`google-login`、`apps/hono`、`apps/nextjs` | Vitest の到達を Istanbul で計る（[②-3](02-measure.md#-3-vitest-のテストごとの到達)） |
| `@maronn-openid-connect/test-reach` | `workspace:*` | 上の 4 つ、`packages/cli`、`code-graph`、`map-analysis`、`live-op`、`test-catalog`、`apps/map`、`apps/tests`、`tests/e2e` | `vitest.config` の `testReports`、E2E の報告と到達 |
| `@cucumber/gherkin` | `^39.1.0` | `packages/test-catalog`、`tests/steps` | 機能ファイルを読む。<br>`lint-features.mjs` は `tests/steps` から解決する |
| `@cucumber/messages` | `^32.3.1` | `packages/test-catalog`、`tests/steps` | gherkin の parser に渡す `IdGenerator` |
| `@cucumber/cucumber-expressions` | `19.0.0` | `packages/test-catalog` | ステップの式を読み、照らす |
| `yaml` | `^2.9.1` | `packages/test-catalog` | `aspects.yaml` と `ja.yaml` を読む |
| `@maronn-openid-connect/map-analysis`、`code-graph`、`cli` | `workspace:*` | `packages/test-catalog` | 地図の解析と、型で呼び先を調べる処理を使う。<br>解析はビルドした CLI を読む（[①-2-a](01-read.md#-2-a-入力と地図から使うもの)） |
| `playwright-bdd` | `^9.2.1` | `tests/e2e`、`tests/steps` | 機能ファイルから Playwright のテストを生成する |
| `@playwright/test` | `^1.64.1` | `tests/steps` | プロセス内の実行先を走らせる |
| `v8-to-istanbul` | `^9.3.0` | `tests/e2e` | E2E の V8 の計数を Istanbul の形にする |
| `istanbul-lib-coverage`、`istanbul-lib-report`、`istanbul-reports` | `^3.2.2`、`^3.0.1`、`^3.2.0` | `tests/e2e` | E2E の lcov を書く |
| `@maronn-openid-connect/test-catalog` | `workspace:*` | `apps/map`、`apps/tests` | データの段がテストを読む。<br>テストのページは型だけを読む |

新しいパッケージ `tests/steps`（`@maronn-openid-connect/test-steps`）は、ほかに `typescript`（`^7.0.2`）と `@types/*` を持つ。
`apps/tests`（`@maronn-openid-connect/tests`）の依存は [⑥-1-a](06-viewer.md#-1-a-パッケージとビルド) にある。
`tests/steps` は `pnpm-workspace.yaml` の `tests/*` でワークスペースに入り、ルートの `typecheck` の `--filter "./tests/*"` で型を検査される。
`@vitest/coverage-istanbul` の版は、ルートの `pnpm.overrides` が固定する Vitest の版（`5.0.5`）とそろえてある。

公開するパッケージ（`core`、`experimental`、`google-login`、`cli`）の `package.json` が変わると、CI の `changeset-coverage` は changeset を求める。
リリースは要らないので、空の changeset `.changeset/test-map-no-release.md` を足す。

### ⑦-1-f 生成物と .gitignore

道具が生成するものは、どれもコミットしない。

| 置き場所 | 書くもの | 無視する規則 |
|---|---|---|
| `work/test-reports/` | 計測した実行の報告（[②-1-a](02-measure.md#-1-a-報告のファイル)） | `/work/`（前からある） |
| `tests/e2e/.features-gen/`、`tests/steps/.features-gen/` | `bddgen` が生成するテスト。<br>実行のたびに作り直す | `.features-gen/` |
| `tests/steps/test-results/` | プロセス内の実行先の Playwright の出力 | `tests/steps/test-results/` |
| `apps/tests/public/data/` | データの段が書く、テストのページのデータ（[⑤-1](05-data.md#-1-ファイルの一覧)） | `apps/tests/public/data/` |
| `apps/tests/dist/`、`apps/map/dist/` | ビルドしたページ | `dist/`（前からある） |

生成したテストをコミットしないのは、ステップ定義と二重になり、どちらが正か分からなくなるからである。

実装：

- `package.json`
- `apps/map/package.json`
- `apps/tests/package.json`
- `packages/test-catalog/package.json`
- `packages/test-reach/package.json`
- `tests/e2e/package.json`
- `tests/steps/package.json`
- `tests/steps/playwright.config.ts`
- `tests/e2e/playwright.config.ts`：project `http`、`e2e-features-client`
- `pnpm-workspace.yaml`
- `.gitignore`
- `.changeset/test-map-no-release.md`

## ⑦-2 データの段

地図のデータの段が道具をどう呼び、何をログに出すかを決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S2 here
  class S1,S3,S4,S5,S6,S7,S8,S9,S10 dim
```

データの段は、次の環境変数を読む。

| 変数 | 意味 | 無いとき |
|---|---|---|
| `MAP_BASE` | 変更前の git のリビジョン。<br>CI の PR では、そのランの base の SHA（`github.event.pull_request.base.sha`）。<br>前後の空白を除き、空なら無いとみなす | PR のビルドにならず、テストの差分も作らない |
| `MAP_HISTORY_BASE` | 変更の履歴を読む main の git のリビジョン。<br>CI の PR では `origin/main`。<br>前後の空白を除き、空なら無いとみなす | 履歴を `MAP_BASE` から、それも無ければリモートの main から読む |
| `MAP_PR`、`MAP_PR_TITLE`、`MAP_PR_URL` | PR の番号、タイトル、URL。<br>`MAP_PR` が正の整数のときだけ使う | PR の情報を載せない |
| `MAP_TEST_REPORTS` | ② が書いた報告のディレクトリ。<br>前後の空白を除き、空でなければ `resolve` で絶対パスにする。<br>相対パスは現在のディレクトリ（pnpm 経由なら `apps/map`）から解かれるので、絶対パスで渡す | カードはコードから読んだものだけになる。<br>ディレクトリが無いときも同じで、ログは `no run` になる |
| `GITHUB_STEP_SUMMARY` | GitHub Actions のランの要約のファイル | 要約を書かない |

```mermaid
sequenceDiagram
  participant S as build-data.mjs
  participant B as buildMap
  participant T as buildTests
  participant D as apps/tests/public/data
  participant M as apps/map/public/data
  S->>S: 二つの出力先を作り、M の tests/ と tests.json を消す
  S->>B: repository、out、base、pullRequest、extend
  B->>B: 地図を解析する
  B->>T: extend(context)
  T->>D: tests.json、outline.json、tests/
  T-->>B: failing と sections と、log に足した行
  B->>M: map.json（changes.untested を含む）と changes.md
  B-->>S: data、log、markdown
  S->>S: ログを出し、要約に changes.md を足す
```

1. `apps/map/public/data`（`out`）と `apps/tests/public/data`（`testsOut`）を作る
2. `out/tests` と `out/tests.json` を消す（地図が自分のデータにテストを書いていた前の版の残りで、残すと [⑦-3](#-3-地図のビルドと検査) の写す段が落ちる）
3. `buildMap` を呼び、`extend` に `(context) => buildTests(context, { out: testsOut, reports })` を渡す（`reports` は `MAP_TEST_REPORTS` があるときだけ）
4. 結果の `log` の各行を、`Wrote <out>/map.json: <行> (<秒>s)` の形で出す（秒は `buildMap` を呼ぶ直前からで、小数一桁）
5. PR のビルドなら、`GITHUB_STEP_SUMMARY` に `## OIDC Provider Map` と `changes.md` を足し、変更の要約の行とフレームごとの行を出す

道具が `log` に足す行は次の形である。

| 行 | 形 |
|---|---|
| 読みの警告 | `tests: <警告>`。<br>警告の形は [①-2-f](01-read.md#-2-f-警告) |
| PR の差分（PR のビルドだけ） | `tests: <前> → <後> cases, <n> added, <n> removed, <n> renamed, <n> changed; <n> changes need a test or a reason` |
| ケースの例（報告が HTTP のやり取りを持つときだけ） | `tests: <n> requests of <n> tests (unmatched: <n> lines), <n> to an endpoint, <n> to one with cases (<n> answered and not overlapped), <n> took a case; <n> of <n> cases with examples`。<br>規則は [⑤-11-b](05-data.md#-11-b-ケースの例) |
| 全体 | `tests: <件数> cases (<種類> <数>, ...) in <n> files, <n> with helpers, the code of <n> files, <n> frames and <n> endpoints with tests, <n> gaps, <実行>, <n> phrases without Japanese (<秒>s)` |

- `(<種類> <数>, ...)` は `counts.kinds` の鍵の順で、カタログの順に初めて出た種類の順である（[③-9](03-join.md#-9-テストの数え方)）
- `, the code of <n> files` は、書き出し先（`out`）があるときだけ付く
- 全体の行の末尾の秒は、`buildTests` の始まりからである
- `<実行>` は、報告が無ければ `no run` である
- 報告があれば `<n> results, the reach of <n> (unmatched: <n> results, <n> reach)` で、計測が無いときは `the reach of` を省く
- `results` は結果を持つテストの数、`the reach of` は到達を持つテストの数である

PR のビルドでは、地図の変更の要約の行とフレームごとの行が続く（形は [④-8-b](04-pull-request.md#-8-b-地図がすること)）。

例：リポジトリのルートで次を走らせると、次のように出る。

```bash
MAP_BASE=origin/main MAP_TEST_REPORTS=$PWD/work/test-reports pnpm --filter @maronn-openid-connect/map run data
```

```text
Wrote /…/apps/map/public/data/map.json: tests: 5731 → 6062 cases, 331 added, 0 removed, 0 renamed, 0 changed; 0 changes need a test or a reason (24.5s)
Wrote /…/apps/map/public/data/map.json: tests: 6062 cases (tool 1200, api 217, unit 4523, e2e 122) in 466 files, 3722 with helpers, the code of 847 files, 1052 frames and 34 endpoints with tests, 350 gaps, 5761 results, the reach of 4855 (unmatched: 0 results, 0 reach), 0 phrases without Japanese (7.1s) (24.5s)
Wrote /…/apps/map/public/data/map.json: 4 frameworks, 500 steps, 1070 functions, 18 endpoint bodies, 200 interface members, 35 untraceable calls, 1014 wiring diagnostics, 444 source files (24.5s)
Changes since origin/main (f4736af, with the uncommitted work): 0 frames, 0 notes, 61 test files, 158 other files, 0 need a note, 0 need a test or a reason
```

実装：

- `apps/map/scripts/build-data.mjs`
- `packages/test-catalog/src/build.ts`：`buildTests` のログ
- `packages/test-catalog/src/catalog.ts`：`readCatalog` の警告
- `packages/map-analysis/src/changes.ts`：`pullRequestOf`

## ⑦-3 地図のビルドと検査

`apps/map` の `build` が、データ、地図、テストのページ、検査をどの順に走らせ、どこで落ちるかを決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S3 here
  class S1,S2,S4,S5,S6,S7,S8,S9,S10 dim
```

```mermaid
flowchart TB
  A["pnpm run data<br/>⑦-2"]
  B["vite build<br/>apps/map/dist を<br/>空にして書く"]
  C["テストのページの vite build<br/>public/data は<br/>dist/data に写る"]
  D["copy-tests-viewer.mjs<br/>apps/map/dist/tests に写す"]
  E["check-map.mjs<br/>地図の検査"]
  G["check:wiring<br/>前からある配線の検査"]
  X["ビルドが落ちる"]
  A --> B --> C --> D --> E --> G
  D -. "条件に外れる" .-> X
  E -. "失敗が一つでもある<br/>道具が足したのは untested" .-> X
```

写す段を検査より前に置く。
検査が落ちた PR でも `dist/tests/` にテストのページが入り、CI がそれを配れるからである。

### ⑦-3-a テストのページの写し

`copy-tests-viewer.mjs` は、次の順に確かめてから写す。

| 順 | 条件 | 結果 |
|---|---|---|
| 1 | `<viewer>/index.html` が無い | 失敗する（テストのページがビルドされていない） |
| 2 | `<viewer>/data/tests.json` が無い | 失敗する（データの段より前にビルドした） |
| 3 | `<map>/index.html` が無い | 失敗する（地図がビルドされていない） |
| 4 | `<map>/data/tests.json` か `<map>/data/tests` がある | 失敗する（地図のデータがテストを持っている） |
| 5 | どれでもない | `<map>/tests` を消し、`<viewer>` を丸ごと `<map>/tests` に写す |

- 引数は `[viewer の dist] [地図の dist]` で、既定は `apps/tests/dist` と `apps/map/dist`（pnpm が渡す `--` は読み飛ばす）
- 成功すると `Copied the tests viewer to <写した先>: <n> files, <x> MB (served at <map url>/tests/)` を出す
- この行の `<map url>` だけは置き換えず、その文字のまま出る
- `<n>` は写した先のすべてのファイルの数、`<x>` はバイト数を 1024 で二回割った小数一桁の値である
- 失敗すると `✗ <理由>` を標準エラーに出し、終了コード 1 で終わる
- 例：このブランチでは `1319 files, 24.7 MB` である

### ⑦-3-b 地図の検査

`check-map.mjs` は、`apps/map/public/data/map.json`（引数でディレクトリを変えられる）を `checkMap` で検査する。
数の行と `/token` の選択肢の行を標準出力に出した後、失敗を一つずつ `✗ ` を付けて標準エラーに出し、終了コード 1 で終わる。
失敗には前からあるもの（名の無い選択肢、木の外の行、説明の無い変更など）と、道具が足した `untested` がある。
`untested` を決める規則は [④-6-b](04-pull-request.md#-6-b-検査に落ちる変更) に、その失敗の文と数の行は [④-8-c](04-pull-request.md#-8-c-地図の検査) にある。

実装：

- `apps/map/package.json`：`build`、`viewer`
- `apps/map/scripts/copy-tests-viewer.mjs`：`copyTestsViewer`、`measure`
- `apps/map/scripts/check-map.mjs`
- `packages/map-analysis/src/check.ts`：`checkMap`

## ⑦-4 /tests/ での配信

テストのページを、地図と同じ Worker の `/tests/` で配る仕組みを決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S4 here
  class S1,S2,S3,S5,S6,S7,S8,S9,S10 dim
```

```mermaid
flowchart LR
  W["地図の Worker<br/>maronn-oidc-map"]
  subgraph DIST["apps/map/dist"]
    direction TB
    MI["index.html と assets/<br/>地図"]
    MD["data/<br/>map.json と changes.md"]
    subgraph TESTS["tests/"]
      TI["index.html と assets/<br/>テストのページ"]
      TD["data/<br/>tests.json と outline.json と tests/"]
    end
  end
  W -- "/ を配る" --> MI
  W -- "/tests/ を配る" --> TI
  MI -- "./data/ を読む" --> MD
  MI -- "ヘッダーの「テスト」" --> TI
  TI -- "./data/ を読む" --> TD
```

| 決めごと | 値 | 理由 |
|---|---|---|
| Worker | `apps/map/wrangler.jsonc`。<br>名前 `maronn-oidc-map`、`assets.directory` は `./dist`、スクリプトの無い assets だけの Worker | 前からある。<br>`dist/tests/` を置くだけで `/tests/` に出る |
| 見つからないパス | `not_found_handling: single-page-application` | 前からある。<br>無いデータのファイル（main のビルドの `tests/diff.json` など）も、`index.html` と状態 200 で返る。<br>⑥ の `fetchJson` は `<` で始まる本文を「無い」とみなすので、これも無いデータになる（[⑥-2-b](06-viewer.md#-2-b-取得と再試行)） |
| テストのページの資産 | `apps/tests/vite.config.ts` の `base: './'`（[⑥-1-a](06-viewer.md#-1-a-パッケージとビルド)） | 相対のパスなので、どのサブパスに置いても動く |
| データの場所 | `./data/tests.json`、`./data/outline.json`、`./data/tests/...` を相対で読む | `/tests/` の下では `/tests/data/` を読む |
| 画面の切り替え | URL のハッシュ（`#/endpoint/hono/token`、[⑥-4](06-viewer.md#-4-url-のハッシュ)） | サーバーにパスを足さずに済む |
| 地図からの入口 | 地図のヘッダーの `<a href="./tests/">テスト</a>` | 地図はテストを出さない |

| URL | 開くもの |
|---|---|
| `<地図の URL>/` | 地図 |
| `<地図の URL>/tests/` | テストのページのホーム |
| `<地図の URL>/tests/#/pr` | この PR のテスト（PR のビルドだけ） |
| `<地図の URL>/tests/data/tests.json` | 索引 |

手元では、次のように開く。

- 地図の開発サーバー（ポート 3610）は地図だけを配るので、ヘッダーの「テスト」は開かない
- テストのページは、`pnpm --filter @maronn-openid-connect/map run data` の後に、自分の開発サーバー（ポート 3620）で開く
- ビルドした地図を `pnpm --filter @maronn-openid-connect/map preview` で配れば、`/tests/` も開く

実装：

- `apps/map/wrangler.jsonc`
- `apps/tests/vite.config.ts`
- `apps/tests/src/App.tsx`：`TESTS_URL`、`OUTLINE_URL`
- `apps/tests/src/lib/load.ts`：`DIFF_URL`、`fetchJson`
- `apps/map/src/App.tsx`：ヘッダーのリンク

## ⑦-5 CI の test ジョブ

CI の `test` ジョブが、どの順に、どの変数でテストを走らせ、何を残すかを決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S5 here
  class S1,S2,S3,S4,S6,S7,S8,S9,S10 dim
```

```mermaid
flowchart LR
  A["準備<br/>checkout と Node.js 22<br/>pnpm install"]
  subgraph CHECK["静的な検査"]
    direction TB
    B["pnpm run build"] --> C["pnpm run typecheck"] --> D["pnpm run lint"]
  end
  subgraph RUN["テスト"]
    direction TB
    E["pnpm run test:ci<br/>MARONN_REACH=1"] --> F["pnpm run test:features"] --> G["chromium を入れる"] --> H["pnpm run test:e2e<br/>MARONN_REACH=1"]
  end
  subgraph KEEP["残す"]
    direction TB
    U1["artifact oidc-e2e-reports"] --> U2["artifact test-reports"] --> U3["Codecov に上げる"]
  end
  A --> CHECK --> RUN --> KEEP
```

ジョブは `pull_request`（base ブランチを問わない）と main への `push` で走る。
base を絞らないのは、前の PR のブランチを base にして積み重ねた PR にも、テストと地図を走らせるためである。
PR のランが立つのは、`pull_request` の既定の types（opened、synchronize、reopened）だけである。
下の PR がマージされて base が付け替わったとき（GitHub が自動で付け替えるときを含む）や、base のブランチが進んだときは立たず、前の base と比べた結果が残る。
失敗したランの再実行も、前のイベントの base のまま走る。
新しい base と比べ直すには、PR のブランチに push する（新しい base へ rebase するなど）か、PR を閉じて開き直す。
types に `edited` を足さないのは、タイトルや本文の編集でもランが立ち、走っているランを `cancel-in-progress` で打ち切るからである。
ジョブを `if` で飛ばしても、飛ばしたジョブは成功と報告され、必須の検査でもマージを止めない。

準備は `actions/checkout@v7`、`corepack enable`、`actions/setup-node@v7`（Node.js 22、pnpm のキャッシュ）、`pnpm install --frozen-lockfile` である。
ブラウザは `pnpm --filter @maronn-openid-connect/e2e exec playwright install --with-deps chromium` で入れる。
プロセス内の実行先はブラウザを使わないので、その前に走らせる。

| 変数 | 置く場所 | 値 |
|---|---|---|
| `MARONN_TEST_REPORTS` | ジョブ | `${{ github.workspace }}/work/test-reports` |
| `CODECOV_TOKEN` | ジョブ | `secrets.CODECOV_TOKEN`。<br>fork からの PR では空 |
| `MARONN_REACH` | `pnpm run test:ci` と `pnpm run test:e2e` のステップ | `'1'` |

- `MARONN_TEST_REPORTS` をジョブに置くので、テストを走らせるどのステップも報告を書く
- その値を絶対パスにするのは、どのパッケージのスクリプトも自分のディレクトリで走るからである
- 相対パスでは、Vitest がパッケージごとに解き、報告が散らばる
- プロセス内の実行先は到達を記録しない（`support/in-process.ts` は `fixtures.ts` の `test` を使わない）
- 到達を書くのは http の実行先だけで、E2E と一緒に走る
- E2E のステップの `MARONN_REACH=1` は、その中の Next.js のビルドも計るためのビルドにする（[②-6-a](02-measure.md#-6-a-計測を始める場所)）
- 計測するのは、二つの変数を渡したときだけである。CI のほかには、手元で `map` ジョブの検査を走らせる `pnpm run test:map-job`（`.github/scripts/map-job.mjs`）が、同じ値で渡す
- 二つの変数が無ければ、`testReports` も Playwright の設定も何も足さず、手元の `pnpm test` は変わらない

各ステップは、`work/test-reports` に次を書く。
`<名前>` は、パッケージの名前からスコープを除いたもの（`app-hono`）である。

| ステップ | 書くもの |
|---|---|
| `pnpm run test:ci` | Vitest のどのパッケージも `vitest/<名前>.json` と `junit/vitest-<名前>.xml`。<br>計測する 4 パッケージ（`experimental`、`google-login`、`app-hono`、`app-nextjs`。core のテストは `app-hono` で走る）は、ほかに `reach/vitest-<名前>.jsonl` と `coverage/vitest/<名前>/lcov.info`。<br>`app-hono` は、ほかに `exchanges/vitest-app-hono.jsonl`（[②-3-d](02-measure.md#-3-d-http-のやり取り)） |
| `pnpm run test:features` | `playwright/in-process.json`、`junit/features-in-process.junit.xml` |
| `pnpm run test:e2e` | 実行先（`hono`、`nextjs`）ごとに `playwright/<実行先>.json`、`junit/e2e-<実行先>.junit.xml`、`reach/e2e-<実行先>.jsonl`、`coverage/e2e/<実行先>/lcov.info`。<br>途中のものとして `v8/<実行先>/` と `access/<実行先>-<役>.log` |

`.github/scripts` のテストは `node --test` で走り、報告を書かない。
そのため、テストのページでは結果の無いテストになる（例：301 件）。

テストのステップが落ちると、後のテストのステップは走らない。
`test:ci` と `test:e2e` は `&&` の連なりなので、その中でも落ちたところで止まる。
hono の E2E が落ちると、Next.js の E2E は走らず、その報告は無い。
残すステップは落ちても走り、そこまでの報告を次の `map` ジョブに渡す。

| artifact | 中身 | 条件 | 無いとき |
|---|---|---|---|
| `oidc-e2e-reports` | `tests/e2e/playwright-report`、`tests/e2e/test-results` | `always()` | 何もしない（`if-no-files-found: ignore`） |
| `test-reports` | `work/test-reports` から `v8/` と `access/` を除いたもの | `!cancelled()` | 何もしない（`if-no-files-found: ignore`） |

どちらも `actions/upload-artifact@v7` で上げる。
`v8/` と `access/` は、lcov と到達の行を作る途中のもので、地図は読まない。
例：計測した実行では、`v8/` が約 17.7 MB、残す分が約 18.8 MB である（1 MB は 1,000,000 バイト）。

実装：

- `.github/workflows/ci.yml`：`test`
- `packages/test-reach/src/env.js`：`reachEnabled`、`reportsDirectory`
- `tests/steps/support/in-process.ts`
- `tests/steps/support/http.ts`

## ⑦-6 Codecov

行のカバレッジとテストの結果を Codecov に上げる手順と、評価の設定を決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S6 here
  class S1,S2,S3,S4,S5,S7,S8,S9,S10 dim
```

```mermaid
flowchart LR
  V["coverage/vitest/<br/>パッケージごとの lcov.info"]
  E["coverage/e2e/<br/>実行先ごとの lcov.info"]
  J["junit/<br/>JUnit の XML"]
  C["Codecov"]
  PR["Codecov の PR のコメント<br/>patch coverage と失敗したテスト"]
  V -- "flag vitest" --> C
  E -- "flag e2e" --> C
  J -- "report_type test_results" --> C
  C --> PR
```

三つのステップは、どれも `codecov/codecov-action@v7` を `token: ${{ env.CODECOV_TOKEN }}`、`fail_ci_if_error: false` で使う。
条件は `!cancelled() && env.CODECOV_TOKEN != ''` で、fork からの PR では上げない。

| ステップ | `directory` | ほかの入力 |
|---|---|---|
| Upload the coverage of Vitest to Codecov | `work/test-reports/coverage/vitest` | `flags: vitest` |
| Upload the coverage of E2E to Codecov | `work/test-reports/coverage/e2e` | `flags: e2e` |
| Upload the test results to Codecov | `work/test-reports/junit` | `report_type: test_results` |

Codecov は、ディレクトリの中で名前が `*junit*.xml` か `*test*.xml` の JUnit だけを拾う。
`vitest-<名前>.xml` は `test` を、`e2e-<実行先>.junit.xml` と `features-in-process.junit.xml` は `junit` を名前に含む。

| `codecov.yml` の設定 | 値 | 意味 |
|---|---|---|
| `coverage.status.project.default.informational` | `true` | 全体のカバレッジで状態を落とさない |
| `coverage.status.patch.default.informational` | `true` | 変えた行のカバレッジで状態を落とさない。<br>閾値はまだ決めていない |
| `flags.vitest.paths`、`flags.e2e.paths` | `packages/experimental/src/`、`packages/google-login/src/`、`apps/hono/src/oidc-provider/`、`apps/hono/src/web/`、`apps/nextjs/src/app/` | 関数カタログの根だけを数える |
| `comment.layout` | `condensed_header, diff, flags, files, footer` | コメントの欄 |
| `comment.require_changes` | `false` | 変化が無くてもコメントする |

地図のコメントと Codecov のコメントは分けたままにする。
地図はカードの差分と関連するテストの検査を、Codecov はカバレッジと結果を出し、中身が重ならないからである。

実装：

- `.github/workflows/ci.yml`：`test` の最後の三つのステップ
- `codecov.yml`

## ⑦-7 CI の map ジョブ

`map` ジョブが報告を受け取って地図とテストのページを作り、配り、PR にコメントする手順を決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S7 here
  class S1,S2,S3,S4,S5,S6,S8,S9,S10 dim
```

`map` ジョブは、main の `map-preview.yml` の `build` ジョブを `ci.yml` に移し、テストの報告を読むようにしたものである。
次の表の「道具で足したか」は、その移した元と比べたものである。

| 設定 | 値 | 理由 | 道具で足したか |
|---|---|---|---|
| `needs` | `test` | テストの結果と到達を読む | 足した |
| `if` | `${{ !cancelled() }}` | テストが落ちても、そこまでの結果で作る | 足した |
| ワークフローの `concurrency` | group `ci-${{ github.workflow }}-${{ github.ref }}`、`cancel-in-progress` は PR のときだけ真 | PR への新しい push は、前のランを `map` ジョブごと止める。<br>main への push は止めない | 前からある（`ci.yml`） |
| ジョブの `concurrency.group` | `map-preview-${{ github.event.pull_request.number \|\| github.ref }}` | `map-preview.yml` の最上位の group と同じにし、プレビューの削除と `map` ジョブどうしを順に並べる | 移した |
| ジョブの `concurrency.cancel-in-progress` | `false` | 走っているものを打ち切らない。<br>GitHub は一つの group に待ちを一つだけ置き、新しく待つものが前の待ちを取り消す | 移した |
| `permissions` | `contents: read`、`pull-requests: write` | PR にコメントする | 移した |
| `env` | `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` | デプロイする | 移した |
| checkout の `fetch-depth` | `0` | PR のビルドは、マージコミットと base の分岐点を比べるので履歴が要る | 移した |

```mermaid
flowchart TB
  A["準備<br/>checkout と pnpm install"]
  B["test-reports を<br/>work/test-reports に受け取る"]
  C["Build the map<br/>pnpm run build:map"]
  D["Check map types and layout"]
  E["artifact oidc-provider-map"]
  F["PR がまだ開いているか"]
  G["プレビューを作るか更新する"]
  H["main を本番に出す"]
  I["PR にコメントする"]
  A --> B --> C --> D --> E
  E -- "PR" --> F --> G --> I
  E -- "main への push" --> H
```

`Build the map` は次の変数で走る。

| 変数 | 値 | 道具で足したか |
|---|---|---|
| `MAP_BASE` | PR では `github.event.pull_request.base.sha`、push では空 | 移した。<br>値を `origin/<github.base_ref>` から変えた |
| `MAP_HISTORY_BASE` | PR では `origin/main`、push では空 | 足した |
| `MAP_PR`、`MAP_PR_TITLE`、`MAP_PR_URL` | PR の番号、タイトル、`html_url` | 移した |
| `MAP_TEST_REPORTS` | `${{ github.workspace }}/work/test-reports` | 足した |

`MAP_TEST_REPORTS` を絶対パスにするのは、データの段が `apps/map` で走り、相対パスをそこから解くからである（[⑦-2](#-2-データの段)）。
`MAP_BASE` を base のブランチの名前（`origin/<github.base_ref>`）にしないのは、積み重ねた PR の base のブランチが、ランの後で動くからである。
下の PR をマージするとそのブランチが消え、積み重ねを rebase すると force-push で書き換わる。
ランの途中か再実行でそうなると、消えたブランチでは `git merge-base` が落ちて地図のビルドが止まり、書き換わったブランチでは分岐点が書き換えた所より前に戻って、下の PR の変更までこの PR の変更に並ぶ。
base の SHA は、そのランがビルドするマージコミットの最初の親なので、clone にいつもある。
main 向けの PR では、分岐点は前と同じ（マージコミットの最初の親）である。
地図の「このPRの変更」は、比べた相手をブランチの名前ではなく、コミットの先頭 7 文字で出す（`… からの差分`）。

`MAP_HISTORY_BASE` を渡すのは、積み重ねた PR の `MAP_BASE` が下の PR のブランチのコミットで、そこから履歴を読むと、まだ main に入っていないそのコミットが変更の履歴に並ぶからである。
main 向けの PR では、前に `MAP_BASE`（`origin/main`）から読んでいた履歴と同じになる。
`fetch-depth: 0` の checkout はすべてのブランチを `origin/<名前>` に取ってくるので、`origin/main` もある。

| ステップ | 使うもの | 走る条件 | 道具で足したか |
|---|---|---|---|
| 準備 | `actions/checkout@v7`（`fetch-depth: 0`）、`corepack enable`、`actions/setup-node@v7`（Node.js 22、pnpm のキャッシュ）、`pnpm install --frozen-lockfile` | それまでのステップが失敗していない（`if` が無いときの既定） | 移した |
| Download the test reports | `actions/download-artifact@v8`（`name: test-reports`、`path: work/test-reports`） | 同じ。<br>受け取れなくても続ける（`continue-on-error: true`） | 足した |
| Build the map（`id: build`） | `pnpm run build:map` と上の変数 | 同じ | 移した（`MAP_TEST_REPORTS` を足した） |
| Check map types and layout | `pnpm --filter @maronn-openid-connect/map typecheck && pnpm --filter @maronn-openid-connect/map test` | `!cancelled()` で、`steps.build.outcome` が `skipped` でない | 移した |
| Upload the map | `actions/upload-artifact@v7`（`name: oidc-provider-map`、`path: apps/map/dist`、`if-no-files-found: error`） | `!cancelled()` で、`hashFiles('apps/map/dist/index.html')` が空でない | 移した |
| Check that the pull request is still open（`id: pull`） | `actions/github-script@v9` が `github.rest.pulls.get` で PR を読み、出力 `open` に `String(data.state === 'open')` を書く | `!cancelled()` で、PR のイベントで、PR が同じリポジトリから来た | 足した |
| Create or update the Preview（`id: preview`） | `node .github/scripts/map-preview.mjs create --pr <番号> --sha <head の SHA>` | 上の条件に加えて、`dist/index.html` があり、`steps.pull.outputs.open == 'true'` で、`CLOUDFLARE_API_TOKEN` がある | 移した（`open` の条件を足した） |
| Deploy main to production（`id: production`） | `node .github/scripts/map-preview.mjs deploy` | それまでのステップが失敗しておらず、PR でなく、`CLOUDFLARE_API_TOKEN` がある | 移した |
| Comment the Preview on the pull request | `actions/github-script@v9` と `.github/scripts/map-comment.mjs`（[⑦-7-a](#-7-a-pr-のコメント)） | `!cancelled()` で、`dist/index.html` があり、PR が同じリポジトリから来て、`open` が `'true'` | 移した（`open` の条件と、本文のテストと Codecov のリンクを足した） |

- 報告を受け取れないとき（`test` ジョブが途中で止まった）は、コードから読めることだけで地図を作る
- PR では、`Build the map` が検査で落ちても、`dist/` があれば後のステップはプレビューとコメントを作る（ジョブは失敗のまま終わる）
- main への push では、`Build the map` が落ちると本番に出さない
- `map-preview.mjs` は前からあるスクリプトで、出力 `url`、`mode`（`preview`、`worker`、`production`、`none`）、`note` を `$GITHUB_OUTPUT` に書く

### ⑦-7-a PR のコメント

コメントは `actions/github-script@v9` が `${GITHUB_WORKSPACE}/.github/scripts/map-comment.mjs` を `import()` して組み、次の環境変数を読む。

| 変数 | 値 |
|---|---|
| `PREVIEW_URL`、`PREVIEW_MODE`、`PREVIEW_NOTE` | プレビューのステップの出力 `url`、`mode`、`note` |
| `PREVIEW_OUTCOME` | プレビューのステップの `outcome` |
| `BUILD_OUTCOME` | `Build the map` の `outcome` |
| `RUN_URL` | `${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}` |
| `HEAD_SHA` | `github.event.pull_request.head.sha` |

本文は、`commentBody` が次の配列を `\n` でつなぎ、`fitted` を通したものである。
`...` で広げる項は、条件を満たすときだけ入る。

```ts
const body = fitted([
  '<!-- oidc-provider-map-preview -->',
  '## OIDC Provider Map',
  '',
  ...(BUILD_OUTCOME === 'failure' ? ['> [!WARNING]', `> ${WARNING}`, ''] : []),
  ...(place === -1 ? [links, ...(changes ? ['', changes] : [])] : [...lines.slice(0, place), links, ...lines.slice(place + 1)]), // place: LINKS_PLACE だけの行
  '',
  `Built from ${HEAD_SHA} · [Run](${RUN_URL}) (artifact \`oidc-provider-map\`)${preview}`, // buildLine
].join('\n'));
```

| 名前 | 値 |
|---|---|
| `url` | `PREVIEW_URL`。<br>空なら無いとみなす |
| `changes` | `apps/map/dist/data/changes.md` の前後の空白を除いた中身。<br>ファイルが無ければ空 |
| `LINKS_PLACE` | 地図の `changesMarkdown` が「確かめること」の後に置く行 `<!-- oidc-provider-map-links -->` |
| `links` | `**開く**` と、リンクを ` · ` でつないだ行の二行（`linkLines`）。<br>リンクは、`url` があれば `` `[変更](${url}#changes)` `` と `` `[テスト](${url.replace(/\/$/, '')}/tests/#/pr)` `` で、最後にいつも `` `[Codecov](${codecov})` `` |
| `codecov` | `context.serverUrl` の `github.com` を `app.codecov.io/gh` に置き換え、`/<owner>/<repo>/pull/<番号>` を足した URL |

`preview` は、次の表を上から見て最初に当たる行のものである。

| 条件 | `preview` |
|---|---|
| `url` があり、`PREVIEW_MODE` が `worker` でない | 空 |
| `url` があり、`PREVIEW_MODE` が `worker` | ` · Worker Previews failed: the preview is a Worker of this pull request.` |
| `PREVIEW_OUTCOME` が `skipped` | `` · No preview: this run has no Cloudflare secrets; serve `dist/` of the artifact statically.`` |
| `PREVIEW_MODE` が `worker` | ` · No preview URL: the Worker of this pull request was deployed, but its URL was not found; see the run.` |
| それ以外 | `` ` · No preview: the deploy failed${PREVIEW_NOTE ? ` (${PREVIEW_NOTE})` : ''}; see the run.` `` |

`WARNING` は次の固定の文である。

```text
地図のビルドの検査が落ちました。下の「説明の無い変更」に変更メモの節を足すか、「関連するテストに変更の無い実装の変更」にテストを足すか変更メモに `テストを変えない理由:` を書くか、検査の出力を Run で確かめてください（`pnpm --filter @maronn-openid-connect/map changes:draft` で雛形を作れます）。
```

道具で足したのは、`links` の `[テスト]` と `[Codecov]` と、`WARNING` の「「関連するテストに変更の無い実装の変更」に …… を書くか、」の部分である。

ステップは、`<details>` の外の行（どの `<details>` の中にも無い行と、`<details>` を開く行と閉じる行。行頭の `<details` で開き、行末の `</details>` で閉じる）を `linesOutsideDetails` で数え、`The comment has <n> lines outside <details>.` とログに出す。
本文が GitHub の上限の 65,536 字を超えるときは、`fitted` が `<details>` の中身を一行の断りに替え、それでも超える分を末尾で切る。
PR の最初の 100 件のコメント（`per_page: 100`）から、本文にコメントの目印 `<!-- oidc-provider-map-preview -->` を含むものを探す。
あれば `updateComment` で書き換え、無ければ `createComment` で作る。
`changes.md` の「関連するテストに変更の無い実装の変更」の節と、末尾の畳んだテストの節は ④ が作る。

手元では、`node .github/scripts/map-comment.mjs [changes.md]` が、同じ環境変数と `CODECOV_URL` から組んだ本文を標準出力に、`<n> lines outside <details>, <n> in all, <n> characters` を標準エラーに出す。
本文の形は `.github/scripts/map-comment.test.mjs` が確かめ、`pnpm run test:supply-chain` で走る。

### ⑦-7-b 閉じた PR のプレビュー

`map-preview.yml` は、PR が閉じたときにプレビューを消すだけのワークフローである。
`test` ジョブの間に PR が閉じると、消した後に `map` ジョブが作り直すおそれがある。
同じ group で順に走らせ、`map` ジョブが PR の状態を確かめることで、それを防ぐ。

```mermaid
sequenceDiagram
  participant T as test ジョブ
  participant P as map-preview.yml
  participant M as map ジョブ
  participant W as Worker Preview
  Note over T: テストが走っている間に PR が閉じる
  P->>W: pr-番号 とフォールバックの Worker を消す
  P->>P: 地図のコメントを消したことに書き換える
  T-->>M: 終わる
  Note over P,M: 同じ group なので、M は P の後に走る
  M->>M: PR が開いているかを見る
  Note over M: 閉じているので、プレビューもコメントも作らない
```

| `map-preview.yml` | 値 |
|---|---|
| 起動 | `pull_request` の `closed`（base ブランチを問わない）。<br>`map` ジョブがどの base の PR にもプレビューを作るので、絞るとその外の PR のプレビューが残る |
| `permissions`（ワークフローの最上位） | `contents: read`、`pull-requests: write` |
| `concurrency`（ワークフローの最上位） | `map` ジョブと同じ group の文字列、`cancel-in-progress: false`。<br>[⑦-9](#-9-ci-の構成の検査) の検査はこの位置を読む |
| `env`（ワークフローの最上位） | `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` |
| ジョブ `cleanup` の条件 | PR が同じリポジトリから来た |
| 準備 | `test` ジョブと同じ checkout、Corepack、Node.js、`pnpm install` |
| 消す（`id: remove`） | `CLOUDFLARE_API_TOKEN` があれば `node .github/scripts/map-preview.mjs delete --pr <番号>` |
| コメント | `actions/github-script@v9` が、最初の 100 件から目印を含むコメントを探し、あれば下の本文に書き換える。<br>無ければ何もしない |

書き換えた本文は、目印と見出しを残す。

```text
<!-- oidc-provider-map-preview -->
## OIDC Provider Map

The preview of this pull request was removed when it was closed (<理由>). The map of main is deployed by the push to main.
```

`<理由>` は消すステップの出力 `note`（`removed preview pr-<番号>`、`nothing to remove` など）である。
消すステップが走らなかったときは、`no Cloudflare secrets` になる。

実装：

- `.github/workflows/ci.yml`：`map`、ワークフローの `concurrency`
- `.github/workflows/map-preview.yml`
- `.github/scripts/map-preview.mjs`
- `.github/scripts/map-comment.mjs`：`commentBody`、`linkLines`、`buildLine`、`fitted`、`linesOutsideDetails`

## ⑦-8 lint

道具が前提にする書き方を、`pnpm run lint` で検査する規則を決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S8 here
  class S1,S2,S3,S4,S5,S6,S7,S9,S10 dim
```

```mermaid
flowchart LR
  O["前からある<br/>三つの lint"]
  A["lint-e2e-fixtures.mjs<br/>tests/e2e/specs"]
  B["lint-features.mjs<br/>tests/features"]
  C["lint-steps.mjs<br/>tests/steps"]
  D["lint-tests.mjs<br/>ja.yaml と固定した id"]
  E["test-steps の lint<br/>bddgen を二回"]
  O --> A --> B --> C --> D --> E
```

どの lint も、違反を一つずつ `<path>:<line>: <rule>: <message>` の形で標準エラーに出す。
違反があれば、その後に空行と下の表の「失敗の最後の行」を標準エラーに出し、終了コードを 1 にする。
違反が無ければ、成功の一行を標準出力に出す。
読むディレクトリが無ければ、違反は無い。

| lint | 読むファイル | 成功の行 | 失敗の最後の行 |
|---|---|---|---|
| `lint-e2e-fixtures.mjs` | `tests/e2e/specs` の下の `.ts`（ディレクトリごとに名前の順） | `E2E specs take test from tests/e2e/fixtures.ts.` | `<n> E2E fixture import violation(s).` |
| `lint-features.mjs` | `tests/features` の下の `.feature`（ディレクトリごとに名前の順） | `Feature files verified.` | `<n> feature file violation(s).` |
| `lint-steps.mjs` | `tests/steps` の下の、名前が `/\.[cm]?tsx?$/` に合うファイル。<br>`.d.ts` と、`node_modules`、`.features-gen`、`test-results` の下を除く | `Step definitions verified.` | `<n> step definition violation(s).` |
| `lint-tests.mjs` | `tests/steps/ja.yaml`、ステップ定義、リポジトリのテストのファイル | `Tests verified.` | `<n> test lint violation(s).` |

### ⑦-8-a E2E の spec の import

`lint-e2e-fixtures.mjs` は、spec が `test` を `tests/e2e/fixtures.ts` から取ることを確かめる。
`@playwright/test` の `test` は到達を記録しないので、それで書いたテストは何にも届かないように見えるからである。

- import の文を `/^[ \t]*import\s+(type\s+)?([^'";]*?)\s*from\s*['"]@playwright\/test['"]/gm` で探す
- `import type` の文は読み飛ばす
- 波括弧の外に名前がある（デフォルトの import か `* as` の import）と、規則 `e2e-fixtures` の違反である
- 波括弧の中で、`type` の付かない指定子の、`as` の前の名前が `test` なら違反である
- `expect` と型は `@playwright/test` から取ってよい
- 一つの import から二つの違反が出ることがあり、どちらも `import` の語の行で出す

| 違反 | 文 |
|---|---|
| 波括弧の外の名前 | `imports @playwright/test as "<外の名前>", which carries its own test: import { test } from '../fixtures' instead` |
| 波括弧の中の `test` | `imports test from @playwright/test: import { test, expect } from '../fixtures', so the reach of its tests is recorded` |

`<外の名前>` は、句から波括弧の部分と `,` を除き、前後の空白を除いたもの（`base`、`* as pw`）である。

### ⑦-8-b 機能ファイルの形

`lint-features.mjs` は、`@cucumber/gherkin` の parser（`tests/steps` から解決する）で機能ファイルを読む。
`gherkin-lint` を使わないのは、依存の `gherkin` 9 の `protobufjs` に high の勧告があり、`pnpm audit --audit-level=high` が落ちるからである。

| 規則 | 違反 |
|---|---|
| `parse-error` | parser が読めない |
| `empty-file` | `Feature` が無い |
| `no-scenarios` | `Feature` にシナリオが無い（`Rule` の中を含めて数える） |
| `scenario-id` | `@id:<id>` が無い、二つ以上ある、または id が `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` に合わない |
| `scenario-subject` | `@endpoint:`、`@function:`、`@scenario:` で始まり、その後に文字があるタグが無い |
| `scenario-target` | `@hono`、`@nextjs`、`@http` のどれも無い。<br>`Examples` のすべてにどれかがあればよい |
| `duplicate-scenario-name` | 同じ名前のシナリオが、どこかのファイルにある |
| `duplicate-id` | 同じ id のシナリオが、どこかのファイルにある |
| `unused-variable` | `Examples` の列が名前、ステップ、表、doc string のどこにも `<列>` で現れない。<br>または使った `<変数>` がどの列にも無い |

- `Feature` と `Rule` のタグは、その中のシナリオのタグとして数える
- `scenario-id` は id を重ねずに数えるので、`Feature` とシナリオに同じ `@id` があっても一つである
- `unused-variable` は、`Examples` を持つシナリオだけを見る
- 重なりは、名前の順に読んだファイルの先に出たシナリオを正とし、後のものを違反にする
- id が一つに決まらないシナリオは、id の重なりを比べない
- 実行先のタグの無いシナリオは、どの project も生成せず、走らない

| 規則 | 行 | 文 |
|---|---|---|
| `parse-error` | parser の誤りの行（無ければ 1） | parser の文 |
| `empty-file` | 1 | `The file has no Feature` |
| `no-scenarios` | `Feature` の行 | `The feature "<名前>" has no scenario` |
| `scenario-id` | シナリオの行 | `"<名前>" has no @id:<kebab-case-id> tag`、`"<名前>" has more than one id: @id:<a> @id:<b>`、`The id of "<名前>" is not kebab-case: @id:<id>` |
| `scenario-subject` | シナリオの行 | `"<名前>" names no subject: tag it, or its Feature, with @endpoint:<name>, @function:<name>, @scenario:<name>` |
| `scenario-target` | シナリオの行 | `"<名前>" runs on no target: tag it with @hono, @nextjs, @http` |
| `duplicate-scenario-name` | 後のシナリオの行 | `"<名前>" is also the name of the scenario at <path>:<line>` |
| `duplicate-id` | 後のシナリオの行 | `@id:<id> is also the id of the scenario at <path>:<line>` |
| `unused-variable`（使わない列） | 列の見出しのセルの行 | `The column "<列>" of the Examples of "<名前>" is used nowhere in the name or the steps` |
| `unused-variable`（列の無い変数） | シナリオの行 | `"<名前>" uses <変数>, which no column of its Examples defines`（`<変数>` は山括弧ごと出る） |

シナリオの行は、タグの行でなく `Scenario` の語の行である。

### ⑦-8-c ステップ定義の式

`lint-steps.mjs` は、TypeScript 7 の API（`typescript/sync`、`packages/map-analysis` から解決する）で、ファイルを仮想のプロジェクトに読む。
呼ぶ名前が識別子の `Given`、`When`、`Then`、`Step` の呼び出しの、最初の引数を確かめる。

| 順 | 違反 | 規則 | 文 |
|---|---|---|---|
| 1 | 引数が無い | `step-literal` | `<Name>() has no expression: pass a Cucumber Expression in single quotes as its first argument` |
| 2 | 正規表現のリテラル | `step-regexp` | `<Name>() is defined with a regular expression: write a Cucumber Expression ({int}, {string}, {word}, a/b, (s)) in single quotes instead` |
| 3 | 文字列のリテラルでない（テンプレート、変数、呼び出し） | `step-literal` | `<Name>() takes its expression from a template, a variable or a call: write the Cucumber Expression as a string literal in single quotes so the catalog can read it` |
| 4 | 二重引用符で書いた | `step-literal` | `<Name>() writes its expression in double quotes: use single quotes` |
| 5 | 改行を含む | `step-literal` | `<Name>() writes its expression over more than one line: keep it on one line` |
| 6 | 穴の外に ASCII でない文字がある | `step-ascii` | `<Name>('<式>') has non-ASCII characters outside its holes (<文字>): write the expression in English and its Japanese in tests/steps/ja.yaml` |

- `<Name>` は呼んだ名前、`<文字>` は見つけた文字を重ねずに区切りなしで並べたもの
- 一つの呼び出しは、表の順で最初に当たった違反一つだけを出す
- 行は引数の始まりの行で、引数が無いときは呼び出しの始まりの行である

穴は `{` から次の `}` までである。
穴の外の `\` は次の一字をエスケープし、その字も穴の外として数える。
カタログはステップ定義を書かれたとおりに読み、訳の表はその式を鍵にするので、この形に限る（[①-8-a](01-read.md#-8-a-語彙の読み方)）。

仮想のプロジェクトは、メモリの中だけにある設定 `.github/scripts/tsconfig.steps.json` である。

| 設定 | 値 |
|---|---|
| `compilerOptions` | `noLib: true`、`noResolve: true`、`types: []`、`jsx: 'preserve'`、`target: 'esnext'` |
| `files` | 読むファイルすべて |
| 読むファイルの中身 | メモリに置いた本文だけ。<br>import は解決しない |

プロジェクトかファイルを開けないときは、違反でなく例外で落ちる。
文は `The step-definition lint could not open its virtual TypeScript project` と `The step-definition lint could not parse <path>` である。

### ⑦-8-d 訳の表と固定した id

`lint-tests.mjs` は、ビルドした `packages/test-catalog/dist/index.js` を import し、`lintTests(<リポジトリのルート>)` を呼ぶ。
ビルドが無ければ `packages/test-catalog is not built: run pnpm run build first` を出して落ちる。
規則は `ja-table`（訳の表の鍵と穴）と `test-id-duplicate`（固定した id の重なり）の二つで、中身と文は [①-11](01-read.md#-11-テストの-lint) に書く。
訳が無いことは違反にしない。

### ⑦-8-e 未定義と曖昧なステップ

`tests/steps` の `lint` は `bddgen` を二回走らせる。
一回目はプロセス内の実行先（`tests/steps/playwright.config.ts`）、二回目は `http` の実行先（`tests/e2e/playwright.config.ts`）を生成する（[⑦-1-c](#-1-c-機能ファイルの-project)）。
どのステップ定義にも合わないステップと、二つ以上に合うステップがあると、生成が落ちる。

実行先を限るステップ定義は、`createBdd(test, { tags })` でタグを持つ。
プロセス内の定義は `not @http`、http の定義は `not @hono and not @nextjs` で、`common/` の定義はタグを持たない。
そのため、実行先に合わない定義を使うシナリオは、その実行先に定義が無いとして落ちる（[①-8-e](01-read.md#-8-e-ステップ定義の置き方)）。

lint の規則のテストは次にある。

- `.github/scripts/lint-e2e-fixtures.test.mjs`、`lint-features.test.mjs`、`lint-steps.test.mjs` は `pnpm run test:supply-chain` で走り、どれも最後にリポジトリに違反が無いことを確かめる
- `lint-tests.mjs` の規則は、`packages/test-catalog/src/__tests__/repository.test.ts`（`fixedIds`、`lintTests`）と `features.test.ts`（`checkTranslations`）

実装：

- `.github/scripts/lint-e2e-fixtures.mjs`：`lintSource`
- `.github/scripts/lint-features.mjs`：`lintFeatures`
- `.github/scripts/lint-steps.mjs`：`lintSources`、`nonAsciiOutsideHoles`
- `.github/scripts/lint-tests.mjs`
- `packages/test-catalog/src/lint.ts`：`lintTests`、`fixedIds`
- `packages/test-catalog/src/vocabulary.ts`：`checkTranslations`
- `tests/steps/package.json`：`lint`
- `tests/steps/support/in-process.ts`：`IN_PROCESS_TARGETS`
- `tests/steps/support/http.ts`：`HTTP_TARGETS`

## ⑦-9 CI の構成の検査

CI の構成が道具の前提を保っていることを、`pnpm run test:ci-gate` で確かめる規則を決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S9 here
  class S1,S2,S3,S4,S5,S6,S7,S8,S10 dim
```

`verify-ci-gate.mjs` は、`ci.yml`、`map-preview.yml`（あれば）、`packages/*` と `apps/*` とルートの `package.json` を読む。
YAML は、自前の小さな読み取り（`parseWorkflow`）で読む。

| 書き方 | 読み方 |
|---|---|
| 入れ子のマッピング、ブロックのシーケンス | 字下げで読む |
| 値も子も無いキー（`pull_request:` だけの行） | 空文字列 `''`。<br>キーはあるので、そのトリガはあるとみなす |
| フローのシーケンス（`[main]`） | `,` で分ける |
| 引用符 | 両端が同じ引用符のときだけ外す |
| コメント | `#` で始まる行だけを飛ばす。<br>行末の `# …` は値に残る |
| ブロックスカラー（`\|`、`>`） | 行ごとに前後の空白を除いて `\n` でつなぎ、末尾の空行を落とす |

ジョブは、ステップの `run` の前後の空白を除いた文字列が、コマンドと一字一句同じかで探す。
そのため、`pnpm run build:map` と `pnpm run test:ci` は、それぞれ一つのステップの `run` に単独で書く。
行末のコメントは値に残るので、その `run` の行にはコメントを書かない。

| 検査 | 規則 | 道具で足したか |
|---|---|---|
| `assertWorkflowVerifiesEveryPullRequest` | `on.pull_request` があり、`branches` も `branches-ignore` も持たない。<br>`branches` が `'**'` を含み、`!` で始まるものを持たなければよい。<br>`on` がシーケンス（`on: [push, pull_request]`）なら `pull_request` を含むとき、文字列（`on: pull_request`）なら `pull_request` のとき、絞らないトリガがあるとみなす | 足した |
| `assertWorkflowVerifiesMainPush` | `on.push.branches` に `main` がある | 前から。<br>`on.pull_request.branches` に `main` があることは確かめなくなった |
| `assertStaticVerificationGate` | `pnpm run test:ci` を走らせるジョブに、`pnpm run build` → `pnpm run typecheck` → `pnpm run test:ci` の順のステップがある | 前から |
| `assertMapFollowsTests` | `pnpm run build:map` を走らせるジョブが、`pnpm run test:ci` を走らせるジョブを `needs` に持つ。<br>同じジョブならよく、どちらかが無ければ確かめない | 足した |
| `assertMapSharesPreviewGroup` | 地図のジョブの、ジョブの `concurrency.group` が空でなく、`map-preview.yml` の最上位の `concurrency.group` と同じ文字列である。<br>両方の `cancel-in-progress` が `false` である。<br>地図のジョブか `map-preview.yml` が無ければ確かめない | 足した |
| `assertPreviewCleanupCoversEveryPullRequest` | `map-preview.yml` に `on.pull_request` があり、`branches` と `branches-ignore` を `assertWorkflowVerifiesEveryPullRequest` と同じ規則で確かめる。<br>地図のジョブか `map-preview.yml` が無ければ確かめない | 足した |
| `assertLocalMapJobFollowsCi` | 手元で `map` ジョブの検査を走らせるコマンド（`map-job.mjs` の `mapJobSteps`）が、`ci.yml` と同じコマンドを走らせる（次の「手元で走らせる map ジョブの検査」）。<br>地図のジョブが無ければ確かめない | 足した |
| `assertEveryPackageIsTypechecked` | `packages/*` と `apps/*` のどの `package.json` にも `typecheck` がある | 前から。<br>新しい `test-catalog`、`test-reach`、`apps/tests` にも要る |
| `assertLintGateIsBacked` | `pnpm run lint` を走らせるなら、どこかのパッケージに `lint` があるか、ルートの `lint` が `node` で検査を走らせる | 前から |
| `assertRootScriptsCoverApps` | ルートの `typecheck` が `--filter "./apps/*" typecheck` を、`test:ci` が `--filter "./apps/*" test` を含む | 前から。<br>`apps/tests` のテストもこれで走る |

- base を絞らないのは、前の PR のブランチを base にして積み重ねた PR にもテストと地図を走らせ、その PR を閉じたときにプレビューを消すためである
- 地図を後に置くのは、地図がテストのジョブの出力を読むからで、並べて走らせると結果の無いページができる
- group を同じにするのは [⑦-7-b](#-7-b-閉じた-pr-のプレビュー) の理由による
- 検査は表の順に走り、最初に落ちた検査の理由だけを標準エラーに出して、終了コード 1 で終わる
- すべて通ると `CI gate verified: pull requests of every base branch, main push trigger, build / typecheck / test order, the map after the tests and with the preview cleanup of every pull request, the local run of the map job (pnpm run test:map-job) with the commands of CI, typecheck coverage (packages and apps)` を出す
- 規則のテストは `verify-ci-gate.test.mjs` にあり、`pnpm run test:supply-chain` で走る

`assertMapSharesPreviewGroup` の比べ方は次のとおりである。

- 二つの group は、どちらも文字列にして前後の空白を除いてから比べる
- `cancel-in-progress` も文字列にして前後の空白を除き、`'false'` と比べる
- `cancel-in-progress` を書かないときは、`'false'` とみなす
- `map-preview.yml` の `concurrency` をジョブの中に置くと、最上位に無いので group は「なし」として落ちる

道具で足した四つの検査は、落ちると次の文を出す。
`<絞り方>` は、絞っている最初のキー（`branches`、`branches-ignore` の順に見る）とそのパターンを `, ` でつないだもの（`branches（main）`、`branches-ignore（ccr-*）`）である。

| 検査 | 文 |
|---|---|
| `assertWorkflowVerifiesEveryPullRequest`（トリガが無い） | `CI ワークフローが pull request で起動しません。on に pull_request を追加してください。PR の変更がマージ前に検査されず、地図のプレビューも作られません。` |
| `assertWorkflowVerifiesEveryPullRequest`（base を絞る） | ``CI ワークフローの pull_request が base ブランチを絞っています（on.pull_request.<絞り方>）。PR は前の PR のブランチを base にして積み重ねることがあり、絞った外の base の PR にはテストも地図も走りません。on.pull_request から branches と branches-ignore を外してください（branches を `**` だけにしても構いません）。`` |
| `assertMapFollowsTests` | ``CI の <地図のジョブ> ジョブは `pnpm run build:map` を実行しますが、`pnpm run test:ci` を実行する <テストのジョブ> ジョブを needs に持っていません。地図はテストの結果と到達をテストのジョブの出力から読むため、そのジョブの後に走らせてください。`` |
| `assertMapSharesPreviewGroup` | `CI の <地図のジョブ> ジョブの concurrency の group（<group か なし>）が、map-preview.yml の group（<group か なし>）と一致していないか、cancel-in-progress が false ではありません。プレビューの作成と削除を同じ group で順に走らせないと、閉じた PR のプレビューが削除の後に作り直されて残ります。` |
| `assertPreviewCleanupCoversEveryPullRequest`（トリガが無い） | `map-preview.yml が pull request で起動しません。CI の地図のジョブが作った PR のプレビューが、PR を閉じても消えずに残ります。on.pull_request（types: [closed]）を追加してください。` |
| `assertPreviewCleanupCoversEveryPullRequest`（base を絞る） | `map-preview.yml の pull_request が base ブランチを絞っています（on.pull_request.<絞り方>）。CI の地図のジョブはどの base の PR にもプレビューを作るので、絞った外の base の PR を閉じても、そのプレビューが消えずに残ります。on.pull_request から branches と branches-ignore を外してください。` |

### 手元で走らせる map ジョブの検査

`map` ジョブだけが走らせる検査は、lint、typecheck、テストを手元で通しても見えない。
関連するテストは計った到達で決めるが、計測も地図のビルドも CI だけが走らせていたからである。
`pnpm run test:map-job`（`map-job.mjs`）は、`test` ジョブの計測と `map` ジョブの検査を、手元で段の順に走らせる。
PR を出す前と、PR に push する前に通す（[⑦-10](#-10-貢献者の規則)）。

| 段 | コマンド | 足す変数 | CI のステップ |
|---|---|---|---|
| `build` | `pnpm run build` | なし | `test` ジョブの Build packages |
| `measure` | `pnpm --filter "./packages/*" test`、`pnpm --filter "./apps/*" test`。<br>`--e2e` を付けると、続けて `pnpm run test:e2e` | `MARONN_REACH=1`、`MARONN_TEST_REPORTS=<ルート>/work/test-reports` | `test` ジョブの Unit & Integration tests（`test:ci` のうち、到達を計る二つ）と E2E tests |
| `map` | `pnpm run build:map` | `MAP_BASE=<base>`、`MAP_HISTORY_BASE=origin/main`、`MAP_TEST_REPORTS=<ルート>/work/test-reports` | `map` ジョブの Build the map |
| `map-checks` | `core`、`experimental`、`google-login` の `build`、地図の `typecheck`、地図の `test` | なし | `map` ジョブの Check map types and layout |
| `map-e2e` | 地図の `test:e2e` | なし | `map` ジョブの E2E tests of the map |

- `<base>` は `--base <ref>`、無ければ環境変数 `MAP_BASE`、それも無ければ `origin/main` である
- `--from <段>` と `--to <段>` で、走らせる範囲を選ぶ。段の名前が無いときと、順が逆のときは、何も走らせずに断る
- `map` の段を走らせるときは、`<base>` と `origin/main` がコミットを指すことを、何かを走らせる前に `git rev-parse --verify` で確かめる
- `measure` の段は、前に `work/test-reports` を消す。前に計った報告が残ると、別のブランチの到達で関連するテストを決めるからである
- `map` の段は、前に `work/test-reports/reach/` に `vitest-*.jsonl` があることを確かめ、無ければ断る。報告が無くても地図は作れるが、関連するテストの検査が CI より緩くなる
- コマンドはシェルで走らせ、出力をそのまま見せる。落ちたコマンドで止まり、その終了コードで終わり、段の名前と `--from <段>` での続け方を出す
- 知らない引数と、値の無い `--base`、`--from`、`--to` は、使い方を添えて断る

CI と違うところは三つある。

- CI は PR のマージコミットを base の SHA と比べ、手元は作業ツリーを `<base>` と比べる
- `--e2e` を付けないと、OP の E2E の到達を計らない。到達の無い E2E のテストは、リクエストするエンドポイントで関連を決める（[④](04-pull-request.md)）ので、E2E のテストだけを関連するテストにした変更は、CI のほうが厳しく見る
- プレビューのデプロイと PR のコメントはしない

`assertLocalMapJobFollowsCi` は、`mapJobSteps`（`--e2e` を付けたときの段）を `ci.yml` とルートの `package.json` に突き合わせる。
`run` は、行と `&&` で分けたコマンドごとに比べる。

| 規則 | 落ちたときの文 |
|---|---|
| ルートの `package.json` に、`node .github/scripts/map-job.mjs` を含む script がある | ``ルートの package.json に `node .github/scripts/map-job.mjs` を実行する script がありません。CI の map ジョブだけが落とす検査を、PR を出す前に手元で走らせる道がなくなります。`` |
| 地図のジョブが走らせる `pnpm` のコマンドは、どれも段にある。<br>`pnpm install` で始まるものと `playwright install` を含むものは、CI の機械の準備なので除く | ``CI の <地図のジョブ> ジョブは `<コマンド>` を実行しますが、手元の検査（.github/scripts/map-job.mjs の mapJobSteps）にありません。手元で通った変更が CI で落ちるので、同じコマンドを段に足してください。`` |
| 地図のジョブが `pnpm run build:map` のステップに渡す `MAP_` の変数は、段でも渡す。<br>`MAP_PR`、`MAP_PR_TITLE`、`MAP_PR_URL`、`MAP_PULLS`（`CI_ONLY_MAP_ENVIRONMENT`）は、ページとコメントに載せるだけなので除く | ``CI の <地図のジョブ> ジョブは `pnpm run build:map` に <変数> を渡しますが、手元の検査（.github/scripts/map-job.mjs の mapJobSteps）は渡しません。地図のビルドが CI と違う入力で検査することになります。`` |
| `MARONN_REACH` を渡す段がある | `手元の検査（.github/scripts/map-job.mjs の mapJobSteps）に、MARONN_REACH を渡して到達を計る段がありません。到達が無いと、関連するテストの検査が CI より緩くなります。` |
| その段のコマンドは、`pnpm run test:e2e` を除き、どれもルートの `test:ci` の一部である | ``手元の検査が到達を計る `<コマンド>` は、ルートの package.json の test:ci にありません。CI が計るテストと手元が計るテストがずれます。`` |
| `ci.yml` のどこかのステップが、`MARONN_REACH` を渡して `pnpm run test:ci` を走らせ、どこかのステップが、`MARONN_REACH` を渡して `pnpm run test:e2e` を走らせる | ``CI に、MARONN_REACH を渡して `<コマンド>` を実行するステップがありません。手元の検査（.github/scripts/map-job.mjs）は、CI がこのコマンドで到達を計ることを前提にしています。`` |

実装：

- `.github/scripts/verify-ci-gate.mjs`：`parseWorkflow`、`assertWorkflowVerifiesEveryPullRequest`、`assertMapFollowsTests`、`assertMapSharesPreviewGroup`、`assertPreviewCleanupCoversEveryPullRequest`、`assertLocalMapJobFollowsCi`、`verifyCiGate`
- `.github/scripts/verify-ci-gate.test.mjs`
- `.github/scripts/map-job.mjs`：`mapJobSteps`、`parseArguments`、`selectSteps`、`hasMeasuredReach`、`runMapJob`
- `.github/scripts/map-job.test.mjs`

## ⑦-10 貢献者の規則

貢献者に課す書き方と、それを検査する場所を決める。

```mermaid
flowchart LR
  S1["⑦-1<br/>スクリプト"]
  subgraph BUILD["ビルドと配信"]
    direction LR
    S2["⑦-2<br/>データの段"] --> S3["⑦-3<br/>ビルドと検査"] --> S4["⑦-4<br/>/tests/"]
  end
  subgraph CI["GitHub Actions"]
    direction LR
    S5["⑦-5<br/>test ジョブ"] --> S6["⑦-6<br/>Codecov"]
    S5 --> S7["⑦-7<br/>map ジョブ"]
  end
  S8["⑦-8<br/>lint"]
  S9["⑦-9<br/>構成の検査"]
  S10["⑦-10<br/>貢献者の規則"]
  S1 --> S2
  S1 --> S5
  S7 --> S2
  S5 --> S8
  S5 --> S9
  S8 -.-> S10
  S3 -.-> S10
  classDef here fill:#fde68a,stroke:#b45309,stroke-width:3px,color:#111
  classDef dim fill:#f3f4f6,stroke:#9ca3af,color:#6b7280
  class S10 here
  class S1,S2,S3,S4,S5,S6,S7,S8,S9 dim
```

規則は、道具が要るものに限る。
無くても画面が欠けたり CI が落ちたりしない書き方は、課さずに勧める。

| 課す規則 | 理由 | 検査 |
|---|---|---|
| トップレベルの `describe` に関数名を書く | ユニットテストの対象を、その名前を import から型で引いて決める（[①-3-d](01-read.md#-3-d-describe-が名指す関数とコード)） | 検査しない。<br>引けないテストは対象の無いテストとして `tests.json` の `unknown.subject` に数える |
| E2E の spec は `tests/e2e/fixtures.ts` の `test` を使う | 計測した実行で到達を記録する（[②-7](02-measure.md#-7-e2e-のテストごとの到達)） | `lint-e2e-fixtures.mjs` |
| `// @test-id <id>` と `@id:<id>` で固定した id は一意にする | 一つの id は一つのテストを指す | `lint-tests.mjs`、`lint-features.mjs` |
| シナリオに `@id:`、対象のタグ、実行先のタグを付ける | カードの id と対象を決め、走らせる実行先を選ぶ | `lint-features.mjs` |
| ステップ定義の式は、単一引用符の一行の文字列で、穴の外を英語で書く | カタログが式を書かれたとおりに読み、訳の表の鍵にする | `lint-steps.mjs` |
| 未定義と曖昧なステップを作らない | 生成できないシナリオは走らない | `bddgen` |
| 訳の表の鍵は式か言い回しにし、穴を一度ずつ使う | 訳を機械で組み立てる | `lint-tests.mjs` |
| エンドポイントに届く実装の変更で、関連するテストを足しも変えもしないときは、変更メモのその関数の節に `テストを変えない理由:` で始まる行を書く | テストを変えない判断を、変更ごとに人にさせる | 地図の検査（[⑦-3-b](#-3-b-地図の検査)）。<br>行の読み方は ④ |
| PR を出す前と、PR に push する前に、`pnpm run test:map-job` を通す | 関連するテストの検査、地図の型検査・テスト・E2E は `map` ジョブだけが走らせ、lint、typecheck、テストを手元で通しても見えない | 走らせたかどうかは検査しない（落とすのは CI の `map` ジョブ）。<br>コマンドが CI と同じものを走らせることは `verify-ci-gate.mjs` の `assertLocalMapJobFollowsCi`（[⑦-9](#-9-ci-の構成の検査)） |
| 計測する Vitest の実行は、到達の行にその関数の名前がある | 道具の更新で到達の行がずれると、どの関数にもテストが届いていないことになり、次に実装を変えた PR の検査が落ちる | 計測した実行そのもの（[②-3-c](02-measure.md) の「到達とソースの照合」） |

あれば表示が良くなるものは次のとおりである。

- `it` の直上の仕様のコメント（`// RFC 6749 §5.2: ...`）
- 日本語の訳（`it` の直上の `// ja: ...`、`Feature` と `Scenario` の下の `ja:` の行、`tests/steps/ja.yaml` の行）
- `it` の直上の `// @aspect <観点>` と `// @subject <関数の id>`（規則で観点や対象を拾えないときの補正）
- API テストのパスを、コードから読める形（文字列、`TEST_ISSUER` との連結、定数、パスを返す関数、[①-5-b](01-read.md#-5-b-url-の読み方)）で書くこと（実行時に組み立てたパスは行き先が `unknown` になり、エンドポイントの対象が付かない）

課さないものは次のとおりである。

- 既存のテストの書き直し（読めないテストは、対象や観点の無いテストとしてファイルと検索に出る）
- 生成したテスト（`.features-gen/`）のコミット
- 訳の欠け

規則を書いた場所は、次のとおりである。

| 場所 | 書いてある規則 |
|---|---|
| `apps/map/docs/design-test-catalog.md` の「8. 貢献者に課す規則」 | `describe` の関数名、機能ファイルのタグとステップ定義の式、`@test-id` の一意、E2E の spec の `test`、`テストを変えない理由:` の行と、あれば良くなるもの、課さないもの |
| `apps/map/README.md` の「変更メモと CI」 | 地図の検査が CI を落とす二つの条件と、雛形を作るコマンド |
| `apps/map/docs/design-change-trail-and-decision-cases.md` の「貢献者に課す規則」 | PR の前に `pnpm run test:map-job` を通すことと、計測する実行が到達の行を確かめること |
| `AGENTS.md` の「守ること」と `skills/provider-map-implementation/SKILL.md` の「修正後を検証する」 | PR の前に `pnpm run test:map-job` を通すことと、落ちたときの直し方 |
| `apps/map/changes/README.md` の「テストを変えないとき」と「雛形を作る」 | 理由の行の読み方と、雛形の作り方 |
| `.github/scripts/lint-e2e-fixtures.mjs`、`lint-features.mjs`、`lint-steps.mjs`、`lint-tests.mjs` の先頭のコメント | 各 lint の規則 |
| `packages/test-catalog/src/lint.ts` の先頭のコメントと `tests/steps/ja.yaml` の先頭のコメント | 訳の表の鍵と穴、固定した id |
| `tests/catalog/aspects.yaml` の先頭のコメント | 観点の決まり方と宣言 |

`describe` の規則を書いた場所は、設計の §8 だけである。

実装：

- `apps/map/docs/design-test-catalog.md`
- `apps/map/README.md`
- `apps/map/changes/README.md`
- `tests/catalog/aspects.yaml`
- `tests/steps/ja.yaml`

## この章の出力

⑦ は最後の部で、ほかの部には渡さない。
人と CI が受け取るものは次のとおりである。

- `<地図の URL>/tests/` のテストのページ（PR ごとのプレビューと、main の本番）
- 地図の PR のコメント（「関連するテストに変更の無い実装の変更」の節、畳んだテストの節、「開く」の行の `[テスト]` と `[Codecov]`）
- Codecov の PR のコメント（patch coverage、失敗したテスト、flaky なテスト）
- artifact の `test-reports`、`oidc-provider-map`、`oidc-e2e-reports`
- CI の合否（lint、`test:ci-gate`、地図の検査の `untested`）

[全体像](README.md) ｜ ← [⑥ テストのページ](06-viewer.md) ｜ ⑦ ビルドと CI
