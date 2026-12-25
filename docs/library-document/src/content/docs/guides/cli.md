---
title: CLI の使い方
description: maronn-oidc CLI のコマンドとオプション、生成されるファイル、機能の切り替え、データの保存先を説明します。
---

`@maronn-openid-connect/cli` は、Authorization Code Flow（OAuth 2.1 / OIDC Core 1.0 準拠）を実装した OP コード一式を生成する CLI ツールです。生成コードは core のロジックを HTTP に配線したもので、core のソースも生成コードの `core/`（Next.js は `_oidc-provider/core/`）に入ります。利用者はこのコードを、core も含めて改造しながら仕様を検証します。

生成される各エンドポイントは、リクエストの解析、クライアント認証、grant の検証、トークンの発行、応答のように、処理を 1 段階ずつ export 関数に分けた形で生成されます。関数はステップごとに 1 ファイル（`endpoints/token/steps/parse-request.ts` など）に置かれ、各関数が core の機能単位ステップ（クライアント認証、PKCE、scope、再利用検知、ID Token クレーム構築など）を呼びます。エンドポイントの本体（`endpoints/token/pipeline.ts` など）は、それらの関数を順に呼ぶだけです。必要な段階を消す、独自検証を間に足す、ID Token に独自クレームを足す、といった PoC 向けの改修を生成コード上で直接行えます。

