# maronn-openid-connect

最新の OpenID Connect（OIDC）および OAuth 仕様をJavaScript が動く環境で検証するための OSS ライブラリです。

## プロジェクトについて

PR の変更内容を読んだ後の理解度確認には、[PR から作問する初期設定・操作手順](docs/pr-quizzes.md)を使えます。このリポジトリで作る鍵の発行画面・権限・保存先と、Actions の **Request a PR quiz** から依頼して公開後の問題を開くまでの操作を記載しています。readRFCInMobile 側の準備手順への案内も含みます。

### コンセプト

**「最新の OIDC/OAuth 仕様を簡単に動く形で検証できる OSS ライブラリ」**

OAuth/OIDC 周辺の認証および認可技術をすぐに試せるツールとして開発しています。
IDaaSや有名

### ターゲットユーザー

対象は PoC 開発者と、本番導入を見据える開発者です。
学習者への手厚いサポートは主目的としません。

### ほかのライブラリと違う点

| 観点 | 内容 |
|---|---|
| **Speed** | 新しい OIDC/OAuth 仕様が出たとき、早期に実装して追随する |
| **Fidelity** | Conformance テストに通る状態を保ち、仕様どおりに動くことを示す |
| **Portability** | Web 標準 API だけを使用し、JavaScript が動く環境で動作させる |

### リリース方針

主要フローの7割から8割が動く状態になったら先にリリースし、オプショナルな実装と Conformance 通過はその後に追加します。
「完璧になってから出す」より「動くものを早く出して改善する」ことを優先します。
ただし、テストコードで主要ケースを網羅し、仕様参照を明記することは必須です。

## ディレクトリの構成

### core（apps/hono/src/oidc-provider/core）

OpenID Connect Provider のコア機能です。
ID Token の生成、認可エンドポイント、トークンエンドポイントの内部処理など、仕様に準拠した主要ロジックを持ちます。
パッケージにはせず、npm でも配りません。Hono の OP（`apps/hono`）の中に置き、`apps/hono` は相対パスで、`apps/nextjs` は `src/app/_oidc-provider/core/index.ts` を通して import します。
`packages/cli` が、生成するコードの `core/`（Next.js は `_oidc-provider/core/`）にソースを写すので、利用者は core も生成したコードの一部として読み、変えられます。

### packages/cli

OpenID Connect 関連機能をプロジェクトへ導入する CLI ツールです。
Authorization Code Flow や OpenID Connect の拡張機能を実行するためのコードを生成します。
`maronn-oidc graph` を実行すると、生成される OP が、エンドポイントとステップの図（Mermaid）か JSON のフロー文書として書き出されます。
フロー文書を編集して `--flow` で渡すと、ステップを消したり並べ替えたりした OP を生成できます。
既定では無効の機能は、`--enable` で加えます。実験的機能（`packages/experimental`）と拡張機能があります。
PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA、RP-Initiated Logout、Back-Channel Logout、Front-Channel Logout、Session Management は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。DPoP と mTLS も同じ構成です。`google-login` は専用のパッケージ（`packages/google-login`）を使います。

### FAPI 2.0 OP

