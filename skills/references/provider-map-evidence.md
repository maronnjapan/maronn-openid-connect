# 地図の出力を証拠として読む

実装用とレビュー用の skill の共通資料である。リポジトリルートから参照する。規則の基準は設計文書と検査である。過去の調査結果や件数を、今回の正解として固定しない。

## 読む実装

- `apps/map/README.md`、`apps/map/docs/`、`apps/map/changes/README.md`
- `packages/code-graph/src/roots.ts`、`resolve.ts`、`graph.ts`、`steps.ts`
- `packages/map-analysis/src/analyze.ts`、`tree.ts`、`impact.ts`、`model.ts`、`check.ts`、`wiring.ts`、`generated.ts`、`chunks.ts`
- `packages/cli/extract.json`、`packages/cli/scripts/collect.mjs`、`packages/cli/src/extract/graph.ts`、`extract/templates.ts`、`steps/pieces.ts`、`generate.ts`、`explain/`、`flow/`
- `.github/scripts/lint-*.mjs`、関係する `package.json`

カタログに載ること、本体の木があること、エンドポイントから実行・変更が届くことを区別する。地図の根はエンドポイント本体で、context/provider の初期化は自動では根にならない。CLI が読む step の meta と範囲がどこから来るかもコードで確かめる。

| 証拠 | 確認するもの |
| --- | --- |
| `map.json.flows[].endpoints[].root` | エンドポイントの実際の根 |
| frame の `tree.nodes` / entry の `sites` | 実行の呼び出しと型で解決した target |
| `tree.implements` / `members` | interface の実装と、その実装が呼ぶもの |
| `changes.frames[].reach` | 実際の PR 比較で届く endpoint・道筋・必要な feature |
| `map.json.wiring` / untraceable target | 追えない配線の場所と理由 |
| `map.json.generated` | 生成後の関数ごとの、生成元の関数、書き換えた CLI の関数、変わった行 |
| `chunks.jsonl` | 関数と実装を 1 行ずつにした、検索用のデータ（`links` で呼び出し先、実装、呼び出し元、生成元へたどる） |
| `pnpm map:history`（`history/` のデータ） | main に入った変更ごとの意図（PR の本文、変更メモ）、関数ごとの差分、その関数の今の場所 |

`pnpm map:history --function <名前か id>` を実行すると、その関数を変えた変更が、変更メモのその関数の節と差分とともに新しい順に並ぶ。`pnpm map:history pr-<番号>` では、その変更が関数ごとに並ぶ（大きな変更は `--summary` でファイルごとの関数と差分の大きさを、`pr-<番号> --function <名前>` でその変更の一つの関数を見る）。差分は変更したときのものなので、添えられた今のコードの行を読んで判断する。地図をビルドした後に使う。

`FunctionEntry.calls` は deferred を含む。それだけの再帰探索では実行・到達を証明できない。factory 自身の実行と返したメンバーの実行、callback の登録と呼出し、interface 単位の接続と値の構築元をそれぞれ区別する。型が同じだからといって instance や middleware の適用順まで確定しない。

## 比較対象とコマンド

Node / pnpm の版はルートと関係 package の `package.json`（`engines` / `packageManager`）で確認する。

PR のマージ先は、利用者がほかに指定していなければ `main` である。実際の PR の base とローカル参照を確認する。背景ブランチ・調査用 checkpoint と PR の base を混同しない。生成時の SHA、dirty 状態、比較先とコマンドの終了結果を記録する。

```sh
pnpm install
pnpm run build
MAP_BASE=origin/main pnpm run build:map
node scripts/audit-wiring.mjs --output work/wiring-inventory.json
node scripts/check-wiring-audit.mjs work/wiring-inventory.json apps/map/public/data/map.json work/wiring-coverage.json
node scripts/inspect-map-wiring.mjs apps/map/public/data work/map-evidence.json '<対象の id の正規表現>'
```

比較先が異なる場合は、確認した base を `MAP_BASE` に使う。`build:map` を実行すると、出力検査と全候補照合も実行される。最後の正規表現は表示を絞り込むためのもので、リポジトリ全体の形の探索の代わりにはならない。索引・frame の形は `apps/map/src/types.ts` と `packages/map-analysis/src/model.ts` で確認する。

生成データは `apps/map/public/data/` に書き出される。scratch・ログ・比較前のコピーは `work/` に置く。レビューでも、必要なビルドと一時ファイルの作成はしてよい。作業ツリーに既存の変更があれば、レビューする差分と混ざらないように、独立した worktree を使う。