この関数の分け方は、`maronn-oidc graph` が描く図の箱と一致します。図を見てからコードを読む、図の元になる JSON を編集してからコードを生成する、という使い方を [Flow Graph (graph / --flow)](#flow-graph-graph--flow) で説明します。

## Commands

```bash
# コード生成
maronn-oidc generate <framework> [options]

# 生成 + 既存エントリファイルへの組み込み（Next.js 以外）
maronn-oidc setup <framework> [options]

# 生成される OP を箱と矢印の図（Mermaid）か、その元になる JSON のフロー文書にする
maronn-oidc graph [framework] [options]
```

対応フレームワーク: `hono`, `express`, `fastify`, `nextjs`

`setup` は生成に加えて、エントリファイル内のプレースホルダーコメント（`// <!-- OIDC_IMPORT_PLACEHOLDER -->` と `// <!-- OIDC_SETUP_PLACEHOLDER -->`）を `applyOidc` の import と呼び出しに置換します。Next.js は App Router のファイル規約に従うため `setup` 非対応で、`maronn-oidc generate nextjs --output ./src/app` を使います。

`graph` はコードを生成しません。`generate` と同じ `--enable` / `--disable` / `--scope` / `--db`（または `--flow`）から、生成される OP の図を標準出力（`--output` を付ければそのファイル）に書きます。framework を付けると、JSON のフロー文書に各エンドポイントと各ステップの生成先ファイル（`module`）が入ります。詳しくは [Flow Graph (graph / --flow)](#flow-graph-graph--flow) を参照してください。

### setup に必要なプレースホルダー

`setup` は、エントリファイルに次の 2 種のコメントが**両方**書かれていることを前提とします。

```typescript
import { Hono } from 'hono';
// <!-- OIDC_IMPORT_PLACEHOLDER -->
const app = new Hono();
// <!-- OIDC_SETUP_PLACEHOLDER -->
```

- 2 種のうち片方でも欠けている場合、`setup` は**エントリファイルを一切書き換えずに**エラーを表示し、終了コード 1 で終わります。片方だけを置換すると、OP がマウントされないまま成功したように見えたり、import の無い `applyOidc(app);` が書き込まれてエントリファイルが型検査を通らなくなるためです。エラーには欠けているプレースホルダー名と記述例が表示されるので、追記して `setup` を再実行してください。なお、コード生成自体は配線判定より前に完了しているため、生成物は出力先に残ります。
- 既に `applyOidc` の import と呼び出しが両方存在する場合（＝一度 `setup` 済み）は、`Already patched (no changes):` と表示してファイルを書き換えずに成功終了します。`setup` の再実行は安全です。

## Options

| オプション | 説明 |
|---|---|
| `--output, -o <dir>` | 出力先ディレクトリ（既定: `./oidc-provider`）。`graph` では標準出力の代わりに書き込むファイル |
| `--entry, -e <file>` | setup 時にパッチするエントリファイル（既定: `./src/index.ts`） |
| `--fapi2` | [FAPI 2.0 の設定](../fapi-2-0/)で生成する。要求署名には `--enable request-object`、応答署名には `--enable jarm` を追加する |
| `--enable <features>` | 有効化する機能（カンマ区切り・複数回指定可） |
| `--disable <features>` | 既定セットから外す機能（カンマ区切り・複数回指定可） |
| `--scope <scopes>` | 生成 OP が受け付けるカスタムスコープ（カンマ区切り・複数回指定可） |
| `--db <sql\|kv>` | クライアント、ユーザー、認可コード、トークンなどのデータを、SQL のテーブル（`sql`）かキー・バリューストア（`kv`）に保存する（指定しなければプロセスのメモリに置く。いずれの場合も保存先の実装は `db/` に生成される。[Database (--db)](#database-db) を参照） |
| `--flow <file>` | `graph --format json` が書いたフロー文書（編集済みでもよい）から生成、または描画する。`--enable` / `--disable` / `--scope` / `--db` の代わりになり、同時には指定できない（[Flow Graph (graph / --flow)](#flow-graph-graph--flow) を参照） |
| `--format <mermaid\|json>` | `graph` のみ。Mermaid の flowchart（既定）か、JSON のフロー文書 |
| `--detail <endpoints\|steps>` | `graph` のみ。エンドポイントごとに 1 箱（既定）か、各エンドポイントの中のステップを関数 1 つにつき 1 箱で描く |
| `--endpoint <ids>` | `graph` のみ。描くエンドポイントの ID（カンマ区切り・複数回指定可。既定は全部） |
| `--no-error-edges` | `graph` のみ。エラー応答のステップへ向かう破線の矢印を省く |
| `--force` | 出力先に既にあるファイルを上書きする |
| `--update` | 生成した後に変えていないファイルだけを上書きし、変えたファイルは残して一覧で示す（[Updating Generated Code](#updating-generated-code)） |
| `--dry-run` | ファイルを書き込まず、出力予定のファイル一覧（新規か上書きか）を表示する |
| `--help, -h` | ヘルプ表示 |

## Overwrite Protection

出力先に生成対象と同名のファイルが 1 つでもある場合、`generate` / `setup` は**何も書き込まずに**そのファイル一覧を表示し、終了コード 1 で終わります。生成コードは改造して使うことが前提のため、`-o` の指定ミスや機能フラグを変えた再実行が、改造済みの `config.ts` や `views.tsx` を無警告で潰さないようにしています。

```
Error: 2 file(s) already exist in ./oidc-provider:
  config.ts
  views.tsx

Re-run with --update to overwrite only the files you have not changed since they were
generated, with --force to overwrite them all, or use -o <dir> to generate into a new directory.
Tip: commit the generated files before overwriting so you can diff your changes.
```

- 上書きするには `--force` を明示します。ログは新規作成が `Created:`、上書きが `Overwritten:` で区別されます
- 変えていないファイルだけを上書きするなら、`--force` ではなく `--update` を使います（[Updating Generated Code](#updating-generated-code)）
- `--dry-run` は何も書き込まず、出力予定の全ファイルを `Would create:` / `Would overwrite:` で表示します。`--force` の前に影響範囲を確認する用途を想定しています
- 再生成する予定があるなら、**生成直後にコミットしてから改造してください**。`--force` で上書きしても、自分の変更を `git diff` で取り戻せます
- `--db` で生成する `db/instance.ts` は利用者が書くファイルなので、無いときだけ作り、`--force` を付けても上書きしません。既にあれば上書き保護の対象にも数えず、生成ログには `Kept:`、`--dry-run` には `Would keep:` と表示します

## Updating Generated Code

core とステップは生成したコードの中にあるので、その修正は、新しい CLI で生成し直して取り込みます。
`--update` を付けると、生成した後に変えていないファイルだけを上書きし、変えたファイルは上書きせずに残して、最後に一覧で示します。
ログは、作ったファイルが `Created:`、上書きしたファイルが `Updated:` になります。

```bash
pnpm dlx @maronn-openid-connect/cli generate hono --update
```

- 機能フラグ（`--enable`、`--disable`、`--scope`、`--db`、`--fapi2`、`--flow`）は、前に生成したときと同じものを渡します。前の値は `.maronn-openid-connect.json` に記録してあります（[Generation Manifest](#generation-manifest-maronn-openid-connectjson)）
- 変えたかどうかは、`.maronn-openid-connect.json` の `files` に記録したハッシュと、出力先のファイルのハッシュを比べて決めます。改行を LF にそろえてから比べるので、改行が CRLF になっただけのファイルは、変えていないものとして上書きします
- ハッシュの記録が無いファイルも、生成する内容と違えば、変えたものとして残します
- 出力先に無いファイルは作ります。新しい版が生成しなくなったファイルには触れません
- 前に生成したファイルのうち、いまの版やオプションでは生成しないファイルが残っていれば、最後に一覧で示します（`--force` でも示します）。CLI はそのファイルを消さず、残っている間は実行するたびに示します。古いファイルが残っていると型検査に落ちることがあるので、加えた変更を新しいファイルへ移してから消してください
- 残したファイルに新しい版の変更を取り込むときは、`-o` で別のディレクトリに生成して見比べます。新しい版のものにしたいファイルは、消してから `--update` をもう一度実行します
- 残したファイルにも、新しい版が生成する内容のハッシュを記録します。そのファイルは、新しい版と同じ内容になるまで、次の `--update` でも残ります
- `--dry-run` と一緒に使うと、何も書かずに、作る（`Would create:`）、上書きする（`Would update:`）、残す（`Would keep:`）ファイルと、もう生成しないファイル（`Would leave:`）を表示します。`--force` とは一緒に使えません
- `db/instance.ts` は、`--update` でも上書きしません

## Generated Files

Hono / Express / Fastify は同じ構成で生成されます。フレームワークに依存するファイルは `hono.ts`（Express は `express.ts`、Fastify は `fastify.ts`）だけで、ほかのファイルはどのフレームワークでも同じ内容です（[Framework File](#framework-file) を参照）。

```
oidc-provider/
├── hono.ts               # OP を既存のアプリに組み込む applyOidc()。Express は express.ts、Fastify は fastify.ts
├── http.ts               # OP が受け取る値（ProviderRequest）と返す値（ProviderResponse）の型と、フォームのボディを読む関数
├── app.ts                # OP 本体を作る createProvider() と、そのオプションの型
├── config.ts             # ProviderConfig と RegisteredClient の型と、設定の既定値（既定値はローカル検証専用）
├── scopes.ts             # スコープポリシー（--scope で宣言したスコープと、ユーザーごとの絞り込み）
├── store.ts              # ストアの契約（ProviderStores）。実装は db/ にある
├── resolvers.ts          # ストアの上に作る、認可コード、トークン、セッション、同意の resolver
├── cookies.ts / cors.ts  # セッションとトランザクションの Cookie、フォームの送信元チェック、CORS
├── development.ts        # 試用のための開発用ユーザー（testuser / otheruser）と registerDevelopmentUsers()
├── views.tsx             # ログイン / 同意 / エラー画面のデフォルトの JSX コンポーネント（hono/jsx）
├── pages/                # 画面が共有する部品。エラー画面の描画（errors.tsx）と、Cookie を付けた応答（respond.ts）
├── endpoints/            # 標準のエンドポイント。1 エンドポイントにつき 1 ディレクトリ（authorize、token、userinfo、login、consent、discovery、jwks）
│   └── token/
│       ├── pipeline.ts   # ステップを順に呼ぶ、エンドポイントの本体
│       ├── steps/        # ステップ。1 ファイルに export 関数 1 つ
│       └── endpoint.ts   # ステップの並びや図の矢印など、エンドポイントが自分を記述する情報（maronn-oidc graph の図の元）
├── features/             # 機能。1 機能につき 1 ディレクトリ（features/<feature-id>/）と、有効な機能を並べる enabled.ts
├── db/                   # クライアント、ユーザー、認可コード、トークンなどの保存先。--db 無しはプロセスのメモリ、--db 付きはテーブル定義（sql）かキーの一覧（kv）とストア（instance.ts だけは利用者が書く）
├── core/                 # 仕様に従う処理（core）のソース。ほかのファイルは '../core/index.js' のように相対パスで import する（Using core）
└── .maronn-openid-connect.json  # 生成元の CLI バージョン、機能構成、--flow で並べ替えたステップの記録
```

Next.js は App Router のファイル規約に沿った別の構成になります（[Next.js](#nextjs) を参照）。

### Framework File

`hono.ts`、`express.ts`、`fastify.ts`（Next.js は `_oidc-provider/nextjs.ts`）は、次の 3 つだけを受け持ちます。

1. `createProvider()` が返す `routes` のパスを、フレームワークのルーターに登録する（Next.js では `route.ts` と `page.tsx` の置き場所が登録にあたります）
2. フレームワークのリクエストを、OP が受け取る値（`ProviderRequest`）に変換する
3. OP が返した値（`ProviderResponse`）を、フレームワークのレスポンスにして送る

どちらの値も `http.ts` に型があります。
文字列や数値、それらをまとめたオブジェクトと配列、ボディを読む関数でできていて、フレームワークの型も Fetch API の `Request` / `Response` も含みません。

| `ProviderRequest` | 値 |
|---|---|
| `method` | HTTP メソッド（大文字） |
| `query` | URL のクエリの文字列 |
| `headers` | 小文字のヘッダー名と値 |
| `readBody()` | ボディの文字列を返す関数。OP は、ボディを使う POST のときだけ、多くても 1 回呼びます |
| `env` | Cloudflare Workers のバインディングのような、実行環境の値。無ければ渡しません |

| `ProviderResponse` | 値 |
|---|---|
| `status` | ステータスコード |
| `headers` | `Set-Cookie` のほかのヘッダー |
| `cookies` | `Set-Cookie` の値の配列。値ごとに別のヘッダーにします |
| `body` | ボディの文字列。無ければ `null` |

CORS、受け付けない HTTP メソッドへの 405、署名鍵を使えないときの 503、エンドポイントの処理、画面の描画は、フレームワークに依存しないファイルが受け持ちます。
ほかのフレームワークへ移すときは、このファイルだけを書き直します。
たとえば、Fetch API のハンドラーで動く環境（Bun、Deno など）では、次のファイルを `hono.ts` の代わりに置き、`oidcHandler(options)` が返す関数をサーバーに渡します（Bun なら `Bun.serve({ fetch: oidcHandler(options) })`）。

```typescript
// oidc-provider/fetch.ts
import { createProvider, type OidcProviderAppOptions } from './app.js';
import type { ProviderRequest, ProviderResponse } from './http.js';

export function oidcHandler(options: OidcProviderAppOptions): (request: Request) => Promise<Response> {
  const provider = createProvider(options);
  const routes = new Map(provider.routes.map((route) => [route.path, route]));
  return async (request) => {
    const route = routes.get(new URL(request.url).pathname);
    if (!route) return new Response('Not Found', { status: 404 });
    return toResponse(await provider.handle(route, toProviderRequest(request)));
  };
}

function toProviderRequest(request: Request): ProviderRequest {
  return {
    method: request.method,
    query: new URL(request.url).search,
    headers: Object.fromEntries(request.headers),
    readBody: () => request.text(),
  };
}

function toResponse({ status, headers, cookies, body }: ProviderResponse): Response {
  const response = new Response(body, { status });
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  for (const cookie of cookies) response.headers.append('Set-Cookie', cookie);
  return response;
}
```

Node.js の `http` の上で動くフレームワークでは、Express の出力の `express.ts` にある `toProviderRequest()` と `sendResponse()` が手本になります。
画面は `hono/jsx` で文字列の HTML を作るので、移した後も `hono` の package は必要です。

機能ごとのコードは `features/<feature-id>/` にまとまっています。機能のエンドポイント（`features/par/endpoints/par/` など）、設定（`features/par/config.ts` の `parConfig` など）、ストア、画面がこのディレクトリにあり、`features/<feature-id>/feature.ts` がその機能の OP に足すもの（ルート、discovery のメタデータ、ステップが受け取る依存、設定の既定値、トークンエンドポイントの grant、同意で戻す応答モード、ログイン画面のログイン方式）を宣言します。標準のエンドポイントの中で動く機能のステップは、パイプラインの `// [step-id] (feature: <feature-id>) ラベル — 仕様` の印が付いたブロックから呼ばれます。無効にした機能のディレクトリは出力されず、パイプラインからもその機能のブロックと import が消えます。各エンドポイントの `endpoint.ts` からも、その機能のステップの行とそのステップに出入りする矢印の行が消えます。

### Screen Routes (page.tsx) and Logic (pipeline.ts / steps/)

生成されるルーティングは、画面の層とロジックの層に分かれています。ブラウザに返すもの（画面の描画・リダイレクト・Cookie の付与）はすべて各エンドポイントの `page.tsx`（自分ではビューを JSX で描かない `/authorize`、google-login の `/login/google`、session-management の `/session/check` は `page.ts`）が担当し、`pipeline.ts` と `steps/` は画面のレスポンスを作りません。UI をカスタマイズするときに触るのは `page.tsx` と `views.tsx` だけで、ロジックは読まなくて済みます（画面の書き方は [Screens (hono/jsx)](#screens-honojsx) を参照）。

| 層 | ファイル | 役割 |
|---|---|---|
| 画面用ルーティング | `endpoints/authorize/page.ts` / `endpoints/login/page.tsx` / `endpoints/consent/page.tsx` と、共有の `pages/errors.tsx` / `pages/respond.ts`（機能有効時: `features/device-authorization-grant/endpoints/device/page.tsx` / `features/ciba/endpoints/ciba/page.tsx` / `features/rp-initiated-logout/endpoints/logout/page.tsx` / `features/google-login/endpoints/login-google/page.ts` / `features/session-management/endpoints/check-session/page.ts`） | ブラウザ向けのルートは **GET も POST も** ここにあります（`GET\|POST /authorize`・`GET\|POST /login`・`GET\|POST /consent` など）。リクエストを読み、ロジックの関数を 1 回呼び、返ってきた結果（outcome）を画面かリダイレクトに変換します。ロジックは持ちません |
| ロジック | `endpoints/*/pipeline.ts` と `endpoints/*/steps/*.ts`（機能のものは `features/<feature-id>/` の下） | OIDC のロジック本体。`token` / `userinfo` などの JSON エンドポイントは、`pipeline.ts` がルート（`tokenRoute` など）とハンドラーを持ちます。ブラウザ向けの各エンドポイント（`authorize` / `login` / `consent` / `device` / `ciba` / `logout`）のロジックは HTTP のレスポンスを返さない関数（`processAuthorizationRequest()` / `prepareLogin()` / `submitLogin()` / `submitConsent()`、device などは `steps/` の `submitDeviceUserCode()` など）で、結果を `kind` 付きの outcome（リダイレクト先 `location`、付与する `cookies`、画面データ、またはエラー）として返します。outcome の型は各エンドポイントの `screen.ts` か `outcome.ts` にあります。画面の描画、リダイレクト、`Set-Cookie` の付与は `page.tsx` に任せ、`page.tsx` も import しません（ログイン画面に並べる方式も、`describe-login-screen` のステップは表示用の値だけを返し、`page.tsx` が同じ `id` のビューで描きます）。ステップは 1 ファイルに export 関数を 1 つ持ち（`endpoints/token/steps/parse-request.ts` の `parseTokenRequest()` など）、`pipeline.ts` はそれらを `// [parse-request]` のようなステップ ID のコメントを添えて順に呼びます。関数の並びは `maronn-oidc graph --detail steps` が描く箱の並びと同じです |

たとえば `POST /login` は `endpoints/login/page.tsx` がフォームを読んで `submitLogin()`（`endpoints/login/pipeline.ts`）を呼び、`{ kind: 'authenticated', cookies }` なら Cookie を付けて `/consent` へ 302、`{ kind: 'continue' }` なら次のフォームを出すために `/login` へ 302、`{ kind: 'invalid_credentials' }` ならフォームを再表示、`{ kind: 'locked_out' }` なら 429 のエラー画面、という変換だけをします。

UI を変える場所は、変えたい範囲で選びます。

- **ログイン方式を加える**（TOTP、パスキーなど）→ 生成されたコードは変えずに、`applyOidc` の `loginMethods` と `loginMethodViews` オプションに渡す（[ログイン方式と多要素認証](../login-methods/)）
- **HTML だけ変える** → `views.tsx` の `default*Page`（`defaultLoginPage` など）を書き換えるか、`applyOidc` の `views` オプションで差し替える。機能の画面の view は `features/<feature-id>/views.tsx` にある
- **描画の仕方を変える**（テンプレートエンジン、別に用意した UI へのリダイレクト）→ `page.tsx` の `render*Page()`（`renderLoginPage()` など）と outcome を変換している箇所を書き換える。画面を返す経路はすべて `page.tsx` を通るので、`GET /login` もログイン失敗時の再表示も一緒に変わる
- **画面遷移を変える**（ログイン後の遷移先、エラー時の見せ方など）→ `page.tsx` で `redirectWithCookies()` / `withCookies()`（`pages/respond.ts`）を呼んでいる箇所。付けるべき Cookie は outcome の `cookies` にそのまま入っている
- **非リダイレクトの認可エラー（OIDC Core 1.0 §3.1.2.2）の見せ方を変える** → `pages/errors.tsx` の `renderAuthorizationErrorPage()`

フォームの `name`（`transaction_id` / `csrf_token` / `login_method` / `username` / `password`、同意の `action=approve|deny`）は `page.tsx` がロジックの関数へ渡す入力なので、画面を差し替えても維持してください。`login_method` はログイン方式の `id` で、無ければ `password` として扱います。Cookie と `transaction_id`、`csrf_token` の照合（[Auth Transaction](#auth-transaction-cookie--csrf_token) を参照）は `endpoints/login/steps/` / `endpoints/consent/steps/`、`google-login` のボタン設定（`buildGoogleSignIn()`）は `features/google-login/login-method.ts` にあり、`page.tsx` は返ってきた結果を描くだけで済みます。

### Next.js

Next.js では、App Router の機能をそのまま使ったコードを `--output`（例: `./src/app`）へ生成します。Next.js はファイルの置き場所でルートを決めるので、エンドポイントごとに `route.ts` か `page.tsx` があります。その中身は、`_oidc-provider/` のエンドポイントを `_oidc-provider/nextjs.ts` の `routeHandlers()` か `pageComponent()` に渡す数行だけです。

```typescript
// token/route.ts
export const { POST, OPTIONS } = routeHandlers(tokenRoute);
```

`/token` の挙動を知りたければ、`_oidc-provider/endpoints/token/pipeline.ts` を上から読みます。ステップを呼ぶブロックには Hono / Express / Fastify と同じ `// [step-id] ラベル — 仕様` の印が付き、隣の `endpoint.ts` がステップの並びを記述します。

Next.js を import するのは、`_oidc-provider/` の中では `nextjs.ts` だけです。エンドポイントの処理（`pipeline.ts`、`endpoint.ts`）、CORS と 405 の処理（`endpoints/serve.ts`、`cors.ts`）、ステップとその下の関数（`endpoints/`、`features/<id>/`、`core/` と、`config.ts`、`store.ts`、`resolvers.ts` など）は、Hono の生成物の同じ相対パスのファイルと同じ内容です。内容が Hono の生成物と違うのは、設定を環境変数から読む `provider.ts` と `app.ts`、`edge.ts`、画面を React か HTML の文字列で作る `pages.tsx`、`pages.ts`、`screens.ts`、`pages/`、ログイン方式の画面の型とフォーム（`endpoints/login/` の `login-method-view.ts` と `login-method-form.tsx`）、機能の登録（`features/feature.ts`、`features/enabled.ts`、`features/<id>/feature.ts`）、`db/` の接続です。

React を使うほかのフレームワークへ移すときは、`nextjs.ts` をそのフレームワークのファイルに書き直し、`route.ts` と `page.tsx` があったパスを登録します。

- `route.ts` のパスでは、`handle.ts` の `handleRequest(tokenRoute, request)` を呼び、返った値（`ProviderResponse`）を送ります。
- `/login` と `/consent` では `handlePage(loginPage, request, Script)` を呼び、返った `screen` を描画します。`status` をそのまま返し、`Cache-Control: no-store` を付けます。`status` が 404 のときは `screen` が無いので、`login/not-found.tsx` の画面を返します。307 のときも `screen` が無いので、`redirectTo` へリダイレクトします。
- `/oidc-error` では、クエリの `error` と `error_description` を `error-view.tsx` の `ErrorView` に渡して描画します。エンドポイントは、クライアントへ返せないエラーのときに、ブラウザをこのパスへリダイレクトします。

```
src/app/
├── _oidc-provider/                 # OP 本体（private folder なのでルーティングされない）
│   ├── nextjs.ts                   # Next.js に依存するファイル。route.ts の routeHandlers() と、page.tsx の pageComponent()
│   ├── handle.ts                   # リクエストに応答する handleRequest() と、ログインと同意の React のページに応答する handlePage()
│   ├── provider.ts                 # 設定、ストア、署名鍵、ログイン方式、acrResolver を決め、リクエストごとの依存（dependencies()）を返す。プロジェクトへ組み込むときに編集する場所
│   ├── app.ts                      # オプションの型（OidcProviderOptions）と、依存の組み立て（createProviderDependencies()、loadSigningKeys()）
│   ├── dependencies.ts             # ステップが受け取る依存の型（ProviderDependencies）
│   ├── edge.ts                     # リクエストを読む利用者の関数の型（ProviderEdge）
│   ├── http.ts                     # OP が受け取る値（ProviderRequest）と返す値（ProviderResponse）の型と、フォームのボディを読む関数
│   ├── cors.ts                     # エンドポイントごとの CORS のヘッダー
│   ├── config.ts / store.ts / resolvers.ts / session.ts / cookies.ts / scopes.ts / development.ts  # Hono の生成物の同名のファイルと同じ内容
│   ├── shared.ts                   # shared()：モジュール層をまたいで、プロセスに 1 つの値を持つ
│   ├── endpoints/<name>/           # どの OP にもあるエンドポイント。ステップを順に呼ぶ pipeline.ts、meta の endpoint.ts、マッパー（request.ts）、steps/。画面のあるものは pages.tsx（authorize は pages.ts）
│   ├── endpoints/serve.ts          # CORS、405、署名鍵を使えないときの 503
│   ├── endpoints/handler.ts        # ハンドラーが受け取る値の型と、ステップが返すレスポンスの記述を ProviderResponse にする toResponse()
│   ├── features/feature.ts         # 機能が使うフックの型と defineFeature()
│   ├── features/enabled.ts         # 有効な機能の一覧（CLI が書く）
│   ├── features/<id>/              # 機能のコード。登録（feature.ts）、設定（config.ts）、ストア（store.ts）、ステップ（steps/）、機能のエンドポイント（endpoints/<name>/）
│   ├── pages/                      # React のページを描く renderPage()（react-page.tsx）、画面の HTML（html.ts）、エラーページへのリダイレクト（error-redirect.ts）、Cookie を付けたリダイレクト（respond.ts）、認可レスポンス（authorization-response.ts）
│   ├── error-view.tsx              # エラー画面の共通レイアウト（oidc-error、not-found、error の各画面が使う）
│   ├── core/                       # 仕様に従う処理（core）のソース。Hono の生成物の core/ から import の .js を除いたもの
│   └── db/                         # クライアント、ユーザー、認可コード、トークンなどの保存先。--db 無しはプロセスのメモリ、--db 付きはテーブル定義（sql）かキーの一覧（kv）とストア
├── authorize/route.ts              # GET|POST /authorize
├── token/route.ts                  # POST /token
├── userinfo/route.ts               # GET|POST /userinfo
├── .well-known/openid-configuration/route.ts
├── .well-known/jwks.json/route.ts
├── login/page.tsx                  # ログイン画面（React Server Component）
├── login/submit/route.ts           # ログインのフォームの送信先
├── login/answer/route.ts           # steps.config.ts の関数が、ログイン画面の代わりに返した応答を送る
├── login/not-found.tsx             # トランザクションが無いとき（notFound()）の画面。HTTP 404
├── login/error.tsx                 # 想定外の例外のときの画面（error boundary）
├── consent/page.tsx                # 同意画面
├── consent/decision/route.ts       # 同意の判断の送信先（認可コードを発行し、認可レスポンスを返す）
├── consent/answer/route.ts         # steps.config.ts の関数が、同意画面の代わりに返した応答を送る
├── consent/not-found.tsx / consent/error.tsx  # 同意画面の not-found / error（ログイン画面と同じ役割）
├── oidc-error/page.tsx             # クライアントへ返してはいけないエラーの表示先
├── (introspection)/introspect/route.ts  # POST /introspect（introspection 有効時）
├── (revocation)/revoke/route.ts    # POST /revoke（revocation 有効時）
└── (oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts  # GET /.well-known/oauth-authorization-server（oauth-authorization-server-metadata 有効時）
```

各 `route.ts` は、`routeHandlers()` が返す関数を `GET` / `POST` / `OPTIONS` などの名前で export します。ログイン画面と同意画面は React で描くので、見た目は `_oidc-provider/endpoints/login/pages.tsx` と `_oidc-provider/endpoints/consent/pages.tsx` を書き換えます。フォームを受けるのは Route Handler（`login/submit/route.ts` と `consent/decision/route.ts`）で、判断は同じディレクトリの `pipeline.ts` が呼ぶステップにあります。Server Action ではなく Route Handler にしているのは、Cookie を付けたリダイレクトと、`form_post` の認可レスポンス（HTML のページ）を返すためです。device / CIBA / RP-Initiated Logout の画面は、表示と同時に Cookie を発行し、403 や 429 などのステータスを返す必要があります。Server Component はどちらもできないため、これらは HTML を返す Route Handler（描画は `_oidc-provider/features/<id>/endpoints/<name>/screens.ts`）として生成します。

`tsc` で生成物を型検査するときは、`tsconfig.json` の `include` に `.well-known` のディレクトリを名指ししてください（出力先が `./src/app` なら `"src/app/.well-known/**/*.ts"`）。TypeScript の `**` はドットで始まるディレクトリに入らないので、`src/**/*.ts` だけでは Discovery と JWKS の Route Handler が型検査から漏れます。

機能のルートは、その機能の route group（`(par)/par/route.ts`、`(google-login)/login/google/route.ts` など。route group の名前は URL に現れません）の下にあります。機能の設定、ストア、ステップは `_oidc-provider/features/<feature-id>/` にあり（例: `_oidc-provider/features/par/config.ts` の `parConfig`、`_oidc-provider/features/token-exchange/config.ts` の `tokenExchangeConfig`）、`_oidc-provider/features/enabled.ts` が有効な機能を並べます。どの OP にもある処理の中で動く機能の処理は、`pipeline.ts` の `(feature: <feature-id>)` の印が付いたブロックから呼ばれ、無効にした機能はそのブロックごと消えます。

OP がブラウザを止める場面は、Next.js の機能で表します。

- 進行中の認可リクエストが無い（トランザクション Cookie が無い、URL の `transaction_id` が Cookie と違う、または Cookie が指すトランザクションが不明・完了済み・期限切れ）: ページが `notFound()` を呼び、隣の `not-found.tsx` を HTTP 404 で表示します。フォームを受ける Route Handler（`login/submit/route.ts` と `consent/decision/route.ts`）は、`oidc-error/page.tsx` へ 303 で送ります。どちらの場合も、利用者はクライアントからやり直すしかありません
- クライアントへ返してはいけないエラー（OIDC Core 1.0 §3.1.2.2。未登録の `redirect_uri`、CSRF トークンの不一致、ログイン試行回数の上限、判断を含まない同意の POST、Google ログインのコールバックの失敗など）: `redirect()` で `oidc-error/page.tsx` へ送ります。Route Handler からは 303 でリダイレクトします
- 想定外の例外（ストアの障害など）: `error.tsx`（error boundary）が表示します。本番の Next.js はエラーメッセージをブラウザへ渡さないので、画面にはサーバーログと突き合わせられる `digest` だけを出します
- 署名鍵を読み込めない: どのエンドポイントも、ステップを呼ぶ前に止まります。Route Handler は 503 の `server_error`（`endpoints/serve.ts`。Hono の生成物と同じ本文）で応答し、ログインと同意のページは `ErrorView` のエラー画面を描きます（ページは HTTP のステータスを選べません）

これらの画面はどれも `_oidc-provider/error-view.tsx` の `ErrorView` で描くので、見た目はそこを書き換えれば揃って変わります。device / CIBA / RP-Initiated Logout の画面のエラーは、ステータスコード（403 / 429 など）を保つため、画面と同じく `_oidc-provider/pages/html.ts` の HTML で返します。

画面は、ブラウザにも中間のキャッシュにも保存させません。Route Handler が返す画面は、`_oidc-provider/pages/html.ts` の `htmlResponse()` が `Cache-Control: no-store` を付けます（`headers` を渡せば上書きできます）。ログイン、同意、`oidc-error` の各ページは React のページなので、ページからはレスポンスヘッダーを設定できません。Next.js が動的に描くページに `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` を付けるので、そのままでも保存はされません。ほかの画面と同じ `no-store` を明示するには、プロジェクトの `next.config.mjs` の `headers()` で指定します。Next.js は、ここで指定した `Cache-Control` を動的なページに付ける値より優先します。

```js
// next.config.mjs
const NO_STORE_PAGES = ['/login', '/consent', '/oidc-error'];

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return NO_STORE_PAGES.map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: 'no-store' }],
    }));
  },
};

export default nextConfig;
```

Next.js は Route Handler とページ（と `instrumentation.ts`）を別々のモジュール層にバンドルします。どの層からも同じインスタンスを参照する必要がある署名鍵、データ、機能の設定は、`globalThis` に保持しています（署名鍵は `provider.ts`、`--db` 無しのデータは `_oidc-provider/db/database.ts`、機能の設定は `shared.ts` の `shared()`）。そのため、`instrumentation.ts` で書き換えた機能の設定もリクエストに届きます。

設定は環境変数から読みます。

| 環境変数 | 用途 |
|---|---|
| `OIDC_ISSUER` | issuer。OP 自身の URL はすべてこれを基準に組み立てる |
| `OIDC_SIGNING_KEY_ID` | 起動時に生成する署名鍵の `kid` |
| `OIDC_CORS_ORIGINS` | トークンエンドポイントなどをブラウザから呼べるオリジン（既定は issuer） |
| `OIDC_DPOP_NONCE_SECRET` | DPoP の nonce を作る秘密（32 バイト以上。`dpop` 有効時）。どのインスタンスにも同じ値を渡す。未指定ならインスタンスごとの乱数の鍵で、そのインスタンスの nonce だけを受け付ける |
| `OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER` | `1` でトークンエンドポイントと PAR エンドポイントが DPoP proof に nonce を求める（`dpop` 有効時。`dpopNonceRequiredAtAuthorizationServer`） |
| `OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER` | `1` で UserInfo エンドポイントが DPoP スキームのリクエストの DPoP proof に nonce を求める（`dpop` 有効時。`dpopNonceRequiredAtResourceServer`） |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | `--db kv` で生成した `_oidc-provider/db/instance.ts` が使う Upstash Redis。未指定ならローカル SQLite（`OIDC_SQLITE_PATH`、既定 `.data/oidc.sqlite`）。Vercel では指定が必要 |
| `GOOGLE_CLIENT_ID` / `GOOGLE_HOSTED_DOMAIN` | Sign in with Google（`google-login` 有効時。`_oidc-provider/features/google-login/feature.ts` が読む） |

クライアントとユーザーは環境変数からは読みません。`_oidc-provider/db` の `registerClient()` と `registerUser()`（開発用ユーザーは `development.ts` の `registerDevelopmentUsers()`）で登録します。起動時に 1 回だけ動く `instrumentation.ts` の `register()` から呼ぶのが手軽です（[クライアントとユーザーの登録](#クライアントとユーザーの登録) を参照）。`--db` 無しの生成物はデータをプロセスのメモリに置くので、Vercel のように複数のインスタンスで動かすときは `--db kv` で生成します。

### Screens (hono/jsx)

Hono / Express / Fastify の出力は TSX 前提で生成されます。画面のマークアップ（`views.tsx`、機能の画面は `features/<feature-id>/views.tsx`）は [hono/jsx](https://hono.dev/docs/guides/jsx) のコンポーネントで、画面を描く `endpoints/login/page.tsx` / `endpoints/consent/page.tsx` / `pages/errors.tsx`（機能有効時は device / CIBA / RP-Initiated Logout の `page.tsx`）も `.tsx` になり、`renderView(<views.loginPage {...params} />)` のように JSX でビューを描画します。自分ではビューを JSX で描かない `endpoints/authorize/page.ts`、google-login の `features/google-login/endpoints/login-google/page.ts`（どちらもエラー画面は `pages/errors.tsx` に任せる）、session-management の `features/session-management/endpoints/check-session/page.ts`（check_session_iframe の HTML は、ステップが JSX を使わずに文字列で組み立てる）と `pages/respond.ts` は `.ts` のままです。Express と Fastify の画面も hono/jsx で描くので、`hono` のインストールが要ります。JSX は `{...}` で埋め込んだ値をすべてエスケープするので、`login_hint` や `error_description` のような信頼できない値も手でエスケープせずに描画できます。

画面はどれも、ブラウザの Cookie が指すトランザクションやセッションのために描きます。保存された画面が別のトランザクションやブラウザに `csrf_token` や `login_hint` を見せないよう、`renderView()` は画面を `Cache-Control: no-store` で返します。キャッシュの扱いを変える画面では、`renderView(<views.loginPage {...params} />, { headers: { 'Cache-Control': '...' } })` のように `headers` を渡して上書きします。

ビューは JSX 要素を返すコンポーネントです。`applyOidc` の `views` オプションで差し替えるときも、JSX で書きます。

```tsx
applyOidc(app, {
  signingKeyProvider,
  views: {
    loginPage: (params) => <MyLoginPage {...params} />,
  },
});
```

別の手段で組み立てた HTML を返すときは `hono/html` の `html` タグか `raw()` で包みます（`raw()` は渡した文字列をそのまま信頼するので、エスケープ済みの HTML だけを渡してください）。ステータスやヘッダーを変えたいときは、`page.tsx` の `render*Page()` を書き換えます。

コンパイルには `tsconfig.json` で JSX を有効にしておく必要があります。

```jsonc
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "hono/jsx"
  }
}
```

### Generation Manifest (.maronn-openid-connect.json)

生成物には、どの CLI バージョン・どの入力から生成されたかを記録するマニフェストが含まれます。

```json
{
  "cliVersion": "0.5.0",
  "framework": "hono",
  "features": { "pkce": true, "refreshToken": true, "...": "..." },
  "scopes": [],
  "db": null,
  "steps": null,
  "endpointOrder": null,
  "files": {
    "app.ts": "（SHA-256 の 16 進、64 文字）",
    "...": "..."
  }
}
```

`steps` と `endpointOrder` には、`--flow` でステップやエンドポイントの順番を変えて生成したときだけ、その並びが入ります（[Flow Graph (graph / --flow)](#flow-graph-graph--flow) を参照）。コマンドラインの機能フラグだけで生成したときは `null` です。

`files` には、その版の CLI が生成するファイルごとの SHA-256（16 進）が、出力先からのパスをキーにして入ります。`--update` は、このハッシュで、利用者が変えていないファイルを見分けます（[Updating Generated Code](#updating-generated-code)）。ハッシュは改行を LF にそろえて計算します。生成したコードの改行は LF なので、変えていないファイルなら `sha256sum` の出力と一致します。`--db` の `db/instance.ts` は CLI が上書きしないので入りません。

このライブラリは生成コードへ仕様修正（多くはセキュリティ修正）を継続的に入れています。手元の生成コードへ修正を取り込むか判断するときは、`cliVersion` と [リリースノート](https://github.com/maronnjapan/maronn-openid-connect/releases) を突き合わせ、生成元の版と最新版の差分を確認してください。マニフェストは利用者が編集するファイルではないため、上書き保護の対象外として生成のたびに更新されます（生成日時は含めず、同じ入力からは同じ出力になります）。

## Custom Steps (steps.config.ts)

生成された `steps.config.ts`（Next.js は `_oidc-provider/steps.config.ts`）には、エンドポイントごとに、ステップの名前が動く順に並びます。
名前の右の配列に関数を書くと、その関数はそのステップの直後に動きます。

```ts
import { defineSteps } from './step-values.js';
import { findTenant, denyClosed, denySuspended } from '../policy.js';

export default defineSteps({
  '/token': {
    'parse-request': [],
    'authenticate-client': [({ clientId }) => findTenant(clientId)],
    'require-sender-constraint': [{ run: ({ results }) => denyClosed(results.tenant), canRespond: true }],
    // ...
  },
  '/login': {
    'authenticate-user': [{ run: ({ subject }) => denySuspended(subject), canRespond: true }],
    // ...
  },
  routes: [{ path: '/acme/status', methods: ['GET'], run: () => ({ status: 200, body: { ok: true } }) }],
});
```

Next.js では、import のパスに拡張子を付けません（`./step-values`、`../policy`）。

1. `generate` を実行します。
2. `steps.config.ts` に関数を書きます。
3. 前と同じオプションに `--update` を付けて、`generate` をもう一度実行します。呼び出しが、`pipeline.ts` と画面のファイルに入ります。空だった配列に関数を書いただけでは、その関数は動きません。

- **受け取る値**：関数の引数の型は、書いた位置で決まります。その位置で使える値だけが、エディターの補完に出ます。値の意味は `step-values.ts` に書いてあります。
- **後の関数に渡す値**：関数が `{ tenant: 'acme' }` のようなオブジェクトを返すと、同じリクエストで後に動く関数が `results.tenant` として受け取ります。何も返さなくても構いません。渡る先は `steps.config.ts` の関数だけで、スコープやユーザーの ID など、OP のステップが使う値は変わりません。その値まで変えたいときは、`pipeline.ts` などの生成されたコードを直接書き換えてください。書き換えたファイルは、`--update` で上書きされずに残ります（[Updating Generated Code](#updating-generated-code)を参照）。`results` の項目の型は `unknown` です。型を付ける書き方は、`step-values.ts` の `StepResults` に書いてあります。
- **応答を返す関数**：`{ run, canRespond: true }` の形で書いた関数だけが、応答を返せます。`{ status, body }` のように `status` を持つオブジェクトを返すと、成功の応答でも、リクエストの処理はそこで終わります。JSON は `body` に、HTML などの文字列は `text` に書き、`text` のときは `headers` に `Content-Type` も書きます。`status` が無ければ、後の関数に渡す値になります。`canRespond` の無い関数が `status` を持つオブジェクトを返したときと、`status` が 200 から 599 の整数でないときは、例外になります。断るつもりで返した応答が無視され、リクエストが先へ進むのを防ぐためです。`Response.json()` などで作った `Response` も返せません。
- **例外**：関数が例外を投げると、そのエンドポイントのエラーの応答になります。ただし、画面のエンドポイント、ディスカバリー、認可サーバーのメタデータ、足したルートでは、例外がフレームワークに届き、フレームワークが 500 を返します。このとき Fastify と、`NODE_ENV` が `production` でない Express では、例外のメッセージも応答に入ります。
- **画面**：`/login` と `/consent` の `load-transaction` は、画面を表示するとき（GET）とフォームを受けたとき（POST）の両方で動くので、差し込んだ関数も両方で動きます。`/login` の `describe-login-screen` は、ログインに失敗してフォームを出し直すときにも動きます。`authenticate-user` の後の関数は、ログイン方式を一つ済ませるたびに動き、済ませた方式の `id` を `loginMethod` で受け取ります。ログインを終えたときに 1 回だけ動かす関数は、`establish-session` の後に差し込みます。GET と POST の両方で動くステップには、`step-values.ts` にそう書いてあります。`/logout`、`/device`、`/ciba`、`/session/check` では、1 つのステップが 1 つのリクエストの処理をすべて行います。関数が動くのはその処理が終わった後で、たとえば `/device` の `submit-decision` の後では、デバイスの承認はもう保存されています。
- **Next.js の画面**：Next.js のページはステータスもヘッダーも決められないので、画面を表示するとき（`GET /login` と `GET /consent`）に関数が応答を返すと、`/login/answer` か `/consent/answer` へリダイレクトし、そこで同じ関数をもう一度動かして応答を送ります。応答を返すリクエストでは、関数が 2 回動くので、2 回とも同じ応答を返すように書いてください。ログインに失敗したときも、`describe-login-screen` の後の関数は、フォームを受けたときと画面を出し直すときの 2 回動きます。
- **ルート**：`routes` に、パス、HTTP メソッド（`GET` と `POST`）、応答を返す関数を書きます。OP が使うパスは選べません。`/par` のようなエンドポイントのパスは、その機能を無効にしていても選べません。パスと HTTP メソッドは、生成したときの値で決まります。Next.js では、`routes` からルートを消したら、前の生成のファイルとして表示される `route.ts` も消してください。残すと、ビルドが失敗するか、消したはずのパスが 500 を返します。
- **差し込めない位置**：最後に応答を返すステップの後には差し込めません。
- **それまでの処理**：応答を返しても、それより前のステップが保存したものは残ります。たとえば `/login` の `hand-off-to-consent` の後で断っても、ログインは済んだことになっているので、ユーザーが `/consent` を開けば認可コードまで進めます。断る関数は、保存するステップより前に置いてください。`/login` なら `authenticate-user` の後です。
- **OP の Cookie**：関数が応答を返すと、OP が付けるはずだった Cookie は付きません。`/logout` でログアウトが済んだ後に応答を返すと、クライアントにログアウトを知らせる処理（`check_session_iframe` とフロントチャネルログアウト）も動きません。関数の応答の `headers` には、`Set-Cookie` を 1 つ書けます。
- **動かない場合**：途中のステップが応答すると、そのステップの直後から先の関数は動きません。`/token` では、`client_credentials` などの grant のとき、`dispatch-client-credentials` などが応答します。`/authorize` では、`prompt=none` のとき `authenticate-silently` が、使えるセッションがあるとき `reuse-session` が応答します。ログイン済みのユーザーのリクエストも確かめる関数は、`authenticate-silently` より前に置いてください。
- **信頼する範囲**：関数は OP と同じプロセスで動きます。クライアント認証より前の位置に置いた関数は、認証していないリクエストでも動きます。
- **パッケージ**：関数が使うパッケージは、利用者がインストールします。CLI はインストールせず、`steps.config.ts` が import するファイルも読み込みません。

一度書き換えた `steps.config.ts` は、`--update` でも `--force` でも上書きされません。
CLI の更新や機能の切り替えでステップが増減したときは、足す行と消す行が最後に表示されます。
次の場合は、何も書き込まずにエラーで止まります。

- 無くなったステップに関数が残っている
- 関数を呼ぶファイル（`pipeline.ts` など）や、関数の応答を送る画面のファイルが書き換えられていて、`--update` では要るコードを足せない
- ステップの一覧、配列、ルートを、`export default defineSteps({ ... })` に直接書いていない。import したもの（`[...list]`、`{ ...tokenSteps }` など）は、CLI が import 先を読まないので、中身が分かりません。条件で選ぶもの（`条件 ? [denyClosed] : []` など）は、生成のときに条件が成り立たないと呼び出しが入らず、OP を動かすときに成り立っても呼ばれません。配列には関数を条件なしで並べ、条件は関数の中で調べてください

書き換えた `steps.config.ts` を読むには Node.js 22.13 以上が必要です。

## Flow Graph (graph / --flow)

`maronn-oidc graph` は、生成される OP を箱と矢印の図にします。`generate` と同じ機能フラグを受け取りますが、コードは生成しません。既定では箱がエンドポイント、矢印はエンドポイントの間でコードやトークンが渡る向きです。`--detail steps` を付けると、各エンドポイントの中を、生成コードの export 関数 1 つにつき箱 1 つで描きます。

```bash
# エンドポイントの図（Mermaid）を標準出力へ
maronn-oidc graph --enable par --enable jarm

# /token の中のステップを描き、ファイルに書く
maronn-oidc graph --detail steps --endpoint token -o token.mmd

# 図の元になるフロー文書（JSON）
maronn-oidc graph --format json -o op-flow.json

# 編集したフロー文書を描いて確かめる
maronn-oidc graph --flow op-flow.json --detail steps --endpoint token
```

既定の機能構成では、エンドポイントの図は次のようになります。

```mermaid
flowchart LR
  subgraph metadata["メタデータ"]
    discovery["GET /.well-known/openid-configuration<br/>ディスカバリー"]
    authorization_server_metadata["GET /.well-known/oauth-authorization-server<br/>認可サーバーのメタデータ"]
    jwks["GET /.well-known/jwks.json<br/>JWKS"]
  end
  subgraph authorization_code["認可コードフロー"]
    authorize["GET|POST /authorize<br/>認可エンドポイント"]
    login["GET|POST /login<br/>ログイン画面"]
    consent["GET|POST /consent<br/>同意画面"]
    token["POST /token<br/>トークンエンドポイント"]
    userinfo["GET|POST /userinfo<br/>UserInfo エンドポイント"]
  end
  subgraph token_management["トークンの管理"]
    introspection["POST /introspect<br/>トークンイントロスペクションエンドポイント"]
    revocation["POST /revoke<br/>トークン失効エンドポイント"]
  end
  authorize -->|"ログインが必要"| login
  authorize -->|"SSO: 同意が必要"| consent
  authorize -->|"code（prompt=none / SSO）"| token
  login -->|"認証済み"| consent
  consent -->|"code"| token
  token -->|"access_token"| userinfo
  token -->|"token"| introspection
  token -->|"token"| revocation
```

### 図の箱と生成コードの対応

`--detail steps` の箱は、生成コードの export 関数と 1 対 1 で対応します。箱にはステップの名前（ステップのファイルの `meta` が持つ `label`）、関数名、根拠になる仕様の節が書かれ、生成コードでは、ステップ ID と、箱と同じ名前と仕様の節が、呼び出しの手前のコメント（`// [step-id] Label — Spec`）になります。関数はステップ ID と同じ名前のファイル（`[parse-request]` なら `endpoints/token/steps/parse-request.ts`）にあり、`(feature: <feature-id>)` の印が付いたステップは `features/<feature-id>/steps/` にあります。たとえば `endpoints/token/pipeline.ts` でステップを呼ぶ関数は次の形です。

```typescript
async function token(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    // [parse-request] トークンリクエストを解析する — RFC 6749 §4.1.3 / §3.2
    const { params, authorization } = parseTokenRequest(await tokenRequestOf(request));

    // [authenticate-client] クライアントを認証する — OAuth 2.1 §2.3 / OIDC Core 1.0 §9
    const { tokenClient, authenticatedClientId } = await authenticateTokenClient(deps, params, authorization, mutualTls);

    // ...（grant の検証、鍵の選択、subject の解決、トークンの発行と保存）

    // [build-token-response] トークンレスポンスのボディを組み立てる — OIDC Core 1.0 §3.1.3.3 / RFC 6749 §5.1
    const tokenResponse = buildTokenResponse(deps, { accessToken, idToken, refreshToken, validatedRequest, binding: tokenBinding });

    // [respond] 応答する（no-store） — RFC 6749 §5.1
    return respondToken(tokenResponse);
  } catch (error) {
    return respondTokenError(error);
  }
}
```

API のエンドポイント（`/authorize`、`/token`、`/userinfo`、`/introspect`、`/revoke`、Discovery、JWKS、RFC 8414 のメタデータ、追加の `/par`、`/register`、`/device_authorization`、`/backchannel_authentication`）は、この「関数を順に呼ぶ」形で生成されます。画面のエンドポイント（`/login`、`/login/google`、`/consent`、`/device`、`/ciba`、`/logout`、`/session/check`）も箱ごとに関数を持ちますが、GET と POST の流れが順番を決めているため、`prepareLogin()` / `submitLogin()` のような入口の関数がそれらを決まった順で呼びます。

### フロー文書を編集して生成する（--flow）

`--format json` が書く**フロー文書**には、エンドポイントとステップの一覧、各ステップが読む値と作る値（`consumes` / `produces`）、消せるかどうか（`removable`）、そして描いたときの `features` / `scopes` / `db` が入っています。この文書を編集して `--flow` に渡すと、`generate` と `setup` はコマンドラインの機能フラグの代わりに文書の内容で生成します。

```bash
maronn-oidc graph --format json -o op-flow.json
# op-flow.json を編集する（例: /token の steps から issue-id-token を外す）
maronn-oidc generate hono --flow op-flow.json -o ./oidc-provider
```

文書で変えられるのは次の 4 つです。

- **ステップを消す**：`removable: true` のステップ（`/token` の `resolve-acr-amr`、`issue-id-token`、`revoke-rotated-refresh-token`、`/authorize` の `verify-id-token-hint`、`authenticate-silently`、`reuse-session`）を `steps` から外します。消したステップが作っていた値を後のステップが読む場合、生成コードはその値を既定値（ID Token や acr なら `undefined`）で補います
- **ステップを並べ替える**：値のやり取りが無いステップ同士は順番を変えられます。値を作るステップより前にそれを読むステップを置く、`after` / `before` の制約に反する、応答するステップ（`kind` が `respond` のステップ）より後にステップを置く、といった並びはエラーになります。応答した後のステップは実行されないためです。失敗の応答を返すステップ（`respond-error`）と、ほかのステップが呼ぶステップ（`/authorize` の `issue-authorization-code`）は、どこに置いても実行されるかどうかが変わらないので、この検査の対象にしません
- **エンドポイントを並べ替える**：`endpoints` の順番は図の並びとしてマニフェストの `endpointOrder` に記録されます。生成コードがエンドポイントをマウントする順番は変わりません
- **機能を切り替える**：`features` の値を変え、その機能が持つエンドポイント（`endpoints`）とステップ（`steps`）を同じ文書で足すか外します。どちらかだけを変えた文書はエラーで止まるので、`maronn-oidc graph --enable <id>`（または `--disable <id>`）`--format json` で文書を描き直すのが確実です。`scopes` と `db` は値を変えるだけで済みます

次の変更はエラーで止まり、何も書き込みません。

- `removable: false` のステップを消す。そのうち `feature` が付いたステップは、`features` のその機能を false にし、機能のステップとエンドポイントも文書から外します
- 画面のエンドポイント（`login` / `login-google` / `consent` / `device` / `ciba` / `logout` / `check-session`）のステップ列を変える
- 必須のエンドポイント（`authorize` / `token` など）を外す。機能で増えたエンドポイント（`introspection` など）は、`features` のその機能を false にし、エンドポイントとステップも文書から外します
- `--flow` と `--enable` / `--disable` / `--scope` / `--db` を同時に指定する。文書が機能構成を持っているためです

並べ替えたステップは、どのフレームワークの生成コードでも、`pipeline.ts` のブロックの並びとして反映されます。

フロー文書は、図を UI 上で編集して（箱をドラッグ&ドロップで並べ替えて）生成する、という使い方のための入出力です。CLI だけで使うときは、`graph --format json` の出力を手で編集してください。

## Auth Transaction (Cookie + csrf_token)

`/authorize` から `/login`・`/consent` へ認可リクエストを引き継ぐ認可トランザクションの ID は、HttpOnly Cookie と、URL とフォームの `transaction_id` で渡します。Cookie と `transaction_id` が同じリクエストだけを受け付けます。どのフレームワーク・どの機能構成でも同じで、トグルはありません。

- `/authorize` はトランザクションを作ると、その ID を HttpOnly Cookie `__Host-oidc_txn`（`Secure; SameSite=Lax; Path=/; Max-Age=600`）でブラウザに渡し、`/login?transaction_id=<ID>`（SSO で同意だけが残っている場合は `/consent?transaction_id=<ID>`）へリダイレクトします
- `/login`・`/consent` は、URL の `transaction_id` が Cookie と同じかを確かめてからトランザクションを読み、フォームに `transaction_id` と `csrf_token` を埋め込みます。`csrf_token` は Cookie とは別の乱数で、トランザクションに保存してあり、リロードしても変わりません
- `POST /login`・`POST /consent` は、まずブラウザが付ける `Sec-Fetch-Site` / `Origin` で OP 自身の画面から送られたかを確かめ（`cookies.ts` の `isSameOriginFormPost()`）、次に URL とフォームの `transaction_id` を Cookie と照合し、最後に `csrf_token` をトランザクションと照合します
- 同意の結果（承認・拒否）をクライアントへ返すときに Cookie を消します

ブラウザ履歴・アクセスログ・画面共有から URL の ID が漏れても、同じ ID の Cookie を持たないブラウザでは、ログイン画面も同意画面も開けません。OIDC Core 1.0 §3.1.2.3 / §3.1.2.4 は「認可リクエストを送った User-Agent の End-User」を認証・同意させることを前提にしていますが、その同一性を保証する手段は実装に委ねており、この Cookie がその手段です。

Cookie・`csrf_token`・送信元チェックは、それぞれ別の脅威を受け持つので、1 つが破られても残りが効くように重ねています。

| 脅威 | 効く防御 |
|---|---|
| 別サイトからの偽の POST（CSRF） | `SameSite=Lax`（Cookie が付かない）、`csrf_token`（別サイトからは読めない）、送信元チェック |
| 同じサイトのサブドメインからの偽の POST | `csrf_token`、送信元チェック（`Sec-Fetch-Site: same-site` を拒否） |
| サブドメインが被害者のブラウザに自分のトランザクションの Cookie を設定する（Cookie tossing） | `__Host-` プレフィックス（ブラウザがサブドメインからの設定を拒否）、送信元チェック（設定できても、その Cookie と `csrf_token` を使った POST を拒否） |
| Cookie の値そのものの盗難 | HttpOnly・Secure。盗んだ本人が自分のブラウザで OP の画面を使う場合、OP 側だけでは防げない |

送信元チェックは、`Sec-Fetch-Site` があれば `same-origin` と `none`（リロードなど利用者自身の操作）だけを通し、無ければ `Origin` が issuer のオリジンと一致することを求めます。どちらのヘッダーも無いリクエスト（curl などブラウザ以外）は通し、Cookie と `csrf_token` で判定します。Google が送ってくる `POST /login/google` はクロスサイトの POST なので対象外で、Google の `g_csrf_token` と nonce で守っています。Next.js の生成物では、ログインと同意のフォームを Route Handler が受けます。Route Handler には Next.js 自身の照合が無いので、このチェックだけが送信元を確かめます。

ログイン・同意画面はリロードできます。Cookie は同意の結果を返すまで（最長でトランザクションの有効期限の 10 分）残るので、リロードは同じ Cookie を付けた GET になり、同じトランザクションのフォーム（同じ `csrf_token`）がもう一度表示されます。Next.js はパスワードの誤りもフォームへのリダイレクトで返すので、その後のリロードも送信のやり直しになりません。

Cookie はブラウザに 1 つです。同じブラウザの別タブで新しい認可リクエストを始めると Cookie が置き換わり、先に開いていたタブのフォームは `transaction_id` が一致しないため拒否されます。そのタブはリロードしても同じ理由で拒否されるので、アプリからやり直します。古いタブから誤ったリクエストを完了させないための挙動です。

| 状況 | Hono / Express / Fastify | Next.js |
|---|---|---|
| Cookie が無い、または指すトランザクションが無い（不明・完了済み・期限切れ） | OP のエラー画面（400） | 画面は `not-found.tsx`（404）、フォームは `oidc-error` へリダイレクト |
| URL かフォームの `transaction_id` が、無いか Cookie と違う | OP のエラー画面（400） | 画面は `not-found.tsx`（404）、フォームは `oidc-error` へリダイレクト |
| `csrf_token` が Cookie のトランザクションのものではない | OP のエラー画面（403） | `oidc-error` へリダイレクト |
| OP 自身の画面以外から送られた（送信元チェックに失敗） | OP のエラー画面（403） | `oidc-error` へリダイレクト |

curl などで手動でフローを進めるときは Cookie を持ち回ってください（Hono / Express / Fastify の例）。curl は `Secure` / `__Host-` の Cookie も `localhost` へは HTTP で送り返し、`Origin` / `Sec-Fetch-Site` は付けないので、送信元チェックでは止まりません。

```bash
LOGIN=$(curl -sS -c jar.txt -o /dev/null -w '%{redirect_url}' 'http://localhost:3000/authorize?response_type=code&client_id=...&redirect_uri=...&scope=openid&code_challenge=...&code_challenge_method=S256')
curl -sS -b jar.txt "$LOGIN"
# ↑ 応答 HTML の transaction_id と csrf_token を控える
curl -sS -b jar.txt -c jar.txt -X POST "$LOGIN" \
  -d transaction_id=<控えた値> -d csrf_token=<控えた値> -d username=testuser -d password=password
```

## Feature Toggles

生成される OP の機能は、既定の全部入り構成から機能単位で増減できます。

```bash
# リフレッシュトークンとイントロスペクションを外した OP を生成
maronn-oidc generate hono --disable refresh-token,introspection

# PKCE を任意化（confidential client の非PKCEフローを許可）
maronn-oidc generate express --disable pkce
```

| 機能名 | 既定 | `--disable` 時の挙動 |
|---|---|---|
| `pkce` | 有効 | PKCE を任意化する（`allowNonPkceAuthorizationCodeFlow: true`）。明示的な confidential client の完全な非PKCEリクエストのみ許可され、public client や不正な PKCE 値は引き続き拒否される |
| `refresh-token` | 有効 | `refresh_token` grant を `unsupported_grant_type` で拒否。`offline_access` は付与されず、リフレッシュトークンは発行されない。discovery からも除去される |
| `client-credentials` | 有効 | `client_credentials` grant（RFC 6749 §4.4 / OAuth 2.1 §4.2）を `unsupported_grant_type` で拒否し、discovery の `grant_types_supported` から除く。有効なときは、`grant_types` に `client_credentials` を登録したコンフィデンシャルクライアントに、クライアント自身のアクセストークン（`sub` は `client_id`）を発行する。スコープはクライアントが登録した範囲に限り、`openid` / `offline_access`、リフレッシュトークン、ID Token は発行しない |
| `introspection` | 有効 | RFC 7662 introspection エンドポイント（`/introspect`）を生成しない |
| `revocation` | 有効 | RFC 7009 revocation エンドポイント（`/revoke`）を生成しない |
| `request-object` | 有効 | `request` パラメータ（Request Object by value, OIDC Core 1.0 §6.1）を `request_not_supported` で、URL の `request_uri`（by reference, §6.2）を `request_uri_not_supported` で拒否。discovery は `request_parameter_supported: false` と `request_uri_parameter_supported: false` を広告する。有効なときの `request_uri` の取得は [request_uri](#request_uri) を参照 |
| `form-post-response-mode` | 有効 | `response_mode=form_post`（OAuth 2.0 Form Post Response Mode）を解釈せず、認可レスポンスを従来どおりリダイレクト URI のクエリで返す。discovery の `response_modes_supported` から `form_post` を除く |
| `implicit-flow` | 有効 | `response_type=id_token token` と `id_token`（OIDC Core 1.0 §3.2 の Implicit Flow）を `unsupported_response_type` で拒否し、`response_type=code` だけに答える。discovery の `response_types_supported` からこの 2 つを、`response_modes_supported` から `fragment` を、`grant_types_supported` から `implicit` を除く。`hybrid-flow` が必要とする機能なので、外すときは `hybrid-flow` も一緒に `--disable` に指定する |
| `hybrid-flow` | 有効 | `response_type=code id_token`、`code token`、`code id_token token`（OIDC Core 1.0 §3.3 の Hybrid Flow）を `unsupported_response_type` で拒否する。discovery の `response_types_supported` からこの 3 つを、`claims_supported` から `c_hash` を除く。有効なときは、認可エンドポイントが認可コードと一緒に ID Token と Access Token の一方または両方をフラグメントで返し、認可コードは Authorization Code Flow と同じくトークンエンドポイントで交換する。`implicit-flow` のフラグメント応答とトークン発行を使うので、`implicit-flow` を有効にしたまま使う |
| `oauth-authorization-server-metadata` | 有効 | RFC 8414 の認可サーバーのメタデータのエンドポイント（`/.well-known/oauth-authorization-server`）を生成しない。有効なときは、`/.well-known/openid-configuration` と同じステップで組み立てた同じ文書を、同じ応答（200、`Cache-Control: public, max-age=3600`、CORS `*`）で返す。パスは `openid-configuration` と同じくオリジンの直下で、パスを含む issuer に合わせたパス（RFC 8414 §3）には置かない。RFC 8414 だけを読むクライアント（MCP のクライアントなど）が、OIDC Discovery を読まずに発行者とトークンエンドポイントを見つけられる |

Basic OP に必須の機能（authorize / token / userinfo / discovery / jwks / login / consent）はトグル対象外で、常に生成されます。
未知の機能名や、同じ機能を `--enable` と `--disable` の両方に指定した場合はエラーになります。

### OAuth 2.0 のリクエスト（`openid` なし）

生成される OP は、OpenID Provider であると同時に OAuth 2.0 の認可サーバーとしても使えます。

- `scope` に `openid` のない認可リクエストは、OAuth 2.0 の認可リクエストとして受け付けます（OIDC Core 1.0 §3.1.2.2）。認可コードを交換するとアクセストークンだけが返り、ID Token は発行しません。そのアクセストークンは UserInfo エンドポイントでは `insufficient_scope` になります
- `client_credentials` グラント（`client-credentials` 機能）は、エンドユーザーが関わらないクライアント自身のアクセストークンを発行します（[Client Credentials Grant](../../concepts/client-credentials/)）
- `scope` は省略できません。既定のスコープを持たないので、`scope` のないリクエストは `invalid_scope` で拒否します（RFC 6749 §3.3）
- `code` 以外の `response_type`（Implicit Flow / Hybrid Flow）と CIBA は OpenID Connect のフローなので、`openid` が必須です

OpenID Connect のリクエストだけを受け付ける OP に戻すには、`ProviderConfig.requireOpenIdScope` を `true` にします（Next.js は `OIDC_REQUIRE_OPENID_SCOPE=1`）。`openid` のないリクエストは `invalid_scope` になり、PAR とデバイス認可のエンドポイント（`--enable` したとき）も同じ設定に従います。`client_credentials` グラントも外すなら `--disable client-credentials` を付けます。

### Experimental Features

Experimental 機能は上記いずれとも別カテゴリで、**既定では無効**です。`--enable` で明示したときだけ生成され、実装は別 package の `@maronn-openid-connect/experimental` にあります。

```bash
maronn-oidc generate hono --enable token-exchange
pnpm add @maronn-openid-connect/experimental
```

`@maronn-openid-connect/experimental` は core に依存せず、core から使う関数の写しを自分の中に持ちます。生成物の `core/` を変えても、experimental の中の写しは変わりません。

| 機能名 | 既定 | 内容 | 準拠仕様 |
|---|---|---|---|
| `token-exchange` | 無効 | トークン交換 | RFC 8693 |

API は安定しておらず、破壊的に変更されることがあります。詳細と注意点は [Experimental 機能とは](../../experimental/) を参照してください。

### Extension Features

拡張機能は既定では無効です。`--enable` で個別に指定できます。PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA、RP-Initiated Logout、Back-Channel Logout、Front-Channel Logout、Session Management は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。

```bash
maronn-oidc generate express --enable google-login
pnpm add @maronn-openid-connect/google-login
```

| 機能名 | 既定 | 内容 | 実装 package |
|---|---|---|---|
| [`par`](../par/) | 無効 | PAR (RFC 9126) | 生成コード |
| [`jarm`](../jarm/) | 無効 | JARM | 生成コード |
| [`jwt-introspection-response`](../jwt-introspection-response/) | 無効 | JWT 形式の照会応答 (RFC 9701) | 生成コード |
| [`dynamic-client-registration`](../dynamic-client-registration/) | 無効 | 動的クライアント登録 (RFC 7591) | 生成コード |
| [`ciba`](../ciba/) | 無効 | CIBA Core 1.0 | 生成コード |
| [`rp-initiated-logout`](../rp-initiated-logout/) | 無効 | RP-Initiated Logout 1.0（`end_session_endpoint`） | 生成コード |
| [`backchannel-logout`](../backchannel-logout/) | 無効 | Back-Channel Logout 1.0。`rp-initiated-logout` も要る | 生成コード |
| [`frontchannel-logout`](../frontchannel-logout/) | 無効 | Front-Channel Logout 1.0。`rp-initiated-logout` も要る | 生成コード |
| [`session-management`](../session-management/) | 無効 | Session Management 1.0（`check_session_iframe`）。`rp-initiated-logout` も要る | 生成コード |
| `google-login` | 無効 | ログイン画面に「Google でログイン」（Sign in with Google、redirect mode）を追加し、Google が ID トークンを POST する `POST /login/google` を生成する。検証は Google 公式の `google-auth-library` に委ねる | `@maronn-openid-connect/google-login`（Node.js 22 以上限定） |
| `dpop` | 無効 | DPoP（RFC 9449）。トークンエンドポイントが `DPoP` ヘッダーの DPoP proof を検査し、アクセストークン（パブリッククライアントにはリフレッシュトークンも）をその鍵に束縛する（`token_type` は `DPoP`）。UserInfo エンドポイントは、束縛したトークンを `Authorization: DPoP` と同じ鍵の DPoP proof でだけ受け付ける。認可リクエストの `dpop_jkt` と、`par` を有効にしたときの PAR のリクエストの DPoP proof の鍵は、認可コードを鍵に束縛する。`dpop_bound_access_tokens` を登録したクライアントには、どのトークンリクエストにも DPoP proof を求める（`dynamic-client-registration` を有効にすると、`POST /register` でも登録できる）。`dpopNonceRequiredAtAuthorizationServer` と `dpopNonceRequiredAtResourceServer` で、サーバーが発行する nonce（`DPoP-Nonce`）を DPoP proof に求められる | なし（生成コードの `features/dpop/`。Web Crypto だけで動き、エッジランタイムでも動く） |
| `mtls` | 無効 | mTLS（RFC 8705）の証明書束縛のアクセストークンと、証明書によるクライアント認証（`self_signed_tls_client_auth` と `tls_client_auth`）。OP の前の TLS 終端が `Client-Cert` ヘッダー（RFC 9440）で渡すクライアント証明書を読み、`tlsClientCertificateBoundAccessTokens: true` で登録したクライアントのアクセストークンをその証明書に束縛する（`cnf` の `x5t#S256`、`token_type` は `Bearer`）。UserInfo エンドポイントは、束縛したトークンを同じ証明書のリクエストにだけ使わせる。Discovery に `tls_client_certificate_bound_access_tokens` と、設定した `mtls_endpoint_aliases` を出す。クライアントを認証するエンドポイントは、`tokenEndpointAuthMethods` に `self_signed_tls_client_auth` を登録したクライアントを、リクエストの証明書と、クライアントが登録した証明書（鍵の `x5c`）を比べて認証する。`tls_client_auth` を登録したクライアントは、チェーンを検証済みと伝えられた証明書の SAN を、登録した主体（`tlsClientAuthSanDns` などのどれか一つ）と比べて認証する。[前段で検証した証明書だけを受け取る設定](../mtls/)で `certificatePolicy.trustVerifiedClientCert` を有効にする。主体の DN での登録には対応していない。OP は TLS を終端せず、証明書を検証しない | なし。生成コードの `features/mtls/` にすべて入る |

`google-login` は、有効化しても `config.googleLogin` を渡すまでボタンは表示されません。設定手順・生成物・ユーザーの扱いは [Google ログイン（拡張）](../google-login/) を参照してください。

`dpop` を有効にしても、`DPoP` ヘッダーを送らないクライアントには、これまでどおり Bearer トークンを発行します（`dpop_bound_access_tokens` を登録したクライアントを除く）。エンドポイントごとの動き、設定（nonce の秘密を含む）、クライアントのメタデータ、生成されるファイルと方針の変え方、既存の生成物に足すときの移行、制限は [DPoP（拡張）](../dpop/) を参照してください。

`mtls` を有効にしても、`tlsClientCertificateBoundAccessTokens` を登録していないクライアントのトークンは、証明書に束縛しません。OP は `Client-Cert` ヘッダーを信じるので、クライアントが送った同じ名前のヘッダーを消すか上書きする TLS 終端の後ろに置いてください。証明書の受け取り方、証明書でクライアントを認証するための登録、エンドポイントごとの動き、DPoP と一緒に使うときの規則、エンドポイントの別名、制限は [mTLS（拡張）](../mtls/) を参照してください。

### FAPI 2.0 Security Profile の設定

FAPI 2.0 Security Profile が認可サーバーに求める振る舞いのうち 3 つを、既定では無効の設定として持っています。

| 設定（`ProviderConfig`） | `true` にしたときの動き |
|---|---|
| `requireIssuerAsClientAssertionAudience` | クライアントアサーションの `aud` に、issuer の文字列だけを受け付ける |
| `requireSenderConstrainedAccessTokens` | 鍵にも証明書にも束縛できないアクセストークンを発行しない（`dpop` か `mtls` が要る） |
| `requireConfidentialClients` | パブリッククライアントを受け付けない |

それぞれの動き、あわせて要る設定、制限は [FAPI 2.0 Security Profile の設定](../fapi-2-0/) を参照してください。

## Custom Scopes

標準スコープ（`openid` / `profile` / `email` / `address` / `phone` / `offline_access`）は生成 OP 自身が扱います。それ以外に受け付けるスコープは、生成時に `--scope` で宣言します。

```bash
maronn-oidc generate hono --scope reports.read,reports.write
```

宣言したスコープは `scopes.ts`（スコープポリシー。Next.js は `_oidc-provider/scopes.ts`）の `CUSTOM_SCOPES` に書き込まれ、生成 OP は次のようになります。

- discovery の `scopes_supported` に宣言したスコープが載る
- 宣言していないスコープ値を要求した認可リクエストは `invalid_scope` で拒否される（RFC 6749 §3.3 / §4.1.2.1）
- ユーザーごとの絞り込みは、生成された `scopes.ts` に書く

`scopes.ts` は宣言が無くても生成されます。宣言が 1 つも無ければ `CUSTOM_SCOPES` は空で、許容リストのチェック（`findUnsupportedScopes()`）はどの値も拒否しないため、既定の生成物の挙動は変わりません。

許容リストのチェックは `applyOfflineAccessPolicy` の**後**に置かれます。付与条件を満たさない `offline_access` は OIDC Core 1.0 §11 に従ってそこで既に落ちているため、「無視する」挙動が `invalid_scope` に変わることはありません。`--enable device-authorization-grant` / `--enable ciba` を有効にした場合は、デバイス認可エンドポイントとバックチャネル認証エンドポイントにも同じ許容リストが適用されます。

### ユーザーごとの絞り込みは生成コードに書く

「誰にどのスコープを許すか」は CLI のオプションにしていません。運用ごとに条件（ロール、テナント、DB 参照）が違い、生成コードを改造しながら検証するというこのライブラリの使い方に合わないためです。代わりに、生成される `scopes.ts` に絞り込みの入口を用意し、判断が必要な全ステップから呼び出した状態で生成します。

```typescript
// scopes.ts（生成物）
export const RESTRICTED_SCOPE_SUBJECTS: Record<string, readonly string[]> = {
  'reports.read': ['alice'],   // 手早く絞るならここに書く
};

export async function resolveGrantableScopes(
  requested: readonly string[],
  subject: string,
): Promise<string[]> {
  // ロール・テナント・DB 参照など、複雑な条件はここに書く
  return requested.filter((scope) => { /* ... */ });
}
```

`resolveGrantableScopes()` は End-User が確定した後に呼ばれ、次の箇所からすでに `await` されています。async なので、DB / KV 参照へ置き換えても呼び出し側の変更は要りません。

| 呼び出し元 | タイミング |
|---|---|
| `endpoints/consent/steps/describe-consent-screen.ts` / `issue-authorization-code.ts` | 同意画面の表示内容と、承認時の付与スコープ |
| `endpoints/authorize/steps/authenticate-silently.ts` / `reuse-session.ts` | SSO fast path と `prompt=none`（同意画面を出さずに付与する経路） |
| `features/device-authorization-grant/endpoints/device/steps/` / `features/ciba/endpoints/ciba/` | device / CIBA の承認ステップ（該当機能を有効にした場合） |

Next.js では、`_oidc-provider/` の下の同じ相対パスのファイルから呼ばれます。

SSO と `prompt=none` では、**保存済み同意を引く前**にポリシーを適用します。絞る前の scope で同意を探すと、そのユーザーが持てないスコープをキーに検索することになり、いつまでも一致しないためです。

落としたスコープはリクエストを失敗させず、付与スコープを狭めます。RFC 6749 §3.3 が要求より狭いスコープの発行を認めており、トークンレスポンスの `scope` に実際の付与内容が載ります。リクエストごと拒否したい場合は、呼び出し元で throw してください。

なお、カスタムスコープに対応する UserInfo クレームはありません（OIDC Core 1.0 §5.4 が定義するのは profile / email / address / phone のみ）。独自クレームを返す場合は `endpoints/userinfo/steps/resolve-claims.ts`（Next.js は `_oidc-provider/endpoints/userinfo/steps/resolve-claims.ts`）を編集してください。

## Authentication Context (acr_values)

`/authorize` は、省略できるパラメータ `acr_values`（OIDC Core 1.0 §3.1.2.1）を受け付けます。
値は空白区切りで、各値が RFC 6749 §3.3 の scope-token と同じ文字（`"` と `\` を除く、表示できる ASCII 文字）だけでできていれば通し、ほかの文字を含めば `invalid_request` をクライアントへ返します。
空文字と空白だけの値は、省略と同じに扱います。

Hono / Express / Fastify の生成物では、トークンに載せる acr を `endpoints/token/steps/resolve-acr-amr.ts` の `resolveTokenAcrAmr()` が決めます。
`applyOidc` に `acrResolver` を渡していれば、その戻り値の acr / amr を使います。
渡していなければ、要求された値のうち最も優先する値（先頭の値）を acr にし、amr は載せません。
`claims` パラメータの `id_token.acr.values` も、`acr_values` と同じ要求として扱います（OIDC Core 1.0 §5.5.1.1）。
要求が無ければ acr も載せません。
Next.js の生成物では、`_oidc-provider/provider.ts` の `acrResolver` が同じく最も優先する値を返し、amr には使ったログイン方式の値を入れます。使った方式が分からないログイン済みのセッションでは、`pwd` を入れます。クライアントが acr を要求しなければ、acr も amr も ID トークンに載せません。

決めた acr は、ID トークンの `acr`、JWT のアクセストークンの `acr`（RFC 9068 §2.2.1）、アクセストークンの保存レコードに入ります。
保存レコードの acr はイントロスペクションのレスポンスにも `acr`（RFC 9470 §6.2）として載るので、クレームを持たない Opaque のアクセストークンでも、リソースサーバーは acr を確かめられます。
リフレッシュで発行するトークンは、最初に決めた acr / amr を引き継ぎます（OIDC Core 1.0 §12.1）。

要求された値をそのまま acr にした場合、その acr は OP が実際に行った認証を表すとは限りません。
ログインの方式に合った acr を返すときは、`acrResolver` を渡してください（Next.js では書き換えてください）。
使ったログイン方式の amr が、`acrResolver` の引数の `amr` に入ります（[ログイン方式と多要素認証](../login-methods/#id-トークンの-acr-と-amr)）。

## Client Authentication Methods

生成 OP は、client_secret_basic、client_secret_post、private_key_jwt（OIDC Core 1.0 §9）と、public client の `none` を受け付けます。
`--enable mtls` を付けた生成 OP は、self_signed_tls_client_auth（RFC 8705 §2.2）と tls_client_auth（§2.1）も受け付けます（[mTLS（拡張）](../mtls/)）。
1 つのクライアントに、client_secret_basic と client_secret_post の両方を登録できます。
登録する方式は、クライアントの `tokenEndpointAuthMethods`（core の `TokenClientInfo`）に一覧で書きます。
省略すると RFC 7591 §2 の既定どおり `['client_secret_basic']` になり、`['none']` は public client を表します。
`none` はクライアント認証をしない方式なので、ほかの方式と並べた登録は例外になります。
OP はリクエストが送った資格情報から方式を決め、一覧に無い方式なら `invalid_client` で拒否します。

```typescript
{
  clientId: 'my-client',
  clientSecret: '...',
  redirectUris: ['https://client.example.com/callback'],
  tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'],
}
```

どの方式で送られても、OP が照合するシークレットは 1 つです（RFC 7591 §2 の `client_secret`）。
`--db sql` では `client_auths` に方式ごとの行を置き、client_secret_basic と client_secret_post の行の `client_secrets` に同じシークレットのハッシュを入れます。
`--db kv` では、クライアントのレコードの `client_auths` に方式ごとの要素を置き、client_secret_basic と client_secret_post の要素の `secret` を同じハッシュにします。
private_key_jwt の行（要素）はシークレットを持ちません（[private_key_jwt](#private_key_jwt) を参照）。
`registerClient()` はこの形で書き込みます。
シークレットの異なる行（要素）を持つクライアントは設定の誤りとして扱い、OP はそのクライアントを読むときに例外を投げます。

### private_key_jwt

private_key_jwt のクライアントは、シークレットの代わりに、自分の秘密鍵で署名した JWT（クライアントアサーション、RFC 7523 §3）を `client_assertion` に、`urn:ietf:params:oauth:client-assertion-type:jwt-bearer` を `client_assertion_type` に入れて送ります。
トークン、イントロスペクション、リボケーション、PAR、Device Authorization、CIBA のエンドポイントが、どれも同じ検証でクライアントを認証します。

```typescript
{
  clientId: 'my-client',
  redirectUris: ['https://client.example.com/callback'],
  tokenEndpointAuthMethods: ['private_key_jwt'],
  tokenEndpointAuthSigningAlg: 'ES256', // 省略すると、OP が受け付けるどの alg でもよい
  keys: {
    private_key_jwt: { keys: [{ kty: 'EC', kid: '2026-11', crv: 'P-256', x: '...', y: '...' }] },
  },
}
```

OP はアサーションを次の順に検証し、どれかに失敗すると `invalid_client` で拒否します。

- 署名の alg は RS256 / RS384 / RS512 / ES256 / ES384 / ES512 のどれかで、`none` と HS 系は受け付けない。クライアントが `tokenEndpointAuthSigningAlg` を登録していれば、その alg だけを受け付ける
- `iss` と `sub` がどちらも client_id で、`aud` に、そのエンドポイントの URL（`https://op.example.com/token` など）か issuer を含む
- `exp` が過ぎておらず、`nbf` と `iat` が未来でない（それぞれ 30 秒の時計のずれを許す）
- `jti` がある。同じクライアントの同じ `jti` は、アサーションの期限まで 2 回目を拒否する（`--db sql` は `client_assertion_jtis`、`--db kv` は `client_assertion_jti:<hash>` のキー、`--db` 無しはメモリに持つ）
- 署名を、クライアントが `private_key_jwt` の用途で登録した鍵か、`jwks_uri` の鍵で検証できる。ヘッダーの `kid` があれば、その kid の鍵だけを使う

`client_id` をボディに入れるのは任意で、入れなければアサーションの `sub` をクライアントとして扱います（RFC 7521 §4.2）。
アサーションと一緒に Basic 認証や `client_secret` を送ったリクエストは、`invalid_request` で拒否します。
discovery は `token_endpoint_auth_methods_supported` に `private_key_jwt` を、`token_endpoint_auth_signing_alg_values_supported` に受け付ける alg を広告します（イントロスペクションとリボケーションのエンドポイントも同じ）。
受け付ける alg は `ProviderConfig` の `tokenEndpointAuthSigningAlgValuesSupported` で絞れます。

`--db sql` では `client_auths` に `client_auth_type = 'private_key_jwt'` の行を置き（`client_secrets` の行は持ちません）、`token_endpoint_auth_signing_alg` を `clients.token_endpoint_auth_signing_alg` に入れます（NULL ならどの alg でもよい）。
`--db kv` では、レコードの `client_auths` に `{ "client_auth_type": "private_key_jwt" }` の要素を置き、alg をレコードの `token_endpoint_auth_signing_alg` に入れます（null ならどの alg でもよい）。

## Client Keys

クライアントの公開鍵は、鍵を使う処理（用途）ごとに登録します。
鍵を使う処理は、core の `ClientKeyResolver` の `findClientKeys(clientId, purpose)` で、自分の用途の鍵だけを受け取ります。
生成 OP が鍵を読むのは、署名付き Request Object の検証（OIDC Core 1.0 §6.3.2）と private_key_jwt のクライアントアサーションの検証（§9）で、それぞれ `request_object` と `private_key_jwt` の用途の鍵を使います。
鍵は値で登録するほかに、クライアントが公開する `jwks_uri` から取得させることもできます（[jwks_uri](#jwks_uri) を参照）。

用途は文字列で、DB の側にも CHECK を付けていないので、ほかの処理の用途も同じ形で登録できます。
たとえば、DPoP（RFC 9449）の proof を、登録した鍵で署名したものに限る処理なら、`dpop` の用途で鍵を登録し、その処理から `findClientKeys(clientId, 'dpop')` を呼びます。
生成 OP は `request_object` と `private_key_jwt` 以外の用途の鍵を読む処理を持ちません。`--enable dpop` で生成する DPoP proof の検査も、DPoP proof の `jwk` ヘッダーの鍵で署名を検証するので、`dpop` の用途の鍵は読みません。
`--enable mtls` を付けた生成 OP だけは、`self_signed_tls_client_auth` の用途の鍵も読みます。読むのは鍵そのものではなく、鍵の `x5c`（RFC 7517 §4.7）の先頭にある証明書で、リクエストのクライアント証明書と比べます（[mTLS（拡張）](../mtls/)）。

OP は、クライアントの鍵を発行する機能も、公開鍵を登録する API や画面も持ちません。
鍵の組はクライアントが自分で作り、運用者が公開鍵を DB に書き込みます。
`--db` 付きの生成物は、処理が鍵を使うたびに DB から読むので、書き込んだ変更は次のリクエストから効き、OP を再起動する必要はありません。

`--db sql` では、`client_jwks` に行を足します。
1 行は、1 つの用途と、公開鍵 1 つの JWK（RFC 7517）を JSON で持ちます。
同じ鍵を 2 つの用途で使うときは、用途ごとに 1 行ずつ足してください。

```sql
INSERT INTO client_jwks (id, client_id, purpose, jwk)
  VALUES ('my-client:request_object:2026-10', 'my-client', 'request_object',
          '{"kty":"RSA","kid":"2026-10","alg":"RS256","n":"...","e":"AQAB"}');
```

`client_jwks` には公開鍵だけを入れ、`d` などの秘密鍵のメンバーを持つ JWK は入れないでください。
鍵を入れ替えるときは、新しい鍵の行を先に足し、クライアントが新しい鍵で署名し始めてから古い鍵の行を消します。
1 つの用途にはいくつでも鍵を登録できるので、入れ替えの途中はどちらの鍵の署名も通ります。

`--db kv` では、`client_jwks:<client_id>:<purpose>` のキーに、その用途の鍵を JWK Set（`{ "keys": [ <JWK>, ... ] }`）で書きます。
鍵を足すときも消すときも、この `keys` を書き換えます。

`--db` を付けない生成物は、`registerClient()` で登録したクライアント（`ClientRegistration`）の `keys` から鍵を返します（`db/clients.ts` の `createClientKeyResolver()`）。
`keys` は、用途ごとにその用途の鍵を JWK Set で持ちます。
同じ鍵を 2 つの用途で使うときは、両方の用途に書きます。
この `db/` はクライアントをプロセスのメモリに持ち、呼ばれるたびにそこを読むので、`registerClient()` で登録し直した鍵は次のリクエストから効きます。
メモリの中身は再起動で消えるので、起動のたびに登録してください。

```typescript
{
  clientId: 'my-client',
  clientSecret: '...',
  redirectUris: ['https://client.example.com/callback'],
  keys: {
    request_object: { keys: [{ kty: 'RSA', kid: '2026-10', alg: 'RS256', n: '...', e: 'AQAB' }] },
  },
}
```

`applyOidc` の `clientResolver` に自前のクライアントの一覧から作った resolver を渡すときは、同じ一覧の鍵を返す `ClientKeyResolver` を `clientKeyResolver` に渡してください。
core の `createClientKeyResolver()` に、client_id からそのクライアントの `keys` を引く関数を渡すと作れます。
`clientKeyResolver` の既定は `registerClient()` が `db/` に入れた鍵を返すので、渡さなければ自前のクライアントの鍵は見つかりません。

鍵の保存先を変えるときは、`ClientKeyResolver` を実装して差し替えます。
Hono / Express / Fastify は `applyOidc` の `clientKeyResolver` オプションに渡し、Next.js は `_oidc-provider/provider.ts` の `clientKeyResolver` を書き換えます。
鍵の追加や削除がすぐ効くように、実装は呼ばれるたびに保存先を読んでください。

`--db sql` と `--db kv` の `registerClient()` は、渡したクライアント（`ClientRegistration`）の `keys` の鍵を、それぞれの用途で DB に足します。
`registerClient()` は鍵を足すだけで、DB にある鍵を消すことはありません。
起動のたびに `registerClient()` で登録し直しても、運用中に DB へ足した鍵は残ります。
鍵を消すときは、DB から消すのに加えて、`registerClient()` に渡すクライアントの `keys` からも外してください。
外さなければ、次の登録で足し直されます。

### jwks_uri

クライアントが公開鍵を自分の `jwks_uri`（RFC 7591 §2）で公開しているときは、`registerClient()` に `jwksUri` を登録します。
OP は、そのクライアントの `clientJwksUriPurposes`（既定は `request_object`、`private_key_jwt`、`dpop`、`self_signed_tls_client_auth`）の用途の鍵を、`jwks_uri` から取得して使います。
クライアントは `jwks_uri` の鍵を入れ替えるだけで鍵をローテーションでき、OP の DB の更新も再起動も要りません。

```typescript
await registerClient(createDatabase(), {
  clientId: 'my-client',
  clientSecret: '...',
  redirectUris: ['https://client.example.com/callback'],
  jwksUri: 'https://client.example.com/jwks.json',
  // 任意。このクライアントの Request Object は ES256 で署名されたものだけを受け付ける
  requestObjectSigningAlg: 'ES256',
});
```

`jwksUri` と `keys` は、どちらか一方だけを登録します。
`registerClient()` は両方を持つクライアントと、http(s) の絶対 URL でない `jwksUri` を、何も書き込まずに Error で拒否します。
`jwksUri` を持つクライアントの対象の用途では、運用中に `client_jwks` へ鍵を足しても読みません。

OP は、鍵が必要になったとき（署名付き Request Object の検証など）に初めて `jwks_uri` を取得し、プロセスで共有するキャッシュに持ちます。
取得の制限とキャッシュの期間は次のとおりで、どれも `ProviderConfig` の平たいフィールドなので、1 項目だけ上書きしても、ほかの項目は既定値のまま残ります。

| 設定 | 既定値 | 内容 |
|---|---|---|
| `allowInsecureClientJwksUri` | `false` | http と、`localhost`、ループバック・私設・リンクローカルの IP アドレスを許す。開発用 |
| `clientJwksUriCacheTtlSeconds` | `300` | 応答に `Cache-Control: max-age` が無いときに鍵を使う期間（秒） |
| `clientJwksUriCacheMinTtlSeconds` | `30` | 鍵を使う期間の下限（秒）。`max-age=0`、`no-cache`、`no-store` でもこの期間は使う。0 にすると RFC 9111 のとおりに毎回取得する |
| `clientJwksUriCacheMaxTtlSeconds` | `300` | 鍵を使う期間の上限（秒）。クライアントが `jwks_uri` から外した鍵は、最長でこの期間だけ検証に通る |
| `clientJwksUriRefetchIntervalSeconds` | `30` | キャッシュに無い kid の署名が届いたときに取り直す間隔（秒。OIDC Core 1.0 §10.1.1）。期限切れの鍵の取得に失敗したときも、この間は取り直さずに失敗を返す |
| `clientJwksUriTimeoutMs` | `3000` | 取得のタイムアウト（ミリ秒） |
| `clientJwksUriMaxBytes` | `65536` | 取得する文書の上限（バイト） |
| `clientJwksUriMaxKeys` | `32` | JWK Set の鍵の数の上限 |
| `clientJwksUriCacheMaxEntries` | `1000` | キャッシュに持つ `jwks_uri` の数の上限 |
| `clientJwksUriPurposes` | `['request_object', 'private_key_jwt', 'dpop', 'self_signed_tls_client_auth']` | `jwks_uri` の鍵を返す用途 |

```typescript
applyOidc(app, {
  config: { clientJwksUriCacheMaxTtlSeconds: 3600, clientJwksUriTimeoutMs: 1000 },
  signingKeyProvider,
});
```

OP は https の URL だけを取得し、`localhost` と、ループバック・私設・リンクローカルの IP リテラル（`127.0.0.0/8`、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、`169.254.0.0/16`、`0.0.0.0/8`、`::1`、`fc00::/7`、`fe80::/10`、IPv4 射影の IPv6 など）は拒否します。
リダイレクトには従わず、秘密鍵か対称鍵を含む JWK Set は全体を拒否し、`use` が `sig` 以外の鍵と 2048 ビット未満の RSA 鍵は使いません。
DNS 名の解決先までは検査しないので、OP の内部ネットワークへの取得を確実に防ぐには、egress プロキシを通る fetch を渡してください。
Hono / Express / Fastify は `applyOidc` の `outboundFetch` オプションに、Next.js は `_oidc-provider/provider.ts` の `outboundFetch` に渡します。
この fetch は、`request_uri` の取得（OIDC Core 1.0 §6.2、request-object 機能）にも使います。

取得に失敗した Request Object は、非リダイレクトの `invalid_request_object` で拒否し、`error_description` は理由によらず `the client jwks_uri could not be retrieved` です。
理由（取得先のホスト、応答のステータス、タイムアウトなど）は OP のログ（`console.warn`）に出します。

`clientKeyResolver` に自前の resolver を渡したときも、生成 OP はそれを包み、`jwksUri` を持つクライアントの対象の用途では `jwks_uri` の鍵を返します。
それ以外のクライアントと用途は、渡した resolver が答えます（Next.js の `provider.ts` も同じく、機能の context フックを通った resolver を包みます）。
core を直接使うときは、`withClientJwksUriKeys()` で同じことができます（[core の Client Keys](../core/#client-keys) を参照）。

## request_uri

`request-object` 機能を有効にした生成 OP は、URL の `request_uri`（Request Object by reference、OIDC Core 1.0 §6.2）から Request Object を取得し、`request` で渡されたものと同じく検証します。
取得は、認可エンドポイントの `[fetch-request-uri]` のブロックで、クライアントを特定した後、Request Object を検証する前に行います。
取得した Request Object は `request` に置き換わるので、以降の処理は by value と区別しません。
PAR の `urn:ietf:params:oauth:request_uri:` は PAR の機能が先に解決するので、このブロックは取得しません。

| 項目 | 既定値 | 説明 |
|---|---|---|
| `requestUriParameterSupported` | `true` | `false` なら URL の `request_uri` を `request_uri_not_supported` で拒否する。discovery の `request_uri_parameter_supported` にこの値を広告する |
| `requireRequestUriRegistration` | `false` | `true` なら、クライアントが登録した `request_uris`（`requestUris`）と完全一致する値だけを取得し、それ以外を `invalid_request_uri` で拒否する。discovery の `require_request_uri_registration` にこの値を広告する |
| `allowInsecureRequestUri` | `false` | http と、`localhost`、ループバック・私設・リンクローカルのアドレスを許す（開発用） |
| `requestUriTimeoutMs` | `3000` | 応答を待つ時間（ミリ秒） |
| `requestUriMaxBytes` | `65536` | 読む Request Object の上限（バイト） |
| `requestUriMaxLength` | `512` | `request_uri` の長さの上限（文字。RFC 9101 §5.2） |

OP は `request_uri` のフラグメントを除いて GET し（`Accept: application/jwt`）、リダイレクトには従いません。
宛先の検査は `jwks_uri` と同じで、https の公開ホストに限り、DNS 名の解決先までは見ません。
OP の内部ネットワークへの取得を確実に防ぐには、egress プロキシを通る fetch を `outboundFetch` に渡してください（[jwks_uri](#jwks_uri) を参照）。

取得できない `request_uri` は、リダイレクトせずに `invalid_request_uri` で拒否し、`error_description` は理由によらず `the request_uri could not be retrieved` です。
理由（取得先のホスト、応答のステータス、タイムアウトなど）は OP のログ（`console.warn`）に出します。
`request` と `request_uri` を一緒に送ったリクエストは `invalid_request` で拒否します。

`request_uris` は、`registerClient()` に渡すクライアントの `requestUris` か、動的クライアント登録（`--enable dynamic-client-registration`）の `request_uris` で登録します。
`--db sql` では `client_request_uris` に、`--db kv` ではクライアントのレコードの `request_uris` に保存します。

## クライアントの表示

ログイン画面と同意画面は、認可リクエストのクライアントが登録した名前と URL（OIDC Dynamic Client Registration 1.0 §2）を表示します。

| 登録メタデータ | `ClientRegistration` | 画面 |
|---|---|---|
| `client_name` | `clientName` | 文中のクライアント名。無ければ client_id を出す |
| `logo_uri` | `logoUri` | ロゴの `<img>`（`alt` は「<名前> logo」） |
| `policy_uri` | `policyUri` | 「Privacy policy」のリンク |
| `tos_uri` | `tosUri` | 「Terms of service」のリンク |
| `client_uri` | `clientUri` | 「Home page」のリンク |

OP は URL を画面に入れるだけで、取得しません。
入れるのは https の URL だけで、`allowInsecureClientDisplayUris: true`（開発用）のときは http も入れます。
`requireClientDisplayUriHostMatch: true` にすると、`logo_uri` と `policy_uri` は、ホストがクライアントの `redirect_uris` のどれかのホストと同じときだけ入れます（OIDC Dynamic Client Registration 1.0 §9.1）。
ほかのサイトのロゴやポリシーを名乗るクライアントを画面に出さないための設定で、既定ではホストを比べません。

`--db sql` では `clients` の `name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` 列に、`--db kv` ではクライアントのレコードの同名の項目に保存します（`name` が `client_name`）。
画面のマークアップは Hono / Express / Fastify の `views.tsx` の `ClientSummary`、Next.js の `_oidc-provider/client-summary.tsx` にあります。
Hono / Express / Fastify の `views` の `loginPage` と `consentPage` は、表示するクライアントを `client`（`ClientDisplay`。client_id の `clientId` を含む）で必ず受け取ります。

## Database (--db)

`--db` を付けると、生成 OP はクライアント、ユーザー、認可トランザクション、認可コード、トークン、セッション、同意を利用者の DB に保存します。
保存先の種類は `--db` の値で選びます。
`--db sql` は SQL のテーブル（SQLite、Cloudflare D1、PostgreSQL）に、`--db kv` は Redis などのキー・バリューストアに保存します。
`--db` を付けないときは、同じデータをプロセスのメモリに置きます。
メモリの中身は再起動で消え、2 つ目のインスタンスからは見えないので、試用とテスト以外では `--db sql` か `--db kv` を使ってください。

```bash
maronn-oidc generate express --db sql
maronn-oidc generate nextjs --db kv --output ./src/app
```

保存先は `--db` の有無にかかわらず `db/` に生成されます（Next.js は `_oidc-provider/db/`）。
`db/index.ts` は、どの種類でも同じ名前（`createDatabase`、`createProviderStores`、`createClientResolver`、`createClientKeyResolver`、`registerClient`、`registerUser`）を export するので、`--db` を変えて生成し直しても、これらを呼ぶコードは書き換えずに済みます。
`--db` 付きで利用者が書くのは DB インスタンスを返す `instance.ts` だけで、それ以外は CLI が生成します。

| ファイル | `--db sql` | `--db kv` |
|---|---|---|
| `index.ts` | 上に挙げた共通の名前の export | 同じ |
| `instance.ts` | DB インスタンス。`createDatabase()` で利用者の DB を返す。CLI は無いときだけ作り、`--force` を付けても上書きしない | 同じ |
| `database.ts` | `createDatabase()` が返す `SqlDatabase` の型。SQL を 1 文実行する `all` と `run` を持つ | `createDatabase()` が返す `KvDatabase` の型。`get`、`set`、`setIfAbsent`、`delete` を持つ |
| `schema.sql`、`schema.ts` | テーブル定義と、同じ内容の文字列 `SCHEMA_SQL`。SQLite、Cloudflare D1、PostgreSQL のどれでもそのまま通る | 生成しない |
| `keys.ts` | 生成しない | キーの一覧と、各キーに入れる JSON レコードの型 |
| `stores.ts` | `store.ts` の `ProviderStores` の実装 | 同じ |
| `clients.ts` | 登録クライアントを読む `ClientResolver`、クライアントの公開鍵を読む `ClientKeyResolver` と、クライアントを登録する `registerClient()` | 同じ |
| `users.ts` | ユーザーを登録する `registerUser()` と、パスワードのハッシュを作って照合する `hashPassword()` / `verifyPassword()` | 同じ |

生成直後の `instance.ts` は、実装されるまで「`createDatabase()` が未実装である」というエラーを投げます。
ファイルの末尾に DB ごとの例を載せているので、使う DB に合わせて書き換えてください。
Next.js の `--db kv` だけは例外で、`instance.ts` は生成したまま動く実装になっています（後述の「キー・バリューストア（--db kv）」を参照）。

生成アプリは、`storage` オプションを渡さなければ `db/` のストアを使い、`clientResolver` オプションを渡さなければ `db/` からクライアントを読みます。
`instance.ts` の `createDatabase()` は、リクエストを引数に受け取っても受け取らなくてもかまいません。
呼ぶ時機はフレームワークによって異なります。

- **Hono / Express / Fastify**：リクエストごとに、そのリクエスト（`http.ts` の `ProviderRequest`）を渡して呼ぶ。Hono では `env` に `c.env` が入るので、Cloudflare D1 のバインディング（`env.DB`）や環境変数をそこから読める。Express と Fastify では `env` が `undefined` なので、設定は `process.env` から読む。リクエストをまたいで使う接続（PostgreSQL のプールや SQLite のファイル）は、モジュールの変数に置く。`instance.ts` が未実装なら、最初のリクエストがエラーになる
- **Next.js**：`_oidc-provider/db/index.ts` の `createDatabase()` が返すデータベースごとに、最初の読み書きのときに 1 回だけ呼ぶので、`next build` の時点では呼ばない（`instance.ts` がモジュールの読み込み時に接続しない限り、ビルドに DB は要らない）。`provider.ts` は Next.js のモジュールの層（Route Handler、Server Action）ごとにデータベースを作り、`instrumentation.ts` で `createDatabase()` を呼べばそのぶんも作られるので、接続（PostgreSQL のプールや SQLite のファイル）は生成した `instance.ts` の例と同じく `globalThis` に置く

### SQL のテーブル（--db sql）

`SqlDatabase` は SQL を実行する口を 2 つ持つだけなので、どのドライバーでも実装できます。
ORM も生の SQL を実行するメソッドを持っているので、CLI は ORM ごとのコードを生成しません。
`instance.ts` の末尾には node:sqlite、Cloudflare D1（Cloudflare Workers で動かす Hono 向け。Next.js には無い）、PostgreSQL（pg）、Prisma、Drizzle、Kysely の例があります。
Prisma、Drizzle、Kysely の例は、プロジェクトですでに作ってあるクライアント（`prisma` や `db`）をそのまま使います。
Hono / Express / Fastify は `createDatabase()` をリクエストごとに呼ぶので、接続はモジュールの変数に置き、`createDatabase()` はそれを包むだけにします。

```typescript
// db/instance.ts を node:sqlite で書いた例
import { DatabaseSync } from 'node:sqlite';
import type { SqlDatabase, SqlStatement } from './database.js';
import { SCHEMA_SQL } from './schema.js';

const sqlite = new DatabaseSync(process.env.OIDC_SQLITE_PATH ?? 'oidc.sqlite');
sqlite.exec(SCHEMA_SQL);

export function createDatabase(): SqlDatabase {
  return {
    async all<Row>(statement: SqlStatement): Promise<Row[]> {
      return sqlite.prepare(statement.sql).all(...statement.params) as Row[];
    },
    async run(statement: SqlStatement) {
      const result = sqlite.prepare(statement.sql).run(...statement.params);
      return { changes: Number(result.changes) };
    },
  };
}
```

#### テーブルの構成

テーブルは、OP が扱うデータをエンティティごとに分けています。
`schema.sql` の各テーブルのコメントには、そのテーブルが表すエンティティ（Client、Transaction など）の名前を書いています。

| テーブル | 保存するもの |
|---|---|
| `clients` | 登録クライアント（`id` が client_id、`name` が `client_name`）。`is_deleted` を立てたクライアントは OP から見えなくなる。クライアントに 1 つしかない登録メタデータ（`jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri`）も列に持ち、登録していない値は NULL になる（[jwks_uri](#jwks_uri)、[private_key_jwt](#private_key_jwt)、[クライアントの表示](#クライアントの表示) を参照）。列の無いメタデータ（`default_max_age`、ID トークンと UserInfo の署名アルゴリズム、機能が `RegisteredClient` に足すメタデータ）は、`RegisteredClient` のメンバーの名前をキーにした JSON のオブジェクト（`{"defaultMaxAge":300,"idTokenSignedResponseAlg":"ES256"}` など）で `payload` 列に持ち、無ければ NULL になる |
| `client_auths`、`client_secrets` | クライアント認証の方式（client_secret_basic / client_secret_post / private_key_jwt / tls_client_auth / self_signed_tls_client_auth。1 つのクライアントにいくつでも登録できる）と、client_secret_basic と client_secret_post のシークレットのハッシュ。private_key_jwt の行と、証明書で認証する 2 つの方式の行はシークレットを持たない |
| `client_jwks` | クライアントの公開鍵。1 行が 1 つの用途（`purpose`）と JWK 1 つを持ち、生成 OP は `request_object` の用途の鍵で署名付き Request Object を、`private_key_jwt` の用途の鍵でクライアントアサーションを検証する（[Client Keys](#client-keys) を参照） |
| `client_redirect_uris`、`client_grant_types`、`client_response_types`、`client_scopes` | リダイレクト URI、使ってよい grant type と response type、要求してよいスコープ |
| `client_request_uris` | クライアントが登録した `request_uris`（[request_uri](#request_uri) を参照） |
| `client_assertion_jtis` | 受け付けた private_key_jwt のクライアントアサーションの client_id と `jti` のハッシュ。アサーションの期限（`expired_at`）まで、同じアサーションの再送を拒否するのに使う。`dpop` を有効にすると、受け付けた DPoP proof の鍵と `jti` から作ったハッシュも、その DPoP proof を受け付ける最後の秒まで入る |
| `users` | ユーザー。パスワードのハッシュ（`password_hash`）は NULL にでき、`email` と `is_verified` 以外のクレームは `claims` 列に JSON で持つ |
| `transactions`、`authentication_requests` | 認可リクエスト 1 件の進み具合と、検証済みのパラメータ。OpenID Connect Core 1.0 が定める認可リクエストのパラメータ（`response_mode`、`prompt`、`max_age`、`claims` など）は、それぞれ `authentication_requests` の列に持つ |
| `auth_users` | トランザクションでログインしたユーザー。ログイン画面から同意画面へ渡す |
| `codes`、`access_tokens`、`refresh_tokens` | 認可コードとトークン。値そのものは保存せず、SHA-256 のハッシュで引く |
| `browser_sessions`、`consent_scopes`、`consent_grants` | SSO、`prompt=none`、`max_age` に使うブラウザセッションと、ユーザーが与えた同意。`browser_sessions` の `login_methods` 列には、`loginPolicy` を渡した OP だけが、済ませたログイン方式を JSON で書き込む |
| `browser_session_clients` | ブラウザセッションでログインしたクライアント（`session_id` と `client_id` の組）。ログアウトを RP に知らせる機能を有効にしたときだけ行が書き込まれ、ブラウザセッションを消すときに一緒に消される |

Sign in with Google（`--enable google-login`）のような外部の IdP でのログインのために、2 つのテーブルがあります。
`federated_identities` は外部の IdP のアカウント（Google アカウントなど）とユーザーの対応を、`upstream_auth_requests` はログイン画面の Google ボタンに埋めた nonce を持ちます。
この 2 つは、`--enable google-login` を付けずに生成しても `schema.sql` に入っています。

ID トークンは保存しません。
RP は ID トークンを署名で検証し、OP も `id_token_hint` を署名で検証するので、DB から引く場面が無いためです。
authorization_details（RFC 9396）のテーブルは、その機能を実装するときに足す前提で、今は作っていません。

`access_tokens.acr` は、トークンに載せた acr（[Authentication Context](#authentication-context-acr_values) を参照）を持ち、acr を決めなかったトークンでは NULL になります。

`schema.sql` の文はどれも `CREATE TABLE IF NOT EXISTS` なので、`acr` 列が加わる前の CLI で作ったデータベースに実行し直しても、列は増えません。
そのデータベースでは、新しい生成コードでトークンを発行する前に、次の文で列を足してください。

```sql
ALTER TABLE access_tokens ADD COLUMN acr VARCHAR(5000);
```

`clients.payload` も、その列が加わる前の CLI で作ったデータベースにはありません。
そのデータベースでは、新しい生成コードでクライアントを登録したり読んだりする前に、次の文で列を足してください。

```sql
ALTER TABLE clients ADD COLUMN payload TEXT;
```

列を足しただけの行は `payload` が NULL なので、そのクライアントはこれまでどおり列の値だけで読まれます。
列の無いメタデータを持たせるには、`registerClient()` で登録し直してください。
`--db kv` のクライアントのレコードは、`payload` が無くてもそのまま読めるので、移行は要りません。

`client_auths.client_auth_type` の CHECK には、`tls_client_auth` と `self_signed_tls_client_auth` が後から加わりました。
この 2 つが加わる前の CLI で作ったデータベースは、`schema.sql` を実行し直しても CHECK が古いままです。
この 2 つの方式のクライアントを登録する前に、`client_auths` と `client_secrets` を作り直してください。手順は [mTLS（拡張）](../mtls/#前の-cli-で作った-sql-のデータベース) にあります。
この 2 つの方式のクライアントを登録しないなら、作り直す必要はありません。

`client_response_types` は列ではなくテーブルなので、そのテーブルが加わる前の CLI で作ったデータベースでも、`schema.sql` を実行し直せば作られます。
行の無いクライアントは、これまでどおり `response_type=code` だけを使えます。

`browser_sessions.login_methods` は、その列が加わる前の CLI で作ったデータベースにはありません。
`loginPolicy`（[ログイン方式と多要素認証](../login-methods/)）を渡す前に、次の文で列を足します。渡さない OP では、足さなくても動きます。

```sql
ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT;
```

`browser_session_clients` もテーブルなので、そのテーブルが加わる前の CLI で作ったデータベースでも、`schema.sql` を実行し直せば作られます。
新しい生成コードをデプロイする前に、`schema.sql` を実行し直してください。
ブラウザセッションを消すときは、このテーブルの行も消されます。
ブラウザセッションを消すのは、RP-Initiated Logout（`rp-initiated-logout`）のログアウトと、`prompt` に `login` か `select_account` を含む認可リクエストのログインです。
テーブルの無いデータベースでは、ブラウザセッションの行を消した後でこの削除が失敗し、そのリクエストはエラーになります。ログアウトでは Cookie も消えません。
ログアウトを RP に知らせる機能を有効にしていなくても、同じように失敗します。

`transactions.status` は、認可リクエストがどこまで進んだかを表します。
`/authorize` で `requested` になり、Google ボタン付きのログイン画面を出すと `upstream_pending`、ログインすると `authenticated`、認可コードを発行すると `code_issued`、そのコードをトークンに交換すると `token_issued` に進みます。
Implicit Flow（`implicit-flow`）でトークンを認可エンドポイントから返したトランザクションは、コードを経ずに `token_issued` になります。
Hybrid Flow（`hybrid-flow`）のトランザクションは認可コードを発行するので `code_issued` になり、認可エンドポイントが Access Token も返したときはその保存で、返さなかったときは認可コードの交換で `token_issued` に進みます。
同意の拒否や `prompt=none` のエラーのように、コードもトークンも発行せずに終わったトランザクションは `failed` になります。
OP は終わったトランザクションの行を消さず、`codes` と `access_tokens` から `transaction_id` で参照するので、どの認可リクエストからどのコードとトークンが出たかを後から追えます。
期限切れの行も OP は消さないので、必要なら定期的に削除してください。

クライアントシークレットは、`hashClientSecret()`（core）で作った SHA-256 のハッシュだけを `client_secrets` に保存します。
トークンエンドポイントは、提示されたシークレットのハッシュをこの値と比べます。
SHA-256 は計算が速く、短い値や推測できる値は総当たりで元に戻されるので、シークレットには CSPRNG で作った十分長い値を使ってください。

### キー・バリューストア（--db kv）

`--db kv` の生成物は、キー・バリューストアに 4 つの操作だけを求めます。
`get`、`set`（TTL を付けられる）、`delete` と、キーが無いときだけ値を書く `setIfAbsent` です。
値はどれも JSON の文字列で、キーの一覧は `keys.ts` にあります。

Hono / Express / Fastify の `instance.ts` の末尾には、Upstash Redis の REST API（fetch だけで動き、Vercel の KV もこれに当たる）、TCP で Redis につなぐ node-redis と ioredis（Node.js だけで動き、Cloudflare Workers では動かない）、メモリ上の Map の例があります。
Next.js の `instance.ts` は生成したまま動きます。
`UPSTASH_REDIS_REST_URL` と `UPSTASH_REDIS_REST_TOKEN` があれば Upstash Redis に、無ければ node:sqlite の 1 つのテーブル（`OIDC_SQLITE_PATH`、既定は `.data/oidc.sqlite`）に保存します。
Vercel の上でこの 2 つが無いときは、ほかの関数から読めないファイルへ書く代わりに、最初の読み書きでエラーにします。

```typescript
// db/instance.ts を Upstash Redis の REST API で書いた例
import type { KvDatabase } from './database.js';

const run = async (command: Array<string | number>): Promise<unknown> => {
  const response = await fetch(process.env.UPSTASH_REDIS_REST_URL as string, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + process.env.UPSTASH_REDIS_REST_TOKEN,
      'content-type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  const body = (await response.json()) as { result?: unknown; error?: string };
  if (!response.ok || body.error !== undefined) {
    throw new Error('Upstash: ' + (body.error ?? 'HTTP ' + response.status));
  }
  return body.result;
};
const expiry = (ttlSeconds?: number) => (ttlSeconds === undefined ? [] : ['EX', ttlSeconds]);

export function createDatabase(): KvDatabase {
  return {
    get: async (key) => (await run(['GET', key])) as string | null,
    set: async (key, value, ttlSeconds) => {
      await run(['SET', key, value, ...expiry(ttlSeconds)]);
    },
    setIfAbsent: async (key, value, ttlSeconds) =>
      (await run(['SET', key, value, 'NX', ...expiry(ttlSeconds)])) === 'OK',
    delete: async (key) => {
      await run(['DEL', key]);
    },
  };
}
```

ストアには 2 つの条件があります。
1 つ目は、`setIfAbsent` を 1 回の不可分な操作にすることです（Redis の `SET NX` や、DynamoDB の条件付き書き込み）。
認可コードとリフレッシュトークンは、使ったときに使用済みの印のキーを `setIfAbsent` で書くことで 1 回限りにしています。
読んでから書く 2 段階に分けると、同じ認可コードで同時に来た 2 つのリクエストがどちらも未使用と判断し、両方にトークンが発行されます。
2 つ目は、書き込みの完了後に始めた読み込みが、その書き込みを必ず見ることです。
Cloudflare Workers KV は、書き込みがほかの拠点に届くまで時間がかかり、不可分な書き込みも持たないので、どちらの条件も満たしません。
ログイン画面で発行した認可コードを、別の拠点に届いたトークンリクエストが見つけられないことがあります。
Cloudflare では D1（`--db sql`）か、Durable Objects の上に作ったストアを使ってください。

#### キーの構成

レコードは、`--db sql` のテーブルと同じ ER モデルのエンティティごとにキーを分け、属性の名前もそろえています。
1 つのエンティティに属するものは、そのレコードの中に入れます。
たとえばクライアントのレコードは、認証の方式、シークレットのハッシュ、リダイレクト URI、grant type、response type、スコープを持ち、1 回の `set` で書きます。

| キー | 保存するもの |
|---|---|
| `client:<client_id>` | 登録クライアントと、`--db sql` の `clients` の列と `client_*` テーブルに当たる値（`client_auths`（シークレットの方式と `private_key_jwt`）、`redirect_uris`、`grant_types`、`response_types`、`scopes`、`request_uris`、`jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri`、`payload`。値の無い項目は null か空の配列で、`payload` は無ければ書かない） |
| `client_jwks:<client_id>:<purpose>` | クライアントの 1 つの用途の公開鍵（`{ "keys": [ <JWK>, ... ] }`）。`--db sql` の `client_jwks` に当たる |
| `user:<id>` | ユーザー |
| `transaction:<transaction_id>` | 認可リクエスト 1 件の進み具合と、検証済みのパラメータ |
| `transaction_result:<transaction_id>` | トランザクションの終わり方（`failed`、`code_issued`、`token_issued`） |
| `auth_user:<transaction_id>` | トランザクションでログインしたユーザー |
| `code:<hash>`、`access_token:<hash>`、`refresh_token:<hash>` | 認可コードとトークン。値そのものは保存せず、SHA-256 のハッシュをキーにする |
| `code_used:<hash>`、`refresh_token_used:<hash>` | 使用済みの印。`setIfAbsent` で書く |
| `client_assertion_jti:<hash>` | 受け付けた private_key_jwt のクライアントアサーション（client_id と `jti` のハッシュ）。`setIfAbsent` で書き、アサーションの期限まで残す。`dpop` を有効にすると、受け付けた DPoP proof（鍵と `jti` から作ったハッシュ）も、その DPoP proof を受け付ける最後の秒まで入る |
| `grant:<grant_id>`、`grant_*_revoked:<grant_id>` | 1 回の認可で出したコードとトークンのつながりと、失効の印 |
| `browser_session:<session_id>`、`consent:<subject>:<client_id>` | ブラウザセッションと、ユーザーが与えた同意。`loginPolicy` を渡した OP は、済ませたログイン方式をブラウザセッションの `login_methods` に書く。前の CLI で書いたデータに `login_methods` は無いが、移行は要らない |
| `browser_session_clients:<session_id>` | ブラウザセッションでログインしたクライアントの client_id の配列。ログアウトを RP に知らせる機能を有効にしたときだけ書き込まれ、ブラウザセッションを消すときに一緒に消される。このキーが加わる前の CLI で書いたデータには無いが、無いキーは記録の無いセッションとして読まれるので、移行は要らない |

外部の IdP でのログイン（`--enable google-login` の Sign in with Google など）のために、`federated_identity:<provider>:<sub>`（Google アカウントなどとユーザーの対応）と、`upstream_auth_request:<transaction_id>`、`upstream_nonce:<nonce>`（Google ボタンに埋めた nonce）のキーもあります。
この 3 つは、`--enable google-login` を付けずに生成しても `keys.ts` に入っています。
キーにはすべて `oidc:` が付き、リクエストから来た値（ID やサブジェクト）は URI エンコードしてから入れます。

期限のあるレコードは TTL を付けて書き、期限（`expired_at`、`exp`）もレコードの中に持ちます。
ストアは読むたびにこの期限を確かめるので、期限切れのキーを遅れて消すストア（DynamoDB の TTL など）でも、期限切れのレコードは返りません。
クライアント、ユーザー、ブラウザセッション、同意は期限を持たないので、不要になったら利用者が消してください。

`access_token:<hash>` のレコードは、`--db sql` の `access_tokens.acr` と同じ `acr` を持ちます。
`acr` が加わる前の CLI で書いたレコードはこの属性を持ちませんが、移行は要りません。
そのレコードは acr の無いトークンとして読まれ、アクセストークンの期限が来ると消えます。

`--db kv` は、`--db sql` の UPDATE や JOIN の代わりにキーを分けて動きをそろえています。

- **トランザクションの終了**：`transaction:<id>` を残したまま、`transaction_result:<id>` を書く。`transaction:<id>` を書き直す処理はこのキーに触れないので、終わったトランザクションが再び始まることはない
- **grant 単位の失効**：`grant_access_tokens_revoked:<grant_id>` などの印のキーを書き、トークンを読むときに印を確かめる。ローテーション済みのリフレッシュトークンも、この印で読めなくなる
- **値の読み書き**：grant、同意、進行中のトランザクションの状態は、読んでから書き戻す。同じレコードを 2 つのリクエストが同時に書き換えると、片方の変更が失われることがある。grant を書き換えるのはコードとトークンを発行するリクエストで、リフレッシュは使用済みの印で 1 つしか通らないので、同じ grant が同時に書き換わることは無い。同意は、1 人のユーザーが 1 つのクライアントを 2 つのタブで同時に認可したときに同時に書き換わりうる。失われるのがスコープならユーザーにもう一度同意を求め、grant の ID なら `revokeConsentAndTokens()` がその grant を失効しない

### クライアントのスコープ

スコープを登録したクライアント（`--db sql` は `client_scopes` の行、`--db kv` はクライアントのレコードの `scopes`）は、登録外のスコープを要求すると `invalid_scope` で拒否されます。
`/authorize` のほか、Device Authorization Grant と CIBA の要求も同じ規則で検証します。
`openid` や `offline_access` も、要求させるなら登録してください。
スコープを登録していないクライアントには制限を掛けず、OP が受け付けるスコープをすべて要求できます。

検証は core の `validateClientScope()` が `ClientInfo.scope`（RFC 7591 §2 の `scope`）を見て行うので、`--db` を使わない場合も、`registerClient()` で登録するクライアントに `scope` を書けば同じ制限が掛かります。
`scopes.ts` の `resolveGrantableScopes()` は、この検証を通った後で、ユーザーごとにスコープを絞る場所として残ります。

### クライアントとユーザーの登録

クライアントは、`clients.ts` の `registerClient()` で DB に入れます。
`--db` 無しの生成物も同じ関数でプロセスのメモリに入れます。
1 つも登録しなければ、OP はどのクライアントも受け付けません。
同じ client_id で呼び直すと、前の登録を置き換えます。
同じ値で呼び直しても DB の中身は変わらないので、複数のインスタンスが起動時に同時に呼んでも構いません。
Express や Fastify なら、起動時に次のように登録できます。

```typescript
import type { ClientRegistration } from './oidc-provider/config.js';
import { createDatabase, registerClient } from './oidc-provider/db/index.js';

const clients: ClientRegistration[] = [
  {
    clientId: 'my-client',
    clientSecret: '...',
    redirectUris: ['https://client.example.com/callback'],
    grantTypes: ['authorization_code', 'refresh_token'],
  },
];

for (const client of clients) {
  await registerClient(createDatabase(), client);
}
```

Hono（Cloudflare D1）では、管理用のスクリプトから `registerClient()` を呼ぶか、`hashClientSecret()` で作ったハッシュを使って `INSERT` 文で登録してください。
Workers はリクエストの処理中にしか D1 を使えないので、起動のたびに登録するなら、isolate ごとの最初のリクエストで行います（`samples/hono-cloudflare` の `src/app.ts`）。
Next.js の生成コードは、クライアントを環境変数から読みません。
Next.js で起動のたびに登録するなら、`instrumentation.ts` の `register()` で行います（`samples/nextjs-vercel` の `src/instrumentation.ts`）。
テーブルの列やレコードの項目に無い登録メタデータ（`defaultMaxAge`、`idTokenSignedResponseAlg`、`userinfoSignedResponseAlg` や、ciba の `backchannelTokenDeliveryMode`、dpop の `dpopBoundAccessTokens` のように機能が `RegisteredClient` に足すメタデータ）は、`clients.payload` 列（`--db kv` はクライアントのレコードの `payload`）に JSON で保存し、クライアントを読むときにそのまま返します。
JSON で表せない値（関数など）は残りません。
`clientSecret` と公開鍵（`keys`）は `payload` に入れません。
`jwksUri`、`requestObjectSigningAlg`、`tokenEndpointAuthSigningAlg`、`clientName`、`logoUri`、`policyUri`、`tosUri`、`clientUri` は `clients` のそれぞれ `jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` 列（`--db kv` はクライアントのレコードの同じ名前の項目）に、`requestUris` は `client_request_uris` の行（`--db kv` はレコードの `request_uris`）に保存します。
クライアントの公開鍵は `RegisteredClient` に入れず、鍵を使う処理が用途ごとに `client_jwks` から読みます（[Client Keys](#client-keys) を参照）。

ユーザーは、`users.ts` の `registerUser()` で DB に入れます。
`password` を渡すと PBKDF2（HMAC-SHA256、100,000 回）のハッシュを `password_hash` に保存し、渡さなければ NULL になります。
反復回数は Cloudflare Workers の上限に合わせた値で、上限の無い環境では `users.ts` の `PASSWORD_HASH_ITERATIONS` で上げられます。
ハッシュには回数とソルトも記録しているので、回数を上げても既存のハッシュはそのまま検証できます。

```typescript
import { registerUser } from './oidc-provider/db/users.js';

await registerUser(createDatabase(), {
  sub: 'alice',
  email: 'alice@example.com',
  email_verified: true,
  name: 'Alice',
  password: process.env.ALICE_PASSWORD,
});
```

ログインフォームのユーザー名は、ユーザーの ID（`--db sql` は `users.id`、`--db kv` は `user:<id>` のキー）と照合します。
メールアドレスでログインさせる場合、`--db sql` では `stores.ts` の `authenticate()` が引く列を `email` に変え、`--db kv` ではメールアドレスからユーザーの ID を引くキーを足してください。
パスワードの無いユーザーは、ログインフォームでは認証できません。
TOTP やパスキーなど、パスワードのほかの方式を使う手順は、[ログイン方式と多要素認証](../login-methods/)にあります。
開発用のユーザー（testuser / otheruser、パスワードはどちらも `password`）は `development.ts` の `developmentUsers` にあり、`--db` の有無にかかわらず自動では登録されません。
試すときは `development.ts` の `registerDevelopmentUsers()` か `registerUser()` で登録してください（`samples/*` はどれも起動時に登録している）。
本番では登録しないでください。

Sign in with Google のユーザーはパスワードを持たず、Google の `sub`（Federated_identity の `provider_sub`）で同じ人かを判断して、初めてのログインでランダムな ID のユーザーを作ります。
メールアドレスは Google アカウント側で変えられるので、同じ人かの判断には使いません。

### stores.ts を書き換えるときに保つ動き

`stores.ts` を ORM のクエリや別のストアの API で書き直してもかまいませんが、エンドポイントと `resolvers.ts` が頼っている次の動きは保つ必要があります。

1. `ProviderStores` の型（メソッド名、引数、戻り値）を変えません。
2. `authCodeStore.consume` と `refreshTokenStore.consume` は、使用済みにする操作を 1 回の不可分な操作で行い、使用済みにできなければ `TokenError`（`invalid_grant`）を投げます。
3. 認可コードとトークンの `consume` は、レコードを消しません。使用済みの認可コードとローテーション済みのリフレッシュトークンを読めるように残し、再利用を見つけてその grant のトークンを失効させるためです。
4. `get` は、期限の切れたレコードを返さず、使用済みのレコードは返します。
5. `revokeByGrantId` は、その grant のローテーション済みのリフレッシュトークンも失効させます。
6. `hasConsent` は、要求されたスコープがすべて同意済みのときだけ `true` を返します。
7. 認可コードとトークンは、SHA-256 のハッシュで保存して引きます。元の値は保存しません。
8. `transactionStore.get` は、進行中（`requested`、`upstream_pending`、`authenticated`）のトランザクションだけを返します。`delete` はレコードを消さずにトランザクションを終わらせ、状態を `failed` にします。そのトランザクションから認可コードを発行すると `code_issued` になります。その認可コードを交換したときと、Implicit Flow が認可エンドポイントから返すトークンを `recordTokenIssued` が記録したときに、`token_issued` になります。
9. トランザクション、認可コード、アクセストークン、リフレッシュトークンのストアは、`store.ts` の型に無い項目も保存して `get` で返します。
10. `--db sql` の `parStore.consume` は、PAR で受け取ったリクエストを 1 つの文で読んで消します。

2 の例を挙げます。
`--db sql` は「`is_used` が FALSE の行だけを TRUE にする」を 1 回の `UPDATE` で行い、`--db kv` は使用済みの印のキーを `setIfAbsent` で書きます。
読んでから書く 2 段階に分けると、同じ認可コードで同時に来た 2 つのリクエストがどちらも未使用と判断し、両方にトークンが発行されます。

トランザクション、認可コード、アクセストークン、リフレッシュトークンのストアは、受け取ったレコードの項目を、`store.ts` の型に無いものも含めて保存し、そのまま返します（`--db sql` と `--db kv` は、専用の列や項目の無い値を `payload` に JSON で持ちます）。
例外は認可コードとアクセストークンの `transactionId` です。レコードがどのトランザクションから来たかをストアに伝える値で、ストアはトランザクションの状態の記録に使い、返さなくてかまいません（`--db sql` と `--db kv` は返しません）。
型に無い項目の一つが、鍵や証明書への束縛の確認 `cnf`（`token-binding.ts`）です。`dpop` と `mtls` の束縛の検査はこれを読み、`cnf` の無いレコードを束縛の無いものとして扱います。
`cnf` を落とすストアでは、鍵に束縛した認可コードとリフレッシュトークンが DPoP proof 無しで使え、鍵に束縛したアクセストークンが Bearer トークンとして通ります。
`stores.ts` を書き直すときも、自前の `ProviderStores` を使うときも同じです。

PAR、Device Authorization Grant、CIBA、動的クライアント登録のストアは、`--db` を付けても `features/<feature-id>/store.ts`（Next.js は `_oidc-provider/features/<feature-id>/store.ts`）のメモリ上の実装のままです。

## After Generation

1. ProviderConfig・署名鍵・クライアント resolver を環境変数 / DB / KV から供給する
2. `config.ts` のデフォルト値はローカル検証専用として扱う
3. `--db` 無しで生成した場合は、データがプロセスのメモリに置かれるので、起動のたびに `db/clients.ts` の `registerClient()` と `db/users.ts` の `registerUser()`（開発用ユーザーは `development.ts` の `registerDevelopmentUsers()`）でクライアントとユーザーを登録する
4. `--db` 付きで生成した場合は、`db/instance.ts` の `createDatabase()` を書き、`--db sql` なら `db/schema.sql` を DB に適用して、`db/clients.ts` の `registerClient()` と `db/users.ts` の `registerUser()` でクライアントとユーザーを登録する
5. 依存をインストールしてサーバーを起動する（例: `pnpm add hono`。Express と Fastify も画面を hono/jsx で描くので `hono` が要る。core は生成物の `core/` にあるので入れない）

Next.js では 1 と 2 を `_oidc-provider/provider.ts` で行います（クライアント・署名鍵・ストアの差し替え先がこのファイルに集まっています）。

具体的な組み込み手順は [セットアップ](../../quick-start/) を参照してください。

## Explain / Provider Map

`maronn-oidc explain` は、生成される OP を CLI のコマンドから core の関数までたどります。`graph` が描く箱（エンドポイントとステップ）の下にある層、つまりステップの関数が呼ぶ関数とその役割（JSDoc の 1 行目）、根拠になる仕様の節、投げるエラーを表示し、逆に、ある関数がどのステップ・エンドポイント・機能から使われているかも引けます。

```bash
maronn-oidc explain                                   # コマンド、フレームワーク、エンドポイント、機能
maronn-oidc explain token                             # /token のステップ
maronn-oidc explain token/authenticate-client         # ステップの関数から core までの呼び出しの木（--depth で深さ）
maronn-oidc explain nextjs token/authenticate-client  # Next.js の生成物のパスで示す
maronn-oidc explain fn verifyClientSecret --callers   # 関数の役割、呼ぶ関数、呼び元とそれを使うステップ・--enable
maronn-oidc explain hono --format json -o map.json    # UI 向けの JSON
```

関数の情報は、CLI のビルドが core / experimental / google-login と apps の関数宣言から作る関数カタログ（関数の説明の 1 行目、`@spec`、`@throws`、本体が呼ぶ関数、呼び元）から来ます。ステップが呼ぶ関数はステップのソースから読むので、手で書く一覧はありません。
core の関数は `verifyClientSecret()  core client-auth.ts:368` のように、core の中のファイルと行で示されます。生成物の `core/client-auth.ts`（Next.js は `_oidc-provider/core/client-auth.ts`）の同じ行です。生成物の直下にも同じ名前の `client-auth.ts` があるので、`core/` の下を開いてください。

同じ地図を、ブラウザでクリックしながらたどるページ（Provider Map、リポジトリの `apps/map`）があります。
フレームワークと機能を切り替えるとその構成の `generate` のコマンドラインになり、エンドポイントの処理を字下げした行で表示します。
呼び出しはその場で開けるので、エンドポイントから何段下の関数まででも、一つの画面でたどれます。
分岐ごとに進む側を選ぶとその道筋で通らない行が灰色になり（行は消えません）、`/token` の「refresh_token グラントを検証する」のような、よく使う選択も並びます。
関数のページでは、その関数を根にして同じように処理をたどり、その関数を使うエンドポイントと、その関数を呼ぶ関数を確かめられます。
エンドポイントと関数のページには、それを検証するテスト（API、E2E、ユニット）と、テストの足りないところも並びます。
Cloudflare Workers に置いた URL はこのサイトのサイドバー（補助ツール › Provider Map）にあり、PR ごとに GitHub Actions（`ci.yml` の `map` ジョブ）がテストの後に同じページをビルドしてプレビュー URL を PR にコメントします。