[Security Profile Final と Message Signing Final の機能台帳](docs/fapi2-ledger.md)に、認定表の全11項目、設定例、各エンドポイントの検証条件をまとめています。
`maronn-oidc generate hono --fapi2` で既存の OP の設定をまとめて選べます。要求と応答の両方に署名を求める場合は `--enable request-object,jarm` を追加します。クライアント証明書は nginx などで検証してください。
[ローカルの公式スイート実行手順](tests/conformance/README.md#fapi-20-op)には、検証用 OP と nginx の構成もあります。

### packages/google-login

Sign in with Google（Google Identity Services の redirect mode）を、CLI が生成した OP のログイン手段として使うための拡張パッケージです。
Google が `login_uri` へ POST する ID トークンの検証は Google 公式の `google-auth-library` に委ね、このパッケージは `g_csrf_token` の Double Submit Cookie 検証、任意の `hd` / `email_verified` の確認、core の認証トランザクションへの束縛（nonce）を提供します。ログイン画面の UI は生成せず、置くべき GIS の設定（`g_id_onload` の属性）だけを Node 非依存のサブパス `@maronn-openid-connect/google-login/sign-in` で組み立てます（プレーン HTML / React / Vue のどれでも使えます）。
単体で使うものではなく、`packages/cli` の生成コードから呼び出す想定です。core には依存せず、core の認証トランザクションとは生成コードがつなぎます。`maronn-oidc generate <framework> --enable google-login` で生成コードに組み込まれ（拡張機能。既定では無効）、ログイン画面の「Google でログイン」ボタンと `POST /login/google` の受け口が追加されます。`samples/express-flyio` / `samples/fastify-flyio` / `samples/nextjs-vercel` は `GOOGLE_CLIENT_ID` を設定すると Google ログインが有効になります。
`google-auth-library` の要件により Node.js 22 以上限定で、エッジランタイムでは動きません。

### apps/*

CLI が生成コードを抽出する元の、全機能オンの OpenID Provider です。
private な workspace パッケージで、それぞれ単体で起動できます。
`apps/hono`（`@maronn-openid-connect/app-hono`）は Hono の OP で、`pnpm --filter @maronn-openid-connect/app-hono dev` を実行すると、`src/server.ts` でメモリ DB に開発用のクライアントとユーザーが登録され、リクエストの待ち受けが始まります。

`src/oidc-provider/` が CLI の抽出範囲で、core（`src/oidc-provider/core/`）もこの中にあります。
Hono のルーターに触れるのは `hono.ts` だけで、このファイルがパスを登録し、Hono のリクエストを OP が受け取る値（`http.ts` の `ProviderRequest`）に、OP が返した値（`ProviderResponse`）を Hono のレスポンスに変換します。
Express と Fastify の同じ役割のファイルは `src/web/` にあり、ほかのフレームワークへ移すときは、このファイルだけを書き直します。
エンドポイントは `endpoints/<endpoint>/pipeline.ts` に `// [step-id]` 付きの呼び出し列を持ち、ステップは `steps/<id>.ts` に一つずつ置いて `meta` で自分を記述します。
機能は `features/<id>/` のディレクトリで、`feature.ts` がフック（routes、discovery、context など）で base への差し込み先を宣言します。
有効な機能は `features/enabled.ts` が列挙し、DB は `db/memory/`、`db/sql/`、`db/kv/` が同じ export 名で `db/index.ts` から選ばれます。

`apps/nextjs`（`@maronn-openid-connect/app-nextjs`）は Next.js（App Router）の OP で、`pnpm --filter @maronn-openid-connect/app-nextjs dev` を実行すると `next dev` が起動し、`src/instrumentation.ts` で開発用のクライアントとユーザーが登録されます。
`src/app/` が CLI の抽出範囲で、App Router の作法のまま書いています。
ルートは `route.ts` と `page.tsx` が登録し（機能のものはその機能の route group `(<feature-id>)/` に入ります）、エンドポイントの処理、ステップ、機能のロジックは `_oidc-provider/endpoints/` と `_oidc-provider/features/<id>/` に置き、有効な機能は `_oidc-provider/features/enabled.ts` に並べます。
`_oidc-provider/` の下の `pipeline.ts`、ステップ、その下のファイルは、apps/hono の同じ相対パスのファイルと同じ内容です（`pnpm run lint` で確かめられます）。
Next.js を import するのは `_oidc-provider/nextjs.ts` だけです。
DB は apps/hono と同じ `_oidc-provider/db/{memory,sql,kv}/` で、このアプリは `--db kv`（ローカルは node:sqlite）で動きます。

生成コードを直すときは、この二つのアプリの実コードと隣のテストを直します。
OP 以外の役割（クライアントやリソースサーバー）は置きません。

例外が `apps/map`（`@maronn-openid-connect/map`）で、これは OP ではなく、生成される OP の地図を見るページです。
フレームワークと機能を切り替えると、その構成のエンドポイントの処理が字下げした行で表示され、呼び出しをその場で開いて下の関数までたどれます。
分岐ごとに進む側を選ぶと、その道筋で通らない行が灰色になります（行は消えません）。
`/token` なら「refresh_token グラントを検証する」のような、よく使う選択も並びます。
「▶ フローで見る」を押すと、エンドポイントや関数が Mermaid のようなフローチャート（開始、ステップの箱、判断のひし形、ラベル付きの矢印、終わりと失敗の端）で描かれ、選んだ道筋が、リクエストが通る順に流れる矢印で再生されます。
左で目的（ケース）を選ぶと、そのリクエストが地図の OP で準備されます。リクエストを書き換えて実行すると、OP が実際に動かした順の記録から、そのリクエストが通った道筋が再生されます。
地図の OP は、`apps/hono` のサーバーアプリ（全機能オン）を地図と同じ Worker にデプロイしたもの（`packages/live-op`）で、地図のページと同じオリジンの OP のパス（`/authorize`、`/token` など）で動きます。
読者ごとのワークスペース（Cloudflare では Durable Object）で状態がリクエストの間で保たれるので、使った認可コードは使ったまま、ログインしたセッションはログインしたままで、ブラウザのタブや curl から送ったリクエストも地図で開けます。
処理の流れは、ビルド時に `packages/map-analysis` で TypeScript のコンパイラを使って読み取られます（React + Vite のページを Cloudflare Workers に静的アセットとして置き、同じ Worker で地図の OP を動かす）。
地図は `pnpm run build:map` でビルドします。PR ごとに、`ci.yml` の `map` ジョブ（テストの後）でプレビューが発行されます。
地図とは別の画面（`apps/tests`、地図の URL の `/tests/`）には、エンドポイントとステップごとのテストケース、そのテストのコード、ユニットテストの無いステップ、PR のテストの差分が表示されます（データは、地図のビルドで `packages/test-catalog` を使って作られます）。
テストの多いエンドポイントは「ケースで確かめる」で、リクエストの道筋ごとに、通るステップのテストと、起こり得る失敗をテストが期待しているかを確かめられます。
ケースを選ぶと、その道筋を通ったリクエストの例（① リクエスト）、通ったステップと各ステップでの判断・実行した関数（② ステップ）、レスポンス（③ 結果）が上から順に表示されます。
リクエストの例は、API テストを計測して実行したとき（`MARONN_REACH=1`、CI の `test` ジョブ）に記録された実際のやり取りで、送ったテストと、そのコードのうちリクエストを送った行（とその文）が添えられます。
例になるのは、テストのコードのどの行が送ったかが記録の呼び出し履歴から分かるリクエストだけなので、例とテストのコードは必ず一致します。
テストの詳細の「送ったリクエスト」も、コードから推測したものではなく、計測した実行でそのテストのコードが送ったリクエストが、送った行とともに並びます。
`apps/tests`（`@maronn-openid-connect/tests`）も OP ではなく、地図のビルドで地図の `dist/tests/` に入れられ、地図と一緒に配られるページです。
テストの画面と、そのデータを作る道具の実装の詳細は [apps/tests/docs](apps/tests/docs/README.md) にあります。
PR の地図では、その PR が変えた関数に札が付き、何を変えたか（処理の流れの差分）、どのエンドポイントに届くか、`apps/map/changes/` の変更メモに書いた意図が表示されます。
詳しくは [apps/map/README.md](apps/map/README.md) を参照してください。

`apps/ledger`（`@maronn-openid-connect/ledger`）も OP ではなく、対応の台帳のアプリです。
OP に加えた対応ごとに、何をしたか、なぜ、どう実装したかを残し、ケースごとに根拠の条文と人の合意を残します。
その記録と、記録を書く・確かめる道具（`pnpm ledger:*`、`pnpm run lint`）、記録を読むサイト（Starlight のページを Cloudflare Workers に静的アセットとして置く）を持ちます。
ライブラリのドキュメント（`docs/library-document`）とは別のアプリで、ドキュメントには使い方だけを書きます。
PR ごとに Ledger ワークフローでプレビューが発行され、main への push で本番へデプロイされます。
詳しくは [apps/ledger/README.md](apps/ledger/README.md) を参照してください。

### samples/*

CLI が生成する OP のコード（`core/` を含む）を実際に試すための OpenID Provider 専用サンプルです。
OpenID Connect 機能は、原則として `apps/*` の実コードに実装し、`packages/cli` でそこから生成コードが抽出されます。
ストア処理や環境変数などは、各 sample で設定します。
`samples/*/src/oidc-provider`（Next.js は `src/app`）は CLI の生成物なので、変更が必要な場合は生成元の `apps/*` を修正して再生成します。
ただし、`--db` で生成した `db/instance.ts` は各 sample が書く DB インスタンスで、CLI では上書きされません（sample はどれも `--db` で生成しています）。
クライアントやリソースサーバーは sample に同居させず、E2E 専用のものは `tests/e2e` 配下に置きます。

sample のディレクトリ名は、デプロイ先が分かる「フレームワーク-デプロイ想定環境」形式にします（例：`hono-cloudflare`、`express-flyio`、`fastify-flyio`、`nextjs-vercel`）。
各 sample は、リポジトリルートの `pnpm sample:<サンプル名>` でローカル起動し、`pnpm deploy:<サンプル名>` でガイド付きデプロイできる状態を維持します。
ログインや外部サービスの資格情報など、人間の操作が必要な箇所では、デプロイスクリプトの中で案内が表示されます。

### tests/e2e

Playwright による E2E テストを配置します。
`apps/*` または CLI 生成済みの `samples/*` の OpenID Provider を起動し、E2E 専用のクライアントとリソースサーバーを `tests/e2e/apps` に分離して検証します。
`pnpm run test:e2e` は `apps/hono` と `apps/nextjs` を対象に PR ごとに走り、`pnpm run test:e2e:samples` は四つの samples を対象に `e2e-samples.yml`（nightly と手動起動）で走ります。