## 横断して探す形

`apps/hono`、`apps/nextjs`、`packages/` を対象に、context の書込み・上書き、middleware/hook 登録、module initializer、callable な変数・引数・戻り値、匿名 options、中間 object・spread・別名、返される method を探す。依頼された箇所の名前を検索しただけで、全件を調べたことにしない。

各候補に実際の call/実装の橋/配線診断を対応づける。対象外なら範囲と理由を示す。`uncovered` や型 API の失敗を黙って除外しない。理由付きの未解決は、それだけでは不具合ではない。

## 検査と報告の境界

```sh
pnpm run lint
pnpm run typecheck
pnpm --filter "./packages/*" test
pnpm --filter "./apps/*" test
pnpm --filter @maronn-openid-connect/cli test:matrix
```

```sh
pnpm run test:map-job
```

`pnpm run test:map-job`（`.github/scripts/map-job.mjs`）を実行すると、CI の `map` ジョブでだけ落ちる検査が、手元で CI と同じコマンドで走る。段は `build`（ライブラリのビルド）、`measure`（`MARONN_REACH=1` でテストごとの到達を `work/test-reports` に計る）、`map`（`MAP_BASE`、`MAP_HISTORY_BASE`、`MAP_TEST_REPORTS` を渡した `build:map`。変更の説明と、関連するテストの検査を含む）、`map-checks`（地図の型検査とテスト）、`map-e2e`（地図の E2E）である。`--base <ref>` で比べる先を、`--from <段>` と `--to <段>` で走らせる範囲を選ぶ。`--e2e` を付けると、OP の E2E の到達も計られる。付けないときは、到達の無い E2E のテストの関連が、テストがリクエストするエンドポイントで決まる。そのため、E2E のテストだけを関連するテストにした変更は、CI のほうが厳しく検査される。地図の E2E では Playwright の Chromium が使われる。その版をダウンロードできない機械では、`MAP_E2E_CHROMIUM` に、機械にある Chromium の実行ファイルを渡す。段のコマンドが `ci.yml` と同じであることは、`pnpm run test:ci-gate` で確かめられる。

`MAP_TEST_REPORTS` を渡さない `build:map` では、計った到達が使われない。関連するテストが、テストがリクエストするエンドポイントだけで決まるので、CI より検査が緩い。PR の検査の根拠にするのは、計った報告を渡したビルドである。

必要な検査は変更範囲と repository の規則から決める。ソースを変えた検査を、その変更前の成功だけで代用しない。成功・失敗・未実行・環境で実行不可を分け、失敗した出力と原因を残す。ローカルの成功を GitHub Actions の成功や、ブラウザ E2E・外部 OIDF 実環境テストの成功として報告しない。

OP のコードでフレームワークを import してよいのは、フレームワークのファイル（`hono.ts`、`nextjs.ts`。Next.js では `route.ts` と `page.tsx` も）だけである。このファイルには、パスの登録、リクエストを `ProviderRequest`（`http.ts`）にする変換、`ProviderResponse` をフレームワークのレスポンスにする変換だけを書く。CORS、405、依存の組み立て、エンドポイントの処理、画面の描画は、ほかのファイルに書く。`pipeline.ts` などのハンドラーは `ProviderRequest` を受け取って `ProviderResponse` を返す。このファイルのほかでは、Fetch API の `Request` / `Response` / `Headers` / `FormData` を受け取らず、返さず、作らない（外へ出す `fetch()` の応答を読むのはよい）。共有側の関数（ステップ、その下の関数、機能のロジック、ストア、リゾルバ）は、型の付いた依存（`ProviderDependencies` の `Pick`）と取り出し済みの値を受け取り、値かレスポンスの記述（`EndpointResponse`）を返す。ハンドラー、マッパー、共有側のファイルは、Hono と Next.js の二つのツリーに同じ内容で置く。`node .github/scripts/lint-provider-layers.mjs` で検査される。許可リスト（`.github/scripts/provider-layers-allowlist.json`）は空で、新しいファイルを足して通さない。層の定義は `apps/map/docs/design-one-file-per-framework.md` にある。

テストの検証は `it` 本体に置き、helper と hook で `expect` を呼ばない（Playwright の `test` / 登録済み BDD step は各 runner のテスト本体）。`node .github/scripts/lint-expect-scope.mjs` では、テストファイル以外の support module も AST で調べられる。移動前後で検証項目・実行順・非同期の待機が保たれているかも確認する。
