# @maronn-openid-connect/cli

OpenID Connect Provider のコードを生成する CLI ツール。
Hono / Express / Fastify / Next.js 向けに、Authorization Code Flow（OAuth 2.1 / OIDC Core 1.0 準拠）を実装した OP コード一式を生成する。

生成コードは core（[`apps/hono/src/oidc-provider/core`](../../apps/hono/src/oidc-provider/core)）のロジックを HTTP に配線したもので、core のソースも生成コードの `core/`（Next.js は `_oidc-provider/core/`）に入る。利用者はこのコードを、core も含めて改造しながら「自分の要件がこの仕様で実現できるか」を検証する。

生成されるエンドポイントは、処理を 1 段階ずつ export 関数に分け、ハンドラーがそれを順に呼ぶ形で並べる。
各関数は core の機能単位ステップ関数（クライアント認証、PKCE、scope、再利用検知、ID Token クレーム構築など）を呼ぶ。
各段階が生成コード上に見えているため、不要な検証を消したり、段階の間に独自処理を足したりして仕様の挙動を検証しやすい。

| 生成ファイル | 並んでいる関数（`maronn-oidc graph --detail steps` の箱） |
|---|---|
| `endpoints/authorize/pipeline.ts` | `parseAuthorizationRequest` → `resolveAuthorizationClient` → `resolveRequestObject` → `resolveRedirectTarget` → `validateAuthorizationRequestParams` → `createAuthorizationTransaction` → `rejectCombinedPromptNone` → `verifyIdTokenHint` → `completePromptNoneRequest` → `reuseExistingSession` → `continueToLogin`（`prompt=none` と SSO は `issueAuthorizationCodeResponse` を呼ぶ） |
| `endpoints/token/pipeline.ts` | `parseTokenRequest` → `authenticateTokenClient` → `validateTokenGrantType` → `validateAuthorizationCodeGrant` / `validateRefreshTokenGrant` → `selectTokenSigningKeys` → `resolveTokenSubject` → `decideRefreshTokenIssuance` → `resolveTokenAcrAmr` → `issueAccessToken` → `issueIdToken` → `persistAccessToken` → `issueRefreshToken` → `revokeRotatedRefreshToken` → `buildTokenResponse` → `respondToken` |
| `endpoints/userinfo/pipeline.ts` | `parseUserInfoRequest` → `resolveUserInfoToken` → `resolveUserInfoResponseClaims` → `buildUserInfoResponse` → `respondUserInfo` |
| `features/introspection/endpoints/introspection/pipeline.ts` | `parseIntrospectionRequest` → `authenticateIntrospectionClient` → `resolveIntrospectedToken` → `describeIntrospectedToken` → `respondIntrospection`（`jwt-introspection-response` 有効時は `signIntrospectionResponse` が入る） |
| `features/revocation/endpoints/revocation/pipeline.ts` | `parseRevocationRequest` → `authenticateRevocationClient` → `resolveRevocationTokenTarget` → `revokeToken` → `respondRevocation` |
| `endpoints/login/pipeline.ts` / `endpoints/consent/pipeline.ts` | `loadTransaction` → `validateLoginCsrfToken` → `authenticateEndUser` → `decideLoginCompletion` → `establishBrowserSession` → `handOffToConsent` のような画面の判断。GET と POST の流れが順番を決めるため、`prepareLogin()` / `submitLogin()` などの入口がこれらを決まった順で呼ぶ |

表のパスは Hono / Express / Fastify の生成物のもので、関数はステップごとに `steps/<step-id>.ts`（機能のステップは `features/<id>/` の下）にある。
Next.js の構成は [Next.js の生成物](#nextjs-の生成物)を参照。
ID Token へ独自クレームを足すなら `endpoints/token/steps/issue-id-token.ts` の `issueIdToken()` を書き換える、といった改修が生成コード上で完結する。
この関数の分け方は `maronn-oidc graph` が描く図の箱と一致し、図の元になる JSON を編集して生成することもできる（[フロー図とフロー文書（graph / --flow）](#フロー図とフロー文書graph----flow)を参照）。

## FAPI 2.0 の設定で生成する

```bash
maronn-oidc generate hono --fapi2 --output ./src/oidc-provider
maronn-oidc generate hono --fapi2 --enable request-object,jarm --output ./src/signed-provider
```

`--fapi2` は認証済み PAR、PKCE S256、mTLS、DPoP などの既存機能と設定を選ぶ生成オプションです。
生成先には各仕様のコードが入ります。実行時に追加する FAPI 用パッケージはありません。
`--enable request-object` で署名済みの要求を、`--enable jarm` で署名済みの応答を必須にします。
`--flow` との併用、必須機能の無効化、Implicit Flow などの追加は拒否されます。
[導入手順と試験結果](https://github.com/maronnjapan/maronn-openid-connect/blob/main/docs/fapi2-ledger.md) に沿って、公開 URL、署名鍵、信頼するプロキシ、クライアント、永続ストアを設定してください。

## インストールと実行

```bash
# インストールせずに実行
pnpm dlx @maronn-openid-connect/cli generate hono

# またはプロジェクトに追加してから実行
pnpm add -D @maronn-openid-connect/cli
pnpm maronn-oidc generate hono
```

## 使い方

```bash
# コード生成
maronn-oidc generate <framework> [options]

# 生成 + 既存エントリファイルへの組み込み（Next.js 以外）
maronn-oidc setup <framework> [options]

# 生成される OP を箱と矢印の図（Mermaid）か、その元になる JSON のフロー文書にする
maronn-oidc graph [framework] [options]

# 生成される OP の地図をたどる: エンドポイント、その中のステップ、ステップが呼ぶ関数（core まで）、関数の呼び元
maronn-oidc explain [framework] [<endpoint>[/<step>] | fn <name>] [options]
```

対応フレームワーク: `hono`, `express`, `fastify`, `nextjs`

`setup` は生成に加えて、エントリファイル内のプレースホルダーコメント（`// <!-- OIDC_IMPORT_PLACEHOLDER -->` と `// <!-- OIDC_SETUP_PLACEHOLDER -->`）を `applyOidc` の import と呼び出しに置換する。Next.js は App Router のファイル規約に従うため `setup` 非対応で、`maronn-oidc generate nextjs --output ./src/app` を使う。

`graph` はコードを生成しない。`generate` と同じ `--enable` / `--disable` / `--scope` / `--db`（または `--flow`）から、生成される OP の図を標準出力（`--output` を付ければそのファイル）に書く。framework を付けると、JSON のフロー文書に各エンドポイントと各ステップの生成先ファイル（`module`）が入る。詳しくは[フロー図とフロー文書（graph / --flow）](#フロー図とフロー文書graph----flow)を参照。

`explain` もコードを生成しない。`graph` の箱の下にある層、つまりステップの関数が呼ぶ関数とその役割を、core の関数までたどって表示する。詳しくは[地図と関数カタログ（explain）](#地図と関数カタログexplain)を参照。

### オプション

| オプション | 説明 |
|---|---|
| `--output, -o <dir>` | 出力先ディレクトリ（既定: `./oidc-provider`）。`graph` では標準出力の代わりに書き込むファイル |
| `--entry, -e <file>` | setup 時にパッチするエントリファイル（既定: `./src/index.ts`） |
| `--enable <features>` | 有効化する機能（カンマ区切り・複数回指定可） |
| `--disable <features>` | 既定セットから外す機能（カンマ区切り・複数回指定可） |
| `--scope <scopes>` | 生成 OP が受け付けるカスタムスコープ（カンマ区切り・複数回指定可） |
| `--db <sql\|kv>` | クライアント、ユーザー、認可コード、トークンなどのデータを、SQL のテーブル（`sql`）かキー・バリューストア（`kv`）に保存する。指定しなければ、データは `db/` のメモリに入る（[DB に保存する（--db）](#db-に保存する--db)を参照） |
| `--flow <file>` | `graph --format json` が書いたフロー文書（編集済みでもよい）から生成、または描画する。`--enable` / `--disable` / `--scope` / `--db` の代わりになり、同時には指定できない（[フロー図とフロー文書（graph / --flow）](#フロー図とフロー文書graph----flow)を参照） |
| `--format <mermaid\|json>` | `graph` のみ。Mermaid の flowchart（既定）か、JSON のフロー文書。`explain` では `text`（既定）か `json` |
| `--detail <endpoints\|steps>` | `graph` のみ。エンドポイントごとに 1 箱（既定）か、各エンドポイントの中のステップを関数 1 つにつき 1 箱で描く |
| `--endpoint <ids>` | `graph` のみ。描くエンドポイントの ID（カンマ区切り・複数回指定可。既定は全部） |
| `--no-error-edges` | `graph` のみ。エラー応答のステップへ向かう破線の矢印を省く |
| `--depth <n>` | `explain` のみ。ステップや関数の下に呼び出しを何段まで表示するか（既定: 2） |
| `--callers` | `explain fn` のみ。その関数を呼ぶ関数と、それを使うステップ・エンドポイント・機能も表示する |
| `--force` | 出力先に既にあるファイルを上書きする |
| `--update` | 生成した後に変えていないファイルだけを上書きし、変えたファイルは残して一覧で示す（[生成し直して修正を取り込む（--update）](#生成し直して修正を取り込む--update)を参照） |
| `--dry-run` | ファイルを書き込まず、出力予定のファイル一覧（新規か上書きか）を表示する |
| `--help, -h` | ヘルプ表示 |

### 既存ファイルの上書き保護

出力先に生成対象と同名のファイルが 1 つでもある場合、`generate` / `setup` は**何も書き込まずに**そのファイル一覧を表示して終了コード 1 で終わる。改造済みの `config.ts` や `store.ts` を再実行で失わないためで、上書きするには `--force` を明示する（ログは新規が `Created:`、上書きが `Overwritten:` になる）。変えていないファイルだけを上書きするなら、`--force` ではなく `--update` を使う（次の節）。事前に結果を確認したいときは `--dry-run` を使う。

再生成する予定があるなら、生成直後にコミットしてから改造すること。`--force` で上書きしても、自分の変更を `git diff` で取り戻せる。

`--db` で生成する `db/instance.ts` は扱いが異なる。
利用者が書くファイルなので、CLI は無いときだけ作り、`--force` を付けても上書きしない。
既にあれば上書き保護の対象にも数えず、生成ログには `Kept:`、`--dry-run` には `Would keep:` と表示する。
一度書き換えた `steps.config.ts` も、同じように `--force` で上書きしない（[ステップの間に関数を差し込む（steps.config.ts）](#ステップの間に関数を差し込むstepsconfigts)を参照）。

### 生成し直して修正を取り込む（--update）

core とステップは生成したコードの中にあるので、その修正は、新しい CLI で生成し直して取り込む。
`--update` を付けると、生成した後に変えていないファイルだけを上書きし、変えたファイルは上書きせずに残して、最後に一覧で示す。
ログは、作ったファイルが `Created:`、上書きしたファイルが `Updated:` になる。

```bash
pnpm dlx @maronn-openid-connect/cli generate hono --update
```

- 機能フラグ（`--enable`、`--disable`、`--scope`、`--db`、`--fapi2`、`--flow`）は、前に生成したときと同じものを渡す。前の値は `.maronn-openid-connect.json` に記録してある。
- 変えたかどうかは、`.maronn-openid-connect.json` の `files` に記録したハッシュと、出力先のファイルのハッシュを比べて決める。改行を LF にそろえてから比べるので、改行が CRLF になっただけのファイルは、変えていないものとして上書きする。
- ハッシュの記録が無いファイルも、生成する内容と違えば、変えたものとして残す。
- 出力先に無いファイルは作る。
- 前に生成したファイルのうち、いまの版やオプションでは生成しないファイルが残っていれば、最後に一覧で示す（`--force` でも示す）。CLI はそのファイルを消さず、残っている間は実行するたびに示す。古いファイルが残っていると型検査に落ちることがあるので、加えた変更を新しいファイルへ移してから消す。
- 残したファイルに新しい版の変更を取り込むときは、`-o` で別のディレクトリに生成して見比べる。新しい版のものにしたいファイルは、消してから `--update` をもう一度実行する。
- 残したファイルにも、新しい版が生成する内容のハッシュを記録する。そのファイルは、新しい版と同じ内容になるまで、次の `--update` でも残る。
- `--dry-run` と一緒に使うと、何も書かずに、作る（`Would create:`）、上書きする（`Would update:`）、残す（`Would keep:`）ファイルと、もう生成しないファイル（`Would leave:`）を表示する。`--force` とは一緒に使えない。
- `db/instance.ts` は、`--update` でも上書きしない。

## 生成されるもの

Hono、Express、Fastify の出力は次の構成になる。フレームワークに依存するファイルは `hono.ts`（Express は `express.ts`、Fastify は `fastify.ts`）だけで、ほかのファイルはどのフレームワークでも同じ内容になる（[フレームワークに依存するファイル](#フレームワークに依存するファイル)を参照）。

```
oidc-provider/
├── hono.ts               # OP を既存のアプリに組み込む applyOidc()。Express は express.ts、Fastify は fastify.ts。フレームワークに依存するのはこのファイルだけ
├── http.ts               # OP が受け取る値（ProviderRequest）と返す値（ProviderResponse）の型と、フォームのボディを読む関数
├── app.ts                # OP 本体を作る createProvider() と、そのオプションの型 OidcProviderOptions
├── config.ts             # ProviderConfig の型と既定値、クライアントの型（RegisteredClient / ClientRegistration）
├── store.ts              # ストアの契約 ProviderStores の型（実装は db/stores.ts）
├── resolvers.ts          # ストアの上に作る core の resolver（認可コード、トークン、セッション、同意）
├── cookies.ts            # セッション Cookie とトランザクション Cookie、フォームの送信元の確認
├── cors.ts               # エンドポイントごとの CORS のヘッダー
├── steps.config.ts       # ステップの間に差し込む関数と、足すルートの一覧。利用者が書く（[ステップの間に関数を差し込む](#ステップの間に関数を差し込むstepsconfigts)を参照）
├── step-values.ts        # steps.config.ts の位置ごとに、関数が受け取る値の型。生成のたびに作り直す
├── scopes.ts             # スコープポリシー（--scope の値と、ユーザーごとの絞り込み）
├── development.ts        # 試用のための開発用ユーザー（testuser / otheruser）
├── views.tsx             # ログイン、同意、エラー画面のデフォルト（hono/jsx のコンポーネント）
├── pages/                # 画面に共通の部品（エラー画面の描画と、Cookie 付きのリダイレクト）
├── endpoints/            # どの OP にもあるエンドポイント。1 つにつき 1 ディレクトリで、ハンドラーとステップのファイルが入る。serve.ts は CORS、405、署名鍵を使えないときの 503 を受け持つ
├── features/             # 機能ごとのディレクトリ features/<id>/、フックの型 feature.ts、有効な機能の一覧 enabled.ts
├── db/                   # データの読み書き。--db 無しはメモリ、--db sql はテーブル、--db kv はキー・バリューストア（instance.ts だけは利用者が書く）
├── core/                 # core のソース（apps/hono/src/oidc-provider/core のテスト以外のファイル）。ほかのファイルは '../core/index.js' のように相対パスで import する
└── .maronn-openid-connect.json  # 生成元の CLI バージョン、機能構成、--flow で並べ替えたステップの記録
```

エンドポイントのディレクトリの中身と、機能がどこに入るかは[エンドポイントの組み立て](#エンドポイントの組み立て)を参照。Next.js は App Router のファイル規約に沿った別の構成になる（[Next.js の生成物](#nextjs-の生成物)を参照）。

### フレームワークに依存するファイル

フレームワークの package を import するのは、出力の中で 1 つのファイルだけである（Next.js では、このほかに `route.ts` と `page.tsx` などのルートのファイルが、このファイルの関数を呼ぶ）。
このファイルは次の 3 つだけを受け持つ。

1. `createProvider()` が返す `routes` のパスを、フレームワークのルーターに登録する。
2. フレームワークのリクエストを、OP が受け取る値（`ProviderRequest`）に変換する。
3. OP が返した値（`ProviderResponse`）を、フレームワークのレスポンスにして送る。

どちらの値も `http.ts` に型がある。
文字列や数値、それらをまとめたオブジェクトと配列、ボディを読む関数でできていて、フレームワークの型も Fetch API の `Request` / `Response` も含まない。

```typescript
// OP が受け取る値
{ method, query, headers, readBody, env }  // headers の名前は小文字。readBody() はボディの文字列を返す。env は Cloudflare Workers のバインディングのような、実行環境の値
// OP が返す値
{ status, headers, cookies, body }         // cookies は Set-Cookie の値の配列。body は文字列で、ボディが無ければ null
```

CORS、受け付けない HTTP メソッドへの 405、依存の組み立て、署名鍵を使えないときの 503、エンドポイントの処理、画面の描画は、`createProvider()` の `handle()` が行うので、このファイルには書かない。

ほかのフレームワークへ移すときは、このファイルだけを書き直す。
たとえば、Fetch API のハンドラーで動く環境（Bun、Deno など）で使うなら、`hono.ts` を消して次のファイルを置き、起動するファイルで `oidcHandler(options)` が返す関数をサーバーに渡す（Bun なら `Bun.serve({ fetch: oidcHandler(options) })`）。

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

Node.js の `http` の上で動くフレームワークでは、Express の出力の `express.ts` にある `toProviderRequest()` と `sendResponse()` が手本になる。
Hono、Express、Fastify の画面は `hono/jsx` で文字列の HTML を作るので、移した後も `hono` の package は要る（[画面の JSX（hono/jsx）](#画面の-jsxhonojsx)を参照）。

### 生成元のアプリとファイルの選び方

生成コードは、このモノレポで動いている OP のアプリのコードを写したものである。Hono、Express、Fastify は `apps/hono/src/oidc-provider/` から、Next.js は `apps/nextjs/src/app/`（App Router）から写す。Express と Fastify には、`hono.ts` の代わりに、`apps/hono/src/web/` の `express.ts` か `fastify.ts` を入れる。ほかのファイルは書き換えずに写す。core は `apps/hono/src/oidc-provider/core/` にあるので、Hono、Express、Fastify では、ほかのファイルと一緒に出力の `core/` に入る。Next.js では、apps/nextjs が apps/hono の core を re-export する `app/_oidc-provider/core/index.ts` の代わりに、apps/hono の core のファイルを `_oidc-provider/core/` に置く（`extract.json` の `frameworks.nextjs.libraries`）。core のファイルどうしの import は拡張子を付けずに書いてあり、Hono の配置では、ほかのファイルと同じく `.js` を付けて出力する。experimental と google-login は写さず、npm から入れる。写す元は `packages/cli/extract.json` に書かれており、テスト（`*.test.ts`、`*.test.tsx`）は写さない。Next.js の `app/layout.tsx` も、アプリに置いたとしても写さない（`extract.json` の exclude）。

`generate` は、写すファイルを機能構成とデータの保存先から選ぶ。どの機能にもデータの保存先の種類にも属さないファイルはすべて写し、機能のファイル（`features/<id>/`、Next.js はルートグループ `(<id>)/` と `_oidc-provider/features/<id>/`）は有効な機能のものだけを写す。データの保存先は `db/memory/`、`db/sql/`、`db/kv/` のうち 1 つ（`--db` 無しは `memory`）を選んで出力の `db/` の直下に置き、その種類の `index.ts` が出力の `db/index.ts` になる。そのうえで、機能の一覧（`features/enabled.ts`、Next.js は `_oidc-provider/features/enabled.ts`）を有効な機能だけにし、`scopes.ts` の `CUSTOM_SCOPES` に `--scope` の値を書き込み、無効な機能のブロックをパイプライン（`pipeline.ts`）から取り除く（[機能の差し込み](#機能の差し込み)を参照）。

生成コードの挙動を変えるときは、CLI ではなく `apps/hono` か `apps/nextjs` のコード（core の処理は `apps/hono/src/oidc-provider/core` のコード）を、隣に置いた単体テストと一緒に変える。このリポジトリの中では、`generate` は `apps/` のコードを直接読み、ステップの範囲だけを CLI のビルドの結果から読む（[ステップの範囲](#ステップの範囲)）。公開する package には `apps/` が無いため、CLI のビルド（`pnpm run build`）がそのコードを `packages/cli/templates/`（core は Hono のソースと一緒に `templates/hono/oidc-provider/core/`）に写し、package の `generate` はそこから出力を作る。

### 画面の JSX（hono/jsx）

Hono、Express、Fastify の画面は [hono/jsx](https://hono.dev/docs/guides/jsx) で書かれている。画面のマークアップ（`views.tsx`、機能の画面は `features/<id>/views.tsx`）は hono/jsx のコンポーネントで、画面のルートを持つ `page.tsx`（`endpoints/login/`、`endpoints/consent/`、機能有効時は `features/<id>/endpoints/` の `device`、`ciba`、`logout`）とエラー画面の `pages/errors.tsx` が、`renderView(<views.loginPage {...params} />)` のように JSX でビューを描画する。自分ではビューを JSX で描かない `endpoints/authorize/page.ts`、google-login の `features/google-login/endpoints/login-google/page.ts`（どちらもエラー画面は `pages/errors.tsx` に任せる）、session-management の `features/session-management/endpoints/check-session/page.ts`（check_session_iframe の HTML は、ステップが JSX を使わずに文字列で組み立てる）と `pages/respond.ts` は `.ts` のまま。JSX は `{...}` で埋め込んだ値をすべてエスケープするので、`login_hint` や `error_description` のような信頼できない値も手でエスケープせずに描画できる。

画面はどれも、ブラウザの Cookie が指すトランザクションやセッションのために描く。保存された画面が別のトランザクションやブラウザに `csrf_token` や `login_hint` を見せないよう、`renderView()` は画面を `Cache-Control: no-store` で返す。キャッシュの扱いを変える画面では、`renderView(<views.loginPage {...params} />, { headers: { 'Cache-Control': '...' } })` のように `headers` を渡して上書きする。`form_post` の認可レスポンスは、この方法で Form Post Response Mode の Appendix A のヘッダー（`Cache-Control: no-cache, no-store` と `Pragma: no-cache`）を返している。

ビューは JSX 要素を返すコンポーネントで、`applyOidc` の `views` オプションで差し替えるときも `loginPage: (params) => <MyLoginPage {...params} />` のように書く。別の手段で組み立てた HTML を返すときは `hono/html` の `html` タグか `raw()` で包む（`raw()` は渡した文字列をそのまま信頼するので、エスケープ済みの HTML だけを渡す）。ステータスやヘッダーを変えたいときは、その画面の `page.tsx` の `render*Page()`（エラー画面は `pages/errors.tsx` の `renderErrorPage()`）を書き換える。

Express と Fastify の生成物も画面は hono/jsx のままなので、`hono` もインストールする（`generate` の最後に、`pnpm add express hono` のようなフレームワークごとのコマンドが表示される）。3 つのどれでも、コンパイルには `tsconfig.json` で JSX を有効にしておく必要がある。

```jsonc
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "hono/jsx"
  }
}
```

### 生成のマニフェスト（.maronn-openid-connect.json）

`.maronn-openid-connect.json` は、どの CLI バージョン、どの機能構成（`framework` / `features` / `scopes` / `db`）から生成されたかと、`--flow` で並べ替えたステップとエンドポイントの順番（`steps` / `endpointOrder`。並べ替えていなければ `null`）を記録するマニフェストである（[フロー図とフロー文書（graph / --flow）](#フロー図とフロー文書graph----flow)を参照）。生成元のコードへ仕様修正が入ったとき、リリースノートと突き合わせて「自分のコードがどの版から生成されたか」を特定する起点になる。`files` には、その版の CLI が生成するファイルごとの SHA-256（16 進）を、出力先からのパスをキーにして記録する。`--update` は、このハッシュで、利用者が変えていないファイルを見分ける（[生成し直して修正を取り込む（--update）](#生成し直して修正を取り込む--update)）。ハッシュは改行を LF にそろえて計算する。生成したコードの改行は LF なので、変えていないファイルなら `sha256sum` の出力と一致する。`--db` の `db/instance.ts` は CLI が上書きしないので記録しない。利用者が編集するファイルではないため、上書き保護の対象外として毎回更新される（生成日時は含めず、同じ入力からは同じ出力になる）。

### 生成される OP のエンドポイント

| パス | 役割 |
|---|---|
| `/authorize` | 認可エンドポイント（`response_type=code`、PKCE S256、`prompt` / `max_age` / `claims` / `acr_values` / Request Object 対応。`implicit-flow` 有効時は `response_type=id_token token` と `id_token` に、`hybrid-flow` 有効時は `code id_token` / `code token` / `code id_token token` にも答える） |
| `/token` | トークンエンドポイント（`authorization_code` / `refresh_token` グラント、`client_secret_basic` / `client_secret_post` / public client） |
| `/userinfo` | UserInfo エンドポイント（Bearer トークン、scope 別クレーム） |
| `/login`, `/consent` | ログイン画面と同意画面。ルート（GET / POST）と描画は `endpoints/login/page.tsx` と `endpoints/consent/page.tsx`、認証と同意の判断は同じディレクトリの `pipeline.ts` が呼ぶステップが担当する（差し替え可能なデフォルト UI 付き。Next.js はページと、フォームを受ける Route Handler で、描画は同じディレクトリの `pages.tsx`） |
| `/login/google` | Sign in with Google の `login_uri`（Google が ID トークンを POST する先。`google-login` 有効時） |
| `/.well-known/openid-configuration` | Discovery メタデータ |
| `/.well-known/oauth-authorization-server` | RFC 8414 の認可サーバーのメタデータ（`openid-configuration` と同じ文書。`oauth-authorization-server-metadata` 有効時） |
| `/.well-known/jwks.json` | JWKS（公開鍵） |
| `/introspect` | RFC 7662 Token Introspection（`introspection` 有効時） |
| `/revoke` | RFC 7009 Token Revocation（`revocation` 有効時） |

## エンドポイントの組み立て

Hono、Express、Fastify の生成物では、エンドポイント 1 つにつき 1 つのディレクトリ（`endpoints/<endpoint>/`、機能が足すエンドポイントは `features/<id>/endpoints/<endpoint>/`）があり、処理の段階（ステップ）ごとに `steps/<step-id>.ts` のファイルを 1 つ置く。ステップのファイルは、処理の本体である export 関数と、その関数を説明する `meta` を持つ。`meta` は `endpoints/step.ts` の `step()` で書き、ステップの ID、関数名、根拠になる仕様の節、読む値と作る値（`consumes` / `produces`）、`--flow` で消せるか（`removable`）を並べる。`maronn-oidc graph` はこの `meta` から図を描く。

| ファイル | 役割 |
|---|---|
| `endpoint.ts` | エンドポイントの説明（`defineEndpoint()`）。パス、メソッド、ステップの並び、図に描く矢印 |
| `pipeline.ts` | ステップを順に呼ぶ。`token` / `userinfo` / `discovery` / `jwks` などの JSON を返すエンドポイントでは、このファイルがルート（`tokenRoute` など。パス、HTTP メソッドごとのハンドラー、CORS の種類）を export し、ハンドラーがステップを呼ぶブロックを上から並べる。`authorize` / `login` / `consent` の `pipeline.ts` は HTTP のレスポンスを作らず、入口の関数（`processAuthorizationRequest()`、`prepareLogin()` / `submitLogin()`、`prepareConsent()` / `submitConsent()`）がステップを順に呼んで、結果を `kind` 付きの outcome（リダイレクト先 `location`、付与する `cookies`、画面データ、またはエラー）として返す |
| `steps/<step-id>.ts` | ステップ 1 つ。core の機能単位の関数（クライアント認証、PKCE、scope、再利用検知、ID Token クレーム構築など）を呼ぶ |
| `page.tsx`（`authorize` と google-login の `login-google` は `page.ts`） | ブラウザ向けのルート（`loginRoute` など）とハンドラー。**GET も POST も**ここにある（`login-google` は POST だけ）。リクエストを読み、`pipeline.ts` の入口の関数を 1 回呼び、返ってきた outcome を画面かリダイレクトに変換する。ロジックは持たない。機能の画面（`device`、`ciba`、`logout`、session-management の `check-session`）は `pipeline.ts` を持たず、`page.tsx`（`check-session` は `page.ts`）が `steps/` の関数を呼ぶ |
| `screen.ts` / `outcome.ts` | 画面に渡すデータ、フォームの入力、outcome の型 |
| `response.ts` | JSON を返すエンドポイントの応答の型（`TokenEndpointResponse` など）と、ステップが決まった応答で終えるときに投げるエラー（`TokenEndpointError` など） |

`pipeline.ts` には、ステップごとのブロックが上から並ぶ。ブロックは、ステップの関数を呼ぶ文から始まり、次のステップの関数を呼ぶ文の手前で終わる。ブロックを消せばそのステップは実行されず、ブロックの間に独自の処理を書き足せる。ハンドラーの実例は[図の箱と生成コードの対応](#図の箱と生成コードの対応)にある。

画面に共通の部品は `pages/` にある。`pages/errors.tsx` は OP のエラー画面を描く `renderErrorPage()` と、非リダイレクトの認可エラーを描く `renderAuthorizationErrorPage()` を持ち、`pages/respond.ts` は Cookie を付けて応答する `redirectWithCookies()` と `withCookies()` を持つ。

たとえば `POST /login` は `endpoints/login/page.tsx` がフォームを読んで `submitLogin()` を呼び、`{ kind: 'authenticated', cookies }` なら Cookie を付けて `/consent` へ 302、`{ kind: 'continue' }` なら次のフォームを出すために `/login` へ 302、`{ kind: 'invalid_credentials' }` ならフォームを再表示、`{ kind: 'locked_out' }` なら 429 のエラー画面、という変換だけをする。

UI を変える場所は、変えたい範囲で選ぶ。

- **ログイン方式を加える**（TOTP、パスキーなど）→ 生成されたコードは変えずに、`applyOidc` の `loginMethods` と `loginMethodViews` オプションに渡す（[ログイン方式と多要素認証](#ログイン方式と多要素認証)）
- **HTML だけ変える** → `views.tsx`（機能の画面は `features/<id>/views.tsx`）の `default*Page` を書き換えるか、`applyOidc` の `views` オプションで差し替える
- **描画の仕方を変える**（テンプレートエンジン、別に用意した UI へのリダイレクト）→ その画面の `page.tsx` の `render*Page()` と outcome を変換している箇所を書き換える。画面を返す経路はすべて `page.tsx` を通るので、`GET /login` もログイン失敗時の再表示も一緒に変わる
- **画面遷移を変える**（ログイン後の遷移先、エラー時の見せ方など）→ `page.tsx` で `redirectWithCookies()` / `withCookies()`（`pages/respond.ts`）を呼んでいる箇所。付けるべき Cookie は outcome の `cookies` にそのまま入っている
- **非リダイレクトの認可エラー（OIDC Core 1.0 §3.1.2.2）の見せ方を変える** → `pages/errors.tsx` の `renderAuthorizationErrorPage()`

フォームの `name`（`transaction_id` / `csrf_token` / `login_method` / `username` / `password`、同意の `action=approve|deny`）は `page.tsx` が `submitLogin()` などの関数へ渡す入力なので、画面を差し替えても維持する。`login_method` はログイン方式の `id` で、無ければ `password` として扱う。Cookie と `transaction_id`、`csrf_token` の照合は `login` と `consent` のステップ（`load-transaction`、`validate-csrf-token`、`reject-cross-origin-post`）が行い、画面に並べるログイン方式（google-login のボタンなら `features/google-login/login-method.ts` の `buildGoogleSignIn()`）は `describe-login-screen` のステップが表示用の値にして返し、`page.tsx` が同じ `id` のビュー（`features/google-login/views.tsx`）で描くので、`page.tsx` は返ってきた結果を描くだけでよい。

### 機能の差し込み

機能のコードは `features/<id>/` にあり、その `feature.ts` が `features/feature.ts` の `defineFeature()` で、機能が OP に足すものを宣言する。どの OP にもあるコード（`features/<id>/` の外）は、後述するパイプラインのブロックを除いて機能を import せず、`features/enabled.ts` の一覧から次のフックを読む。

| フック | 機能が足すもの |
|---|---|
| `routes` | 機能のエンドポイント。`app.ts` の `createProvider()` がどの OP にもあるエンドポイントと同じ一覧（`routes`）に入れ、フレームワークのファイルがそのパスを登録する |
| `discovery` | Discovery メタデータのメンバー。配列は OP がすでに載せている配列に足し、それ以外は置き換える |
| `context` | ステップが受け取る依存（`ProviderDependencies`）に足す値。OP が組み立てた値と同じ名前なら置き換える |
| `config` | `ProviderConfig` の既定値。`config.ts` の既定値の上に重なる |
| `token.grants` | トークンエンドポイントで答える `grant_type`。受け付ける grant と `grant_types_supported` に入る |
| `authorize.responseModes` | 機能が答える response mode。`/consent` は保存したトランザクションから、認可リクエストが求めた mode を戻す |
| `authorize.responseTypes` | 機能が `code` のほかに答える `response_type` と、それを答えるハンドラ。`validate-request` が受け付け、`response_types_supported` に入る。画面を出さない要求（`prompt=none` と同意済みの SSO）は、`issue-authorization-code` のステップが認可コードの代わりにハンドラへ渡す |
| `loginMethods` | ログイン画面に出すログイン方式。`applyOidc` の `loginMethods` オプション（既定はパスワードだけ）の後ろに並ぶ |
| `cors` | 保護されたエンドポイント（トークンエンドポイント、UserInfo エンドポイント、`cors: 'protected'` で登録したルート）の CORS に加えるヘッダー。`allowHeaders` は `Access-Control-Allow-Headers` に、`exposeHeaders` は `Access-Control-Expose-Headers` に、OP 自身のヘッダーの後ろへ機能の順に重複なく入る。どの機能も挙げなければ `Access-Control-Expose-Headers` は付けない。ディスカバリーと JWKS の CORS には入らない |

機能の設定、クライアントのメタデータ、オプション、画面の型は、機能のディレクトリから型を拡張して足す（`declare module '../../config.js'` で `ProviderConfig` と `RegisteredClient` に、`'../../app.js'` で `OidcProviderOptions` に、`'../../views.js'` で `Views` に。たとえば ciba は `features/ciba/config.ts` で `RegisteredClient` に `backchannelTokenDeliveryMode` を足す）。機能ごとの設定オブジェクト（`parConfig`、`idJagConfig` など）は `features/<id>/config.ts` にある。機能を外すと、これらはディレクトリごと消える。

エンドポイントのパイプラインの中で動く処理は、フックではなく `pipeline.ts` のブロックとして書かれている。どの機能のブロックかは、呼んでいる関数の import のパス（`features/<id>/`）で分かる。たとえば `endpoints/token/pipeline.ts` には refresh-token の 4 つのブロックがあり、`features/refresh-token/steps/` から import した関数を呼ぶ。

`generate` は、無効な機能のディレクトリを写さず、`features/enabled.ts` からその import と一覧の行を消し、パイプラインからその機能のブロックとその import を、`endpoint.ts` からその機能のステップの行とそのステップに出入りする矢印の行を取り除く。取り除いたブロックが作っていた値を後のステップが読むなら、その値は `const <name> = undefined;` として残る（どの値かはステップの `meta` の `produces` で決まる）。読む側が無くなった変数の束縛も外す。たとえば `--disable refresh-token` の `endpoints/token/pipeline.ts` は次の形になる。

```typescript
    validateTokenGrantType(params, tokenClient);

    const refreshTokenRequest = undefined;

    const validatedRequest =
      refreshTokenRequest ?? (await validateAuthorizationCodeGrant(deps, params, authenticatedClientId));
```

`--flow` の文書で外したステップについても、`endpoint.ts` からそのステップの行とそのステップに出入りする矢印の行を取り除く（[フロー文書を編集して生成する（--flow）](#フロー文書を編集して生成する--flow)を参照）。

生成した後で機能を手で外すときは、`features/enabled.ts` にあるその機能の import の行と一覧の行、`features/<id>/` に加えて、パイプラインにあるその機能のブロックと、`endpoint.ts` にあるその機能のステップの行とそのステップに出入りする矢印の行も消す。

### ログイン方式と多要素認証

`/login` で使うログイン方式は、`applyOidc` のオプション（Next.js は `_oidc-provider/provider.ts` の `options`）で選ぶ。

| オプション | 渡すもの | 渡さないとき |
|---|---|---|
| `loginMethods` | 使うログイン方式（`LoginMethod`）の配列。TOTP やパスキーなど、パスワードのほかの方式は利用者が書く | パスワードだけ |
| `loginMethodViews` | 方式ごとの画面（`LoginMethodView`） | パスワードの画面だけ |
| `loginPolicy` | 済ませた方式を受け取り、ログインを終えるか、次の方式を求めるかを返す関数 | 一つの方式でログインが終わる |

`loginPolicy` は、方式を一つ済ませるたびに呼ばれる。
ログイン済みのブラウザが `/authorize` に来たときにも呼ばれ、OP は足りない方式だけを求める。
`/device` と `/ciba` の画面もログインには `/login` を使うので、同じ方式と `loginPolicy` が働く。

TOTP とパスキーを加える手順と、多要素認証の判定の書き方は、[ログイン方式と多要素認証のガイド](https://maronnjapan.github.io/maronn-openid-connect/guides/login-methods/)にある。

### 認可トランザクションの受け渡し（Cookie + csrf_token）

`/authorize` から `/login` と `/consent` へ引き継ぐ認可トランザクションの ID は、HttpOnly Cookie と、URL とフォームの `transaction_id` で渡す。Cookie と `transaction_id` が同じリクエストだけを受け付ける。`/authorize` は ID を HttpOnly Cookie `__Host-oidc_txn`（`Secure; SameSite=Lax; Path=/; Max-Age=600`）でブラウザに渡して `/login?transaction_id=<ID>`（または `/consent?transaction_id=<ID>`）へリダイレクトする。ログイン画面と同意画面は、URL の `transaction_id` が Cookie と同じかを確かめてからトランザクションを読み、フォームに `transaction_id` と `csrf_token`（Cookie とは別の乱数）を埋め込む。`POST /login` と `POST /consent` は、まずブラウザが付ける `Sec-Fetch-Site` / `Origin` で OP 自身の画面から送られたかを確かめ（`cookies.ts` の `isSameOriginFormPost()`。Next.js は `_oidc-provider/cookies.ts`）、次に URL とフォームの `transaction_id` を Cookie と照合し、最後に `csrf_token` をトランザクションと照合する。同意の結果を返すときに Cookie は消える。

URL の ID が漏れても、同じ ID の Cookie を持たないブラウザでは、ログイン画面も同意画面も開けない（OIDC Core 1.0 §3.1.2.3 / §3.1.2.4 が実装に委ねている User-Agent の同一性の担保）。`__Host-` プレフィックスはサブドメインからの Cookie の設定（Cookie tossing）をブラウザに拒否させ、送信元チェックは Cookie と `csrf_token` の両方を握られた偽の POST でも止める。Cookie は同意の結果を返すまで残るので、ログイン画面や同意画面をリロードしても同じトランザクションのフォーム（同じ `csrf_token`）がもう一度表示される。Cookie はブラウザに 1 つなので、同じブラウザの別タブで新しい認可リクエストを始めると、先のタブのフォームは `transaction_id` が一致せず拒否される。curl などで手動で進めるときは Cookie を持ち回る（`curl -c jar.txt -b jar.txt`）。

## ステップの間に関数を差し込む（steps.config.ts）

生成された `steps.config.ts`（Next.js は `_oidc-provider/steps.config.ts`）には、エンドポイントごとに、ステップの名前が動く順に並ぶ。
名前の右の配列に関数を書くと、その関数はそのステップの直後に動く。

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

Next.js では、import のパスに拡張子を付けない（`./step-values`、`../policy`）。

1. `generate` を実行する。
2. `steps.config.ts` に関数を書く。
3. 前と同じオプションに `--update` を付けて、`generate` をもう一度実行する。呼び出しが、`pipeline.ts` と画面のファイルに入る。空だった配列に関数を書いただけでは、その関数は動かない。

- **受け取る値**：関数の引数の型は、書いた位置で決まる。その位置で使える値だけが、エディターの補完に出る。値の意味は `step-values.ts` に書いてある。
- **後の関数に渡す値**：関数が `{ tenant: 'acme' }` のようなオブジェクトを返すと、同じリクエストで後に動く関数が `results.tenant` として受け取る。何も返さなくてもよい。渡る先は `steps.config.ts` の関数だけで、スコープやユーザーの ID など、OP のステップが使う値は変わらない。その値まで変えたいときは、`pipeline.ts` などの生成されたコードを直接書き換える。書き換えたファイルは、`--update` で上書きされずに残る（[生成し直して修正を取り込む（--update）](#生成し直して修正を取り込む--update)を参照）。`results` の項目の型は `unknown` である。型を付ける書き方は、`step-values.ts` の `StepResults` に書いてある。
- **応答を返す関数**：`{ run, canRespond: true }` の形で書いた関数だけが、応答を返せる。`{ status, body }` のように `status` を持つオブジェクトを返すと、成功の応答でも、リクエストの処理はそこで終わる。JSON は `body` に、HTML などの文字列は `text` に書き、`text` のときは `headers` に `Content-Type` も書く。`status` が無ければ、後の関数に渡す値になる。`canRespond` の無い関数が `status` を持つオブジェクトを返したときと、`status` が 200 から 599 の整数でないときは、例外になる。断るつもりで返した応答が無視され、リクエストが先へ進むのを防ぐためである。`Response.json()` などで作った `Response` も返せない。
- **例外**：関数が例外を投げると、そのエンドポイントのエラーの応答になる。ただし、画面のエンドポイント、ディスカバリー、認可サーバーのメタデータ、足したルートでは、例外がフレームワークに届き、フレームワークが 500 を返す。このとき Fastify と、`NODE_ENV` が `production` でない Express では、例外のメッセージも応答に入る。
- **画面**：`/login` と `/consent` の `load-transaction` は、画面を表示するとき（GET）とフォームを受けたとき（POST）の両方で動くので、差し込んだ関数も両方で動く。`/login` の `describe-login-screen` は、ログインに失敗してフォームを出し直すときにも動く。`authenticate-user` の後の関数は、ログイン方式を一つ済ませるたびに動き、済ませた方式の `id` を `loginMethod` で受け取る。ログインを終えたときに 1 回だけ動かす関数は、`establish-session` の後に差し込む。GET と POST の両方で動くステップには、`step-values.ts` にそう書いてある。`/logout`、`/device`、`/ciba`、`/session/check` では、1 つのステップが 1 つのリクエストの処理をすべて行う。関数が動くのはその処理が終わった後で、たとえば `/device` の `submit-decision` の後では、デバイスの承認はもう保存されている。
- **Next.js の画面**：Next.js のページはステータスもヘッダーも決められないので、画面を表示するとき（`GET /login` と `GET /consent`）に関数が応答を返すと、`/login/answer` か `/consent/answer` へリダイレクトし、そこで同じ関数をもう一度動かして応答を送る。応答を返すリクエストでは、関数が 2 回動くので、2 回とも同じ応答を返すように書く。ログインに失敗したときも、`describe-login-screen` の後の関数は、フォームを受けたときと画面を出し直すときの 2 回動く。
- **ルート**：`routes` に、パス、HTTP メソッド（`GET` と `POST`）、応答を返す関数を書く。OP が使うパスは選べない。`/par` のようなエンドポイントのパスは、その機能を無効にしていても選べない。パスと HTTP メソッドは、生成したときの値で決まる。Next.js では、`routes` からルートを消したら、前の生成のファイルとして表示される `route.ts` も消す。残すと、ビルドが失敗するか、消したはずのパスが 500 を返す。
- **差し込めない位置**：最後に応答を返すステップの後には差し込めない。
- **それまでの処理**：応答を返しても、それより前のステップが保存したものは残る。たとえば `/login` の `hand-off-to-consent` の後で断っても、ログインは済んだことになっているので、ユーザーが `/consent` を開けば認可コードまで進める。断る関数は、保存するステップより前に置く。`/login` なら `authenticate-user` の後である。
- **OP の Cookie**：関数が応答を返すと、OP が付けるはずだった Cookie は付かない。`/logout` でログアウトが済んだ後に応答を返すと、クライアントにログアウトを知らせる処理（`check_session_iframe` とフロントチャネルログアウト）も動かない。関数の応答の `headers` には、`Set-Cookie` を 1 つ書ける。
- **動かない場合**：途中のステップが応答すると、そのステップの直後から先の関数は動かない。`/token` では、`client_credentials` などの grant のとき、`dispatch-client-credentials` などが応答する。`/authorize` では、`prompt=none` のとき `authenticate-silently` が、使えるセッションがあるとき `reuse-session` が応答する。ログイン済みのユーザーのリクエストも確かめる関数は、`authenticate-silently` より前に置く。
- **信頼する範囲**：関数は OP と同じプロセスで動く。クライアント認証より前の位置に置いた関数は、認証していないリクエストでも動く。
- **パッケージ**：関数が使うパッケージは、利用者がインストールする。CLI はインストールせず、`steps.config.ts` が import するファイルも読み込まない。

一度書き換えた `steps.config.ts` は、`--update` でも `--force` でも上書きされない。
CLI の更新や機能の切り替えでステップが増減したときは、足す行と消す行が最後に表示される。
次の場合は、何も書き込まずにエラーで止まる。

- 無くなったステップに関数が残っている。
- 関数を呼ぶファイル（`pipeline.ts` など）や、関数の応答を送る画面のファイルが書き換えられていて、`--update` では要るコードを足せない。
- ステップの一覧、配列、ルートを、`export default defineSteps({ ... })` に直接書いていない。import したもの（`[...list]`、`{ ...tokenSteps }` など）は、CLI が import 先を読まないので、中身が分からない。条件で選ぶもの（`条件 ? [denyClosed] : []` など）は、生成のときに条件が成り立たないと呼び出しが入らず、OP を動かすときに成り立っても呼ばれない。配列には関数を条件なしで並べ、条件は関数の中で調べる。

書き換えた `steps.config.ts` を読むには Node.js 22.13 以上が要る。

## フロー図とフロー文書（graph / --flow）

`maronn-oidc graph` は、生成される OP を箱と矢印の図にする。`generate` と同じ機能フラグを受け取るが、コードは生成しない。既定では箱がエンドポイント、矢印はエンドポイントの間でコードやトークンが渡る向き。`--detail steps` を付けると、各エンドポイントの中を、生成コードの export 関数 1 つにつき箱 1 つで描く。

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

既定の機能構成では、エンドポイントの図は次のようになる。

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

`--detail steps` の箱は、生成コードの export 関数（ステップ 1 つにつき `steps/<step-id>.ts` の関数 1 つ）と 1 対 1 で対応する。箱にはステップの名前（`meta` の `label`）、関数名、根拠になる仕様の節が書かれる。たとえば `endpoints/token/pipeline.ts` でステップを呼ぶ関数は次の形になる。

```typescript
async function token(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    const { params, authorization } = parseTokenRequest(await tokenRequestOf(request));

    const { tokenClient, authenticatedClientId } = await authenticateTokenClient(deps, params, authorization, mutualTls);

    // ...（grant の検証、鍵の選択、subject の解決、トークンの発行と保存）

    const tokenResponse = buildTokenResponse(deps, { accessToken, idToken, refreshToken, validatedRequest, binding: tokenBinding });

    return respondToken(tokenResponse);
  } catch (error) {
    return respondTokenError(error);
  }
}
```

画面のエンドポイント以外（`/authorize`、`/token`、`/userinfo`、`/introspect`、`/revoke`、Discovery、JWKS、RFC 8414 のメタデータ、追加の `/par`、`/register`、`/device_authorization`、`/backchannel_authentication`）は、この「関数を順に呼ぶ」形で生成され、`--flow` でステップを並べ替えられる。画面のエンドポイント（`/login`、`/login/google`、`/consent`、`/device`、`/ciba`、`/logout`、`/session/check`）も箱ごとに関数を持つが、GET と POST の流れが順番を決めているため、入口の関数（`prepareLogin()` / `submitLogin()` など。`device`、`ciba`、`logout` は `page.tsx` の、`/session/check` は `page.ts` のハンドラー）がそれらを決まった順で呼ぶ。

### フロー文書を編集して生成する（--flow）

`--format json` が書く**フロー文書**には、エンドポイントとステップの一覧、各ステップが読む値と作る値（`consumes` / `produces`）、消せるかどうか（`removable`）、そして描いたときの `features` / `scopes` / `db` が入る。この文書を編集して `--flow` に渡すと、`generate` と `setup` はコマンドラインの機能フラグの代わりに文書の内容で生成する。

```bash
maronn-oidc graph --format json -o op-flow.json
# op-flow.json を編集する（例: /token の steps から issue-id-token を外す）
maronn-oidc generate hono --flow op-flow.json -o ./oidc-provider
```

文書で変えられるのは次の 4 つ。

- **ステップを消す**：`removable: true` のステップ（`/token` の `resolve-acr-amr`、`issue-id-token`、`revoke-rotated-refresh-token`、`/authorize` の `verify-id-token-hint`、`authenticate-silently`、`reuse-session`）を `steps` から外す。消したステップが作っていた値を後のステップが読む場合、生成コードはその値を既定値（ID Token や acr なら `undefined`）で補う。消したステップのファイルは、ほかのファイルが import していなければ出力しない。`/authorize` の `issue-authorization-code` は、それを呼ぶ `authenticate-silently` と `reuse-session` の両方と一緒なら消せる
- **ステップを並べ替える**：値のやり取りが無いステップ同士は順番を変えられる。値を作るステップより前にそれを読むステップを置く、`after` / `before` の制約に反する、応答するステップ（`kind` が `respond` のステップ）より後にステップを置く、といった並びはエラーになる。応答した後のステップは実行されないためである。失敗の応答を返すステップ（`respond-error`）と、ほかのステップが呼ぶステップ（`/authorize` の `issue-authorization-code`）は、どこに置いても実行されるかどうかが変わらないので、この検査の対象にしない
- **エンドポイントを並べ替える**：`endpoints` の順番は図の並びとしてマニフェストの `endpointOrder` に記録される。生成コードがエンドポイントをマウントする順番は変わらない
- **機能を切り替える**：`features` の値を変え、その機能が持つエンドポイント（`endpoints`）とステップ（`steps`）を同じ文書で足すか外す。どちらかだけを変えた文書はエラーで止まるので、`maronn-oidc graph --enable <id>`（または `--disable <id>`）`--format json` で文書を描き直すのが確実である。`scopes` と `db` は値を変えるだけでよい

次の変更はエラーで止まり、何も書き込まない。

- `removable: false` のステップを消す（上の `issue-authorization-code` を除く）。そのうち `feature` が付いたステップは、`features` のその機能を false にし、機能のステップとエンドポイントも文書から外す
- 画面のエンドポイント（`login` / `login-google` / `consent` / `device` / `ciba` / `logout` / `check-session`）のステップ列を変える
- 必須のエンドポイント（`authorize` / `token` など）を外す。機能で増えたエンドポイント（`introspection` など）は、`features` のその機能を false にし、エンドポイントとステップも文書から外す
- `--flow` と `--enable` / `--disable` / `--scope` / `--db` を同時に指定する。文書が機能構成を持っているため

並べ替えたステップは、どのフレームワークの生成コードにも反映される。どのフレームワークでも `pipeline.ts` のブロックが、文書の並びになり、文書から外したステップのブロックは消える。

フロー文書は、図を UI 上で編集して（箱をドラッグ&ドロップで並べ替えて）生成する、という使い方のための入出力である。CLI だけで使うときは、`graph --format json` の出力を手で編集する。

## 地図と関数カタログ（explain）

`maronn-oidc explain` は、生成される OP を CLI のコマンドから core の関数までたどる。`graph` が描く箱（エンドポイントとステップ）の下には、ステップの関数が呼ぶ関数、その関数が呼ぶ関数、と続く層がある。explain はそれぞれの役割（`comments.json` にある言葉の 1 行目）、根拠になる仕様の節、投げるエラーを表示し、逆に、ある関数がどのステップ・エンドポイント・機能から使われているかも引く。

```bash
# コマンド、フレームワーク、この構成のエンドポイント、機能の一覧
maronn-oidc explain

# /token のステップの一覧（kind、関数名、仕様の節、読む値と作る値、呼ぶ関数）
maronn-oidc explain token

# ステップの関数から core まで、呼び出しの木を 3 段（既定は 2 段）
maronn-oidc explain token/authenticate-client --depth 3

# Next.js の生成物のステップの関数（_oidc-provider/ の下。Hono の生成物と同じ内容）から、同じ木を表示する
maronn-oidc explain nextjs token/authenticate-client

# 関数 1 つ: 役割、呼ぶ関数、--callers で呼び元とそれを使うステップ・エンドポイント・--enable
maronn-oidc explain fn verifyClientSecret --callers

# 同名の関数が複数の root にあるときは <root>:<name>（root は core / experimental / google-login / hono / nextjs）
maronn-oidc explain fn hono:issueImplicitTokens

# UI 向けの JSON（地図）
maronn-oidc explain hono --format json -o map.json
```

`--enable` / `--disable` / `--scope` / `--db` / `--flow` は `graph` と同じで、その構成のエンドポイントとステップだけを対象にする。`explain fn` が表示する呼び先と実装も、その構成で生成されるものだけになる。無効な機能、`--db` で選んでいない保存先、ほかのフレームワークのファイルにある関数を名指したときは、その関数が生成される構成で表示する。`explain fn` の呼び元だけは構成に関わらず全機能を対象にし、機能のステップには `--enable <id>` を添える。`--callers` を付けると、`--format json` の出力にも呼び元が `callers` として入る。store や resolver のメソッドを通して呼ばれる関数では、そのメソッドと実装の ID が並ぶ。

core の関数は `verifyClientSecret()  core client-auth.ts:368` のように、core の中のファイルと行で示される。生成物の `core/client-auth.ts`（Next.js は `_oidc-provider/core/client-auth.ts`）の同じ行である。生成物の直下にも同じ名前の `client-auth.ts` があるので、`core/` の下を開く。

### 関数カタログ

explain が表示する関数の情報は**関数カタログ**（`templates/graph.json`）から来る。CLI のビルド（`pnpm run build`）が `packages/experimental`、`packages/google-login` の `src` と、`apps/hono/src/oidc-provider`（core を含む）、`apps/hono/src/web`、`apps/nextjs/src/app` の関数宣言を読んで書き出す。カタログには次のものが入る。

- **関数**：名前と所在（root、ファイル、行）、kind、`comments.json` にある関数の言葉の 1 行目（要約）と残りの本文、`@spec`、`@throws` と本体が `new` するエラー、本体が呼ぶ関数（`calls`）、本体が呼ぶインターフェースのメンバー（`members`）、呼び元（`calledBy`）
- **インターフェースのメンバー**：`AccessTokenStorage.set` のような、store や resolver のメソッド。実装ごとに、ファイル、開始行と終了行、実装が呼ぶ関数を持つ

呼び出しと実装は、非公開のパッケージ `packages/code-graph` が TypeScript のコンパイラーで調べる。関数の名前を文字列で探さず、AST と型で調べるので、`...accessTokenRecordOf(binding)` のような呼び出しも、store のメソッドの呼び出しもカタログに入る。画面の部品（`<Layout>` など）を描くコードは、その部品の関数の呼び出しとして入る。引数や戻り値として渡す関数も `calls` に入る。kind、仕様の節、投げるエラーは、`src/extract/functions.ts` が文字列として読む。

CLI で `packages/code-graph` を使うのは、ビルドのスクリプト `scripts/collect.mjs` だけである。公開するパッケージは書き出した JSON を読むだけなので、利用者の環境に TypeScript のコンパイラーは要らない。

explain は、呼び出しの木に store や resolver のメソッドも並べ、`⇒` の行に実装の場所を出す。出すのは `--db` で選んだ保存先の実装で、付けなければメモリーの実装になる。

```bash
maronn-oidc explain token/persist-access-token --db sql
```

フロー文書（`graph --format json`）の `functionId` はステップの関数の ID である。ステップのファイルがほかのファイルの関数を再エクスポートしているときは、関数を宣言しているファイルの ID になる。`calls` と `members` は、その関数が呼ぶ関数とメンバーの ID である。どちらもカタログから取るので、ステップの `meta` や機能の `contribute()` に呼び出し先は書かない。

カタログは関数の中の処理の流れ（分岐、`return` と `throw`）を持たない。
地図（`apps/map`）は、ビルド時に非公開のパッケージ `packages/map-analysis` が関数とエンドポイントの処理を木に読み、resolver や store のメソッドの呼び出しを、`comments.json` にあるそのインターフェースのメンバーの言葉で説明する。
呼び先を調べる処理は、カタログと同じ `packages/code-graph` である。

### ステップの範囲

`generate` は、無効な機能のステップを消すときも、`--flow` で並べ替えるときも、`steps.config.ts` の関数の呼び出しを足すときも、`pipeline.ts` をステップの範囲で切り分ける。
範囲は `packages/code-graph/src/steps.ts` がコードから決め、CLI のビルドが `templates/steps.json` に書く。
`pipeline.ts` に、範囲を示すコメントは書かない。

- ステップの関数を呼ぶ文から始まり、次のステップの関数を呼ぶ文の手前で終わる
- `if` や `catch` の中で呼ぶステップは、その中に別の範囲を持つ
- ステップの関数は、`steps/` のファイルが `step({ id, function, ... })` で名指す関数である。機能のステップかどうかは、import のパス（`features/<id>/`）で決まる

`apps/` の `pipeline.ts` は、1 つの文で 2 つのステップの関数を呼ばず、ステップの文をほかの文と同じ行に書かない。ステップの範囲で宣言した値を後の文が読むなら、そのステップの `produces` に入れる。無効な機能のステップを消すとき、`generate` は `produces` にある値だけを `undefined` にして残すからである。どれも `pnpm run lint` が検査する（`.github/scripts/lint-import-boundaries.mjs`）。

カタログと範囲は、リポジトリの中でもビルドしたものを読む。`apps/` のコードを変えたら、`pnpm run build` を実行してから CLI を動かす。ビルドした後に `pipeline.ts`、またはそこから呼ぶステップの ID や関数の名前を変えていると、`generate` はビルドを求めるエラーを出して止まる。

### 関数コメントの規約

雛形の元になるコード（`apps/hono/src`、`apps/nextjs/src`、`packages/experimental/src`、`packages/google-login/src`。テストを除く）には、説明のコメントを書かない。カタログと地図が読む言葉は、リポジトリの直下の `comments.json` に書く。置き場所は `extract.json` の `comments` が決める。

`comments.json` は 1 つの配列で、コメント 1 つが要素 1 つになる。要素は、ID（`id`）と、言語ごとの言葉（日本語は `ja`、英語は `en`）を持つ。言葉は、1 行なら文字列で、2 行以上なら行の配列で書く。

```json
[
  {
    "id": "core:crypto-utils.ts#ecSigningCurveOf",
    "ja": [
      "`alg` が ES256、ES384、ES512 なら、その署名に使う曲線の名前を返し、ほかの alg なら `undefined` を返す。",
      "",
      "@spec RFC 7518 §3.4"
    ]
  },
  {
    "id": "token.authenticate-client.1",
    "ja": "提示された認証情報と、実際に使われた認証方式を読み取る。"
  }
]
```

- 関数、インターフェースのメンバー、エンドポイントの要素は、宣言の場所を ID にする。関数は `ルート:ファイル#関数名`、メンバーは `ルート:ファイル#型名.メンバー名`、エンドポイントは `ルート:ファイル#endpoint`（`defineEndpoint` を入れた定数の名前）である。ルートは `extract.json` の `libraries` と `sources` の名前で、core のファイルは `core` で名指す。言葉は、JSDoc に書いていた文章とタグである
- 文の説明の要素は、英数字、ドット、ハイフンでできた ID を持ち、言葉を 1 行で書く。コードでは、その文の上の行に `// [^ID]` とだけ書く。ID は、リポジトリの中で重ならないようにする

コードに書いてよいコメントは、この `// [^ID]` の目印と、ツールが読む指示（`// eslint-disable-next-line`、`// @ts-expect-error`、JSX の pragma、バンドラーの magic comment）だけである。

Next.js の `app/_oidc-provider/` のファイルの関数は、自分の ID の要素が無ければ、Hono の同じパスのファイルにある、同じ名前の関数の要素を使う（`extract.json` の `twins`）。二つのツリーは同じ内容のファイルを持つので、言葉を二重に持たないためである。同じ文には、同じ ID の目印を付ける。

カタログと地図は、言葉を 1 つの言語で読む（`src/extract/comments.ts` の `languageOf`）。既定は日本語で、環境変数 `COMMENTS_LANG` に `en` を渡すと英語で読む。読む言語の言葉が無い要素は、書いてある言語の言葉で読む。CLI のビルドは、そのときの言語でカタログを `templates/` に焼く。

地図のビルドは、`// [^ID]` の行をその説明に置き換えたコードを読む（`src/extract/comments.ts` の `withNotes`）。置き換えは行を増やさないので、地図の行番号、差分の行、テストの到達の行は、ファイルの行のままである。生成するコードと、パッケージに入れる雛形（`templates/`）からは、目印の行を取り除く（`withoutNoteMarkers`）。生成されたコードに、`comments.json` は付かない。

`pnpm run lint` が次のことを検査する。どちらの検査も CLI のビルドした結果を読むので、`pnpm run build` の後に実行する。

- コードに上の 2 種のほかのコメントが無いこと、目印の ID の要素が `comments.json` にあること、どの目印も名指さない説明の要素が無いこと、関数の要素の ID が、ソースファイルと、そのファイルが宣言している名前を名指していること、同じ ID の要素が二つ無いこと、Hono の要素と同じ言葉の Next.js の要素が無いこと（`.github/scripts/lint-comments.mjs`、規則は `src/extract/comments-lint.ts`）
- 関数の言葉が次の形であること（`.github/scripts/lint-function-docs.mjs`）

`node .github/scripts/lint-comments.mjs --missing en` は、英語の言葉が無い要素の ID を一覧にする。

関数の言葉は次の形で書く。

- 行頭の `function` 宣言にはすべて（export しない関数、Next.js の Route Handler、React コンポーネントを含む）、要素を書く。言葉の 1 行目には、その関数の振る舞い（何を受け取り、何を返し、何を書き換え、どんなときに失敗するか）を 1 文で書く。使われる場所や実装の手順は書かない。ステップの番号（「ステップ 3:」）も書かない。順番はステップの meta にあり、同じ関数が複数のパイプラインから呼ばれる
- resolver や store のインターフェースのメンバーにも、振る舞いを 1 文で書いた要素を書く。地図は関数の中の `consentResolver.recordConsent()` のような呼び出しを、このメンバーの言葉で説明する
- エンドポイントの `endpoint.ts` では、`ルート:ファイル#endpoint` の要素の 1 段落目に、エンドポイントの振る舞いを書く。`graph --format json` のエンドポイントの `summary` になり、地図の見出しの下に出る
- 仕様の節は `@spec OIDC Core 1.0 §9` のタグに書く。本文の文章の中で触れるのはよいが、仕様だけの行は書かない。タグが無ければ、本文に現れる参照を拾う
- kind（parse / resolve / validate / decide / dispatch / issue / persist / transform / respond）は関数名の動詞から決まる。合わないときだけ `@kind resolve` のように書く
- `@throws {TokenError} invalid_client` はこれまでどおり。本体の `new TokenError(TokenErrorCode.InvalidClient, …)` も拾う
- 関数は `function` 宣言で書く。アロー関数を入れた `export const` は読まない

### 地図（Provider Map）

同じ地図を、ブラウザでクリックしながらたどるページが `apps/map` にある（React + Vite。Cloudflare Workers に静的アセットとして置く）。
`pnpm run build:map` が CLI と非公開のパッケージ `packages/map-analysis` をビルドし、4 フレームワークについて全機能オンの `explain --format json` を読んでから、関数とエンドポイントの処理を TypeScript のコンパイラで処理の流れの木に読む。
出力は、木を含まない索引の `apps/map/public/data/map.json` と、フレーム一つ分の木を持つ `apps/map/public/data/functions/<hash>.json`（PR の地図では変更前の木と差分も）である。
ページでは、機能を切り替えるとその構成の `generate` のコマンドラインが出来、エンドポイントの処理を字下げした一行ずつの自然言語のアウトラインで読む。
呼び出しはその場で開けるので、エンドポイントから何段下の関数まででも一つの画面でたどれる。
分岐ごとに進む側を選ぶと、その道筋で通らない行が灰色になり（行は消えない）、`/token` の「refresh_token グラントを検証する」のような、よく使う選択も並ぶ。
アウトラインの横には、図が見せているフレーム一つ分の流れの図を置く。
関数のページは、その関数を根にして同じように処理をたどり、その関数を使うエンドポイントのステップと、その関数を呼ぶ関数を並べる。
PR ごとのプレビューとデプロイは [apps/map/README.md](../../apps/map/README.md) を参照。

## Next.js の生成物

Next.js では、`apps/nextjs/src/app/` の App Router のコードを `--output`（例: `./src/app`）へ写す。Next.js はファイルの置き場所でルートを決めるので、エンドポイントごとに `route.ts` か `page.tsx` がある。その中身は、`_oidc-provider/` のエンドポイントを `_oidc-provider/nextjs.ts` の `routeHandlers()` か `pageComponent()` に渡す数行だけである。`/token` の挙動を知りたければ、`_oidc-provider/endpoints/token/pipeline.ts` を上から読めばよい。

```typescript
// token/route.ts
export const { POST, OPTIONS } = routeHandlers(tokenRoute);
```

Next.js を import するのは、`_oidc-provider/` の中では `nextjs.ts` だけである。エンドポイントの処理（`pipeline.ts`、`endpoint.ts`）、CORS と 405 の処理（`endpoints/serve.ts`、`cors.ts`）、ステップとその下の関数（`endpoints/`、`features/<id>/` と、`config.ts`、`store.ts`、`resolvers.ts` など）は、Hono の生成物の同じ相対パスのファイルと同じ内容である。内容が Hono の生成物と違うのは、設定を環境変数から読む `provider.ts` と `app.ts`、`edge.ts`、画面を React か HTML の文字列で作る `pages.tsx`、`pages.ts`、`screens.ts`、`pages/`、ログイン方式の画面の型とフォーム（`endpoints/login/` の `login-method-view.ts` と `login-method-form.tsx`）、機能の登録（`features/feature.ts`、`features/enabled.ts`、`features/<id>/feature.ts`）、`db/` の接続である。

React を使うほかのフレームワークへ移すときは、`nextjs.ts` をそのフレームワークのファイルに書き直し、`route.ts` と `page.tsx` があったパスを登録する。

- `route.ts` のパスでは、`handle.ts` の `handleRequest(tokenRoute, request)` を呼び、返った値（`ProviderResponse`）を送る。
- `/login` と `/consent` では `handlePage(loginPage, request, Script)` を呼び、返った `screen` を描画する。`status` をそのまま返し、`Cache-Control: no-store` を付ける。`status` が 404 のときは `screen` が無いので、`login/not-found.tsx` の画面を返す。307 のときも `screen` が無いので、`redirectTo` へリダイレクトする。
- `/oidc-error` では、クエリの `error` と `error_description` を `error-view.tsx` の `ErrorView` に渡して描画する。エンドポイントは、クライアントへ返せないエラーのときに、ブラウザをこのパスへリダイレクトする。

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
│   ├── steps.config.ts / step-values.ts  # Hono の生成物の同名のファイルと同じ役割
│   ├── shared.ts                   # shared()：モジュール層をまたいで、プロセスに 1 つの値を持つ
│   ├── endpoints/<name>/           # どの OP にもあるエンドポイント。ステップを順に呼ぶ pipeline.ts、meta の endpoint.ts、マッパー（request.ts）、steps/。画面のあるものは pages.tsx（authorize は pages.ts）
│   ├── endpoints/serve.ts          # CORS、405、署名鍵を使えないときの 503
│   ├── endpoints/handler.ts        # ハンドラーが受け取る値の型と、ステップが返すレスポンスの記述を ProviderResponse にする toResponse()
│   ├── features/feature.ts         # 機能が使うフックの型と defineFeature()
│   ├── features/enabled.ts         # 有効な機能の一覧（CLI が書く）
│   ├── features/<id>/              # 機能のコード。登録（feature.ts）、設定（config.ts）、ストア（store.ts）、ステップ（steps/）、機能のエンドポイント（endpoints/<name>/）
│   ├── pages/                      # React のページを描く renderPage()（react-page.tsx）、画面の HTML（html.ts）、エラーページへのリダイレクト（error-redirect.ts）、Cookie を付けたリダイレクト（respond.ts）、認可レスポンス（authorization-response.ts）
│   ├── error-view.tsx              # エラー画面の共通レイアウト（oidc-error、not-found、error の各画面が使う）
│   └── db/                         # データの読み書き。--db 無しはメモリ（instance.ts は --db sql / kv のときだけ生成する）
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
├── (oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts  # GET /.well-known/oauth-authorization-server（oauth-authorization-server-metadata 有効時）
├── (par)/par/route.ts              # POST /par（par 有効時）
├── (dynamic-client-registration)/register/route.ts  # POST /register（dynamic-client-registration 有効時）
└── .maronn-openid-connect.json
```

生成物に `layout.tsx` は含まれないので、プロジェクトのルートレイアウトがそのまま使われる。

`tsc` で生成物を型検査するときは、`tsconfig.json` の `include` に `.well-known` のディレクトリを名指しする（出力先が `./src/app` なら `"src/app/.well-known/**/*.ts"`）。TypeScript の `**` はドットで始まるディレクトリに入らないので、`src/**/*.ts` だけでは discovery と JWKS の Route Handler が型検査から漏れる。`apps/nextjs` と `samples/nextjs-vercel` はこの設定を持つ。

Next.js の生成物でも、画面はブラウザにも中間のキャッシュにも保存させない。Route Handler が返す画面（device、CIBA、RP-Initiated Logout とそのエラー）は、`_oidc-provider/pages/html.ts` の `htmlResponse()` が `Cache-Control: no-store` を付ける（`headers` を渡せば上書きできる）。ログイン、同意、`oidc-error` の各ページは React のページなので、ページからはレスポンスヘッダーを設定できない。Next.js が動的に描くページに `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` を付けるので、そのままでも保存はされない。ほかの画面と同じ `no-store` を明示するには、プロジェクトの `next.config.mjs` の `headers()` で指定する。Next.js は、ここで指定した `Cache-Control` を動的なページに付ける値より優先する。`apps/nextjs` と `samples/nextjs-vercel` はこの設定を持つ。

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

### 機能のルートグループとブロック

機能のエンドポイントは、機能 ID を名前にしたルートグループ `(<feature-id>)/` に入る。ルートグループの名前は URL に現れないので、`(introspection)/introspect/route.ts` は `POST /introspect` に、`(google-login)/login/google/route.ts` は `POST /login/google` になる。実験的機能と拡張機能のルートグループは `(par)`、`(device-authorization-grant)`、`(ciba)`、`(rp-initiated-logout)`、`(session-management)`、`(dynamic-client-registration)`、`(google-login)` で、`generate` は有効な機能のルートグループと `_oidc-provider/features/<id>/` だけを写す。

機能がどの OP にもある処理に入る方法は 2 つある。1 つは `_oidc-provider/features/feature.ts` のフックで、`discovery`、`config`、`context`（組み立てた依存の置き換え。`clientResolver` など）、`token.grants`、`authorize.responseModes`、`authorize.responseTypes`（`code` のほかに答える `response_type` の名前）、`loginMethods`、`loginMethodViews`、`cors`（クライアントが直接呼ぶエンドポイントの CORS に加えるヘッダー）がある。機能のエンドポイントはルートグループの `route.ts` が登録するので、Hono の生成物の `routes` に当たるフックは無い。もう 1 つは、エンドポイントの `pipeline.ts` のブロックである。ブロックは、ステップの関数を呼ぶ文から、次のステップの関数を呼ぶ文の手前までで、機能のブロックは `_oidc-provider/features/<id>/steps/` から import した関数を呼ぶ。`pipeline.ts` と、ステップ ID の並びと矢印を持つ隣の `endpoint.ts` は、Hono の生成物の同じファイルと同じ内容である。各ステップが読む値と作る値（`consumes` / `produces`）は、ステップのファイルの `meta` にある。

`generate` は、無効な機能のブロックとその import を `pipeline.ts` から取り除き、そのブロックが作っていた値を後のブロックが読むなら、ステップの `produces` から決めた名前で `const <name> = undefined;` を残す。取り除いたブロックだけが読んでいた引数（`responseHeaders` など）は、ブロックを持つ関数の引数と、それを渡していたハンドラーの呼び出しから消す。`endpoint.ts` からも、無効な機能のステップの行を消す。生成した後で機能を手で外すときは、`_oidc-provider/features/enabled.ts` にあるその機能の import の行と一覧の行、`_oidc-provider/features/<id>/`、ルートグループ `(<id>)/` に加えて、`pipeline.ts` にあるその機能のブロックも消す。

### 画面とエラーの表し方

各 `route.ts` は、`routeHandlers()` が返す関数を `GET` / `POST` / `OPTIONS` などの名前で export する。ログイン画面と同意画面は React で描くので、見た目は `_oidc-provider/endpoints/login/pages.tsx` と `_oidc-provider/endpoints/consent/pages.tsx` を書き換える。フォームを受けるのは Route Handler（`login/submit/route.ts` と `consent/decision/route.ts`）で、判断は同じディレクトリの `pipeline.ts` が呼ぶステップにある。Server Action ではなく Route Handler にしているのは、Cookie を付けたリダイレクトと、`form_post` の認可レスポンス（HTML のページ）を返すためである。device / CIBA / RP-Initiated Logout の画面は、表示と同時に Cookie を発行し、403 や 429 などのステータスを返す必要がある。Server Component はどちらもできないため、これらは HTML を返す Route Handler（描画は `_oidc-provider/features/<id>/endpoints/<name>/screens.ts`）として生成する。機能の設定は `_oidc-provider/features/<id>/config.ts` にある（例: PAR の `parConfig`、Token Exchange の `tokenExchangeConfig`、JARM の `jarmConfig`）。

OP がブラウザを止める場面は、Next.js の機能で表す。

- 進行中の認可リクエストが無い（トランザクション Cookie が無い、URL の `transaction_id` が Cookie と違う、または Cookie が指すトランザクションが不明か、完了済みか、期限切れ）: ページが `notFound()` を呼び、隣の `not-found.tsx` を HTTP 404 で表示する。フォームを受ける Route Handler（`login/submit/route.ts` と `consent/decision/route.ts`）は、`oidc-error/page.tsx` へ 303 で送る。どちらの場合も、利用者はクライアントからやり直すしかない
- クライアントへ返してはいけないエラー（OIDC Core 1.0 §3.1.2.2。未登録の `redirect_uri`、CSRF トークンの不一致、ログイン試行回数の上限、判断を含まない同意の POST、Google ログインのコールバックの失敗など）: `redirect()` で `oidc-error/page.tsx` へ送る。Route Handler からは 303 でリダイレクトする
- 想定外の例外（ストアの障害など）: `error.tsx`（error boundary）が表示する。本番の Next.js はエラーメッセージをブラウザへ渡さないので、画面にはサーバーログと突き合わせられる `digest` だけを出す
- 署名鍵を読み込めない: どのエンドポイントも、ステップを呼ぶ前に止まる。Route Handler は 503 の `server_error`（`endpoints/serve.ts`。Hono の生成物と同じ本文）で応答し、ログインと同意のページは `ErrorView` のエラー画面を描く（ページは HTTP のステータスを選べない）

これらの画面はどれも `_oidc-provider/error-view.tsx` の `ErrorView` で描くので、見た目はそこを書き換えれば揃って変わる。device / CIBA / RP-Initiated Logout の画面のエラーは、ステータスコード（403 / 429 など）を保つため、画面と同じく `_oidc-provider/pages/html.ts` の HTML で返す。

### モジュール層をまたぐ値（shared()）

Next.js は、モジュールをモジュール層（Route Handler、ページ、`instrumentation.ts`）ごとに読み込む。モジュールの先頭で作った値は層ごとに別のものになるので、`instrumentation.ts` で書き換えた設定が Route Handler に届かない。そのため、機能の設定（`_oidc-provider/features/<id>/config.ts` の `parConfig` など）は `_oidc-provider/shared.ts` の `shared()` で作り、名前ごとに `globalThis` に 1 つだけ持つ（`shared.ts` と `config.ts` は Hono の生成物と同じ内容なので、Hono の生成物でも同じ置き方になる）。層をまたいで同じものを使う必要がある署名鍵（`provider.ts`）、メモリ上の `db/`（`db/database.ts`）、`--db kv` の `instance.ts` が開くストア、実験的機能のストア（`_oidc-provider/features/<id>/store.ts`）も `globalThis` に置いている。

### クライアントとユーザーの登録（instrumentation.ts）

Next.js の生成物は、クライアントもユーザーも `_oidc-provider/db/` から読み、クライアントを環境変数からは読まない。生成した直後は、クライアントもユーザーも登録されていない。Next.js はサーバーのインスタンスが起動するとき、リクエストを処理する前に `instrumentation.ts` の `register()` を 1 回呼ぶので、そこで `_oidc-provider/db` の `registerClient()` と `registerUser()` を呼ぶ。`instrumentation.ts` は `app/` の外（`src/app` に生成したなら `src/instrumentation.ts`）に置くファイルで、CLI は生成しない。

```typescript
// src/instrumentation.ts
export async function register(): Promise<void> {
  // register() は Edge ランタイムでも呼ばれるので、Node.js のときだけ db を読み込む
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { createDatabase, registerClient, registerUser } = await import('./app/_oidc-provider/db');
  const db = createDatabase();
  await registerClient(db, {
    clientId: 'my-client',
    clientSecret: '...',
    redirectUris: ['https://client.example.com/callback'],
    grantTypes: ['authorization_code', 'refresh_token'],
    tokenEndpointAuthMethods: ['client_secret_basic'],
  });
  await registerUser(db, { sub: 'alice', email: 'alice@example.com', email_verified: true, password: '...' });
}
```

開発用のユーザー（testuser と otheruser、パスワードはどちらも `password`）で試すなら、`_oidc-provider/development` の `registerDevelopmentUsers(db)` を呼ぶ。本リポジトリの `apps/nextjs` と `samples/nextjs-vercel` は、`src/instrumentation.ts` からクライアントと開発用のユーザーを登録している。

### データの保存先（_oidc-provider/db/）

`--db` を付けなければ、データは `_oidc-provider/db/` のメモリ（`globalThis` の Map）に入る。プロセスを再起動すると消え、Vercel のように複数のインスタンスで動かすと、インスタンスの間で共有されない。`--db kv` の `_oidc-provider/db/instance.ts` は生成したままで動き、`UPSTASH_REDIS_REST_URL` と `UPSTASH_REDIS_REST_TOKEN` があれば Upstash Redis（Vercel Marketplace の Redis）を REST API で使い、無ければ Node.js 組み込みの node:sqlite の 1 テーブル（`OIDC_SQLITE_PATH`、既定は `.data/oidc.sqlite`。Node.js 22.13 以上）を使う。Vercel の上（`VERCEL` が設定されている）で Upstash の変数が無ければ、ファイルに書く代わりに最初の読み書きでエラーになる。`--db sql` の `instance.ts` は、ほかのフレームワークと同じく利用者が書く（[DB に保存する（--db）](#db-に保存する--db)を参照）。

`--flow` でステップを並べ替えた文書は、Next.js でも `pipeline.ts` のブロックの並びに反映される（[フロー文書を編集して生成する（--flow）](#フロー文書を編集して生成する--flow)を参照）。

### 環境変数

設定は環境変数から読む。

| 環境変数 | 用途 |
|---|---|
| `OIDC_ISSUER` | issuer。OP 自身の URL はすべてこれを基準に組み立てる（未指定なら `ISSUER`、どちらも無ければ `http://localhost:3000`） |
| `OIDC_SIGNING_KEY_ID` | 起動時に生成する署名鍵の `kid`（既定は `nextjs-rs256-key`） |
| `OIDC_CORS_ORIGINS` | トークンエンドポイントなどをブラウザから呼べるオリジン（既定は issuer） |
| `OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW` | `1` で `allowNonPkceAuthorizationCodeFlow` を有効にし、confidential client の PKCE を任意にする（`pkce` 有効時。`_oidc-provider/features/pkce/feature.ts`） |
| `OIDC_ALLOW_UNSIGNED_REQUEST_OBJECT` | `1` で署名の無い Request Object を受け付ける（`request-object` 有効時。`_oidc-provider/features/request-object/feature.ts`） |
| `OIDC_REQUIRE_OPENID_SCOPE` | `1` で `requireOpenIdScope` を有効にし、`scope` に `openid` のない認可リクエストを `invalid_scope` で拒否する（`_oidc-provider/provider.ts`）。未指定なら OAuth 2.0 のリクエストとして受け付ける |
| `OIDC_DPOP_NONCE_SECRET` | DPoP の nonce を作る秘密（32 バイト以上。`dpop` 有効時。`_oidc-provider/features/dpop/feature.ts` が読み、依存の `dpopNonceSecret` に入れる）。どのインスタンスにも同じ値を渡す。未指定ならインスタンスごとの乱数の鍵で、そのインスタンスの nonce だけを受け付ける |
| `OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER` | `1` で `dpopNonceRequiredAtAuthorizationServer` を有効にし、トークンエンドポイントと PAR エンドポイントが DPoP proof に nonce を求める（`dpop` 有効時。`_oidc-provider/features/dpop/feature.ts`） |
| `OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER` | `1` で `dpopNonceRequiredAtResourceServer` を有効にし、UserInfo エンドポイントが DPoP スキームのリクエストの DPoP proof に nonce を求める（`dpop` 有効時。`_oidc-provider/features/dpop/feature.ts`） |
| `OIDC_CLIENT_CREDENTIALS_ALLOWED_AUDIENCES` | `client_credentials` グラントの `audience` で要求できるリソース（カンマ区切り。`client-credentials` 有効時。`_oidc-provider/features/client-credentials/feature.ts`）。未指定なら `audience` の指定をすべて拒否する |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | `--db kv` の `instance.ts` が使う Upstash Redis。未指定ならローカルの node:sqlite（`OIDC_SQLITE_PATH`、既定は `.data/oidc.sqlite`） |
| `GOOGLE_CLIENT_ID` / `GOOGLE_HOSTED_DOMAIN` | Sign in with Google（`google-login` 有効時。`_oidc-provider/features/google-login/feature.ts` の `readGoogleLoginConfig()`） |

## 機能トグル（--enable / --disable）

生成されるOPの機能は、既定の全部入り構成から機能単位で増減できる。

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
| `request-object` | 有効 | `request` パラメータ（Request Object by value, OIDC Core 1.0 §6.1）を `request_not_supported` で拒否。discovery は `request_parameter_supported: false` を広告する |
| `form-post-response-mode` | 有効 | `response_mode=form_post`（OAuth 2.0 Form Post Response Mode）を解釈せず、認可レスポンスを従来どおりリダイレクト URI のクエリで返す。discovery の `response_modes_supported` から `form_post` を除く |
| `implicit-flow` | 有効 | `response_type=id_token token` と `id_token`（OIDC Core 1.0 §3.2 の Implicit Flow）を `unsupported_response_type` で拒否し、`response_type=code` だけに答える。discovery の `response_types_supported` からこの 2 つを、`response_modes_supported` から `fragment` を、`grant_types_supported` から `implicit` を除く。`hybrid-flow` が必要とする機能なので、外すときは `hybrid-flow` も一緒に `--disable` に指定する |
| `hybrid-flow` | 有効 | `response_type=code id_token`、`code token`、`code id_token token`（OIDC Core 1.0 §3.3 の Hybrid Flow）を `unsupported_response_type` で拒否する。discovery の `response_types_supported` からこの 3 つを、`claims_supported` から `c_hash` を除く。有効なときは、認可エンドポイントが認可コードと一緒に ID Token と Access Token の一方または両方をフラグメントで返し、認可コードは Authorization Code Flow と同じくトークンエンドポイントで交換する。`implicit-flow` のフラグメント応答とトークン発行を使うので、`implicit-flow` を有効にしたまま使う |
| `oauth-authorization-server-metadata` | 有効 | RFC 8414 の認可サーバーのメタデータのエンドポイント（`/.well-known/oauth-authorization-server`）を生成しない。有効なときは、`/.well-known/openid-configuration` と同じステップで組み立てた同じ文書を、同じ応答（200、`Cache-Control: public, max-age=3600`、CORS `*`）で返す。パスは `openid-configuration` と同じくオリジンの直下で、パスを含む issuer に合わせたパス（RFC 8414 §3）には置かない。RFC 8414 だけを読むクライアント（MCP のクライアントなど）が、OIDC Discovery を読まずに発行者とトークンエンドポイントを見つけられる |

Basic OP に必須の機能（authorize / token / userinfo / discovery / jwks / login / consent）はトグル対象外で、常に生成される。
未知の機能名や、同じ機能を `--enable` と `--disable` の両方に指定した場合はエラーになる。

### OAuth 2.0 のリクエスト（`openid` なし）

生成される OP は OpenID Provider であると同時に OAuth 2.0 の認可サーバーとしても使える。

- `scope` に `openid` のない認可リクエストは、OAuth 2.0 の認可リクエストとして受け付ける（OIDC Core 1.0 §3.1.2.2）。認可コードを交換するとアクセストークンだけが返り、ID Token は発行しない。そのアクセストークンは UserInfo エンドポイントでは `insufficient_scope` になる
- `client_credentials` グラント（`client-credentials` 機能）は、エンドユーザーが関わらないクライアント自身のアクセストークンを発行する
- `scope` は省略できない。既定のスコープを持たないので、`scope` のないリクエストは `invalid_scope` で拒否する（RFC 6749 §3.3）
- `code` 以外の `response_type`（Implicit Flow / Hybrid Flow）と CIBA は OpenID Connect のフローなので、`openid` が必須である

OpenID Connect のリクエストだけを受け付ける OP に戻すには、`ProviderConfig.requireOpenIdScope` を `true` にする（Next.js は `OIDC_REQUIRE_OPENID_SCOPE=1`）。`openid` のないリクエストは `invalid_scope` になり、PAR とデバイス認可のエンドポイント（`--enable` したとき）も同じ設定に従う。`client_credentials` グラントも外すなら `--disable client-credentials` を付ける。

### FAPI 2.0 Security Profile の設定

FAPI 2.0 Security Profile §5.3.2.1 が認可サーバーに求める振る舞いのうち 3 つを、`ProviderConfig` の設定で有効にできる。どれも既定は `false` で、設定しない OP の振る舞いは変わらない。

| 設定 | `true` にしたときの振る舞い |
|---|---|
| `requireIssuerAsClientAssertionAudience` | クライアントアサーションの `aud` が issuer と同じ文字列のときだけ受け付ける。エンドポイントの URL、その mTLS 用の別名、配列（issuer だけを入れた配列も含む）は `invalid_client` で拒否する。クライアントを認証するすべてのエンドポイントに効く |
| `requireSenderConstrainedAccessTokens` | トークンエンドポイントは、発行するアクセストークンを DPoP の鍵にもクライアント証明書にも束縛できないリクエストを、どのグラントでも 400 の `invalid_request` で拒否する（`require-sender-constraint` のステップ）。認可エンドポイントは `token` を含む `response_type` を `unsupported_response_type` で拒否し、Discovery の `response_types_supported` と、動的クライアント登録が受け付ける `response_types` からも外す。発行済みの束縛の無いアクセストークンは、期限が切れるまで使える。`dpop` も `mtls` も有効にしていない OP では、トークンを発行できなくなる。実験的な機能 `wag-draft-02` の Workload Authorization Grant は、発行するトークンがいつも束縛の無い `Bearer` なので、この設定が `true` の OP では、その機能のブロックが 400 の `invalid_request` で拒否する |
| `requireConfidentialClients` | パブリッククライアント（`token_endpoint_auth_method` が `none`）を受け付けない。動的クライアント登録は `none` の登録を 400 の `invalid_client_metadata` で拒否し、Discovery は `token_endpoint_auth_methods_supported` に `none` を出さない。登録済みのパブリッククライアントのリクエストは、クライアントを認証するエンドポイントでは `invalid_client`、認可エンドポイントでは `unauthorized_client` で拒否する |

Hono・Express・Fastify では `applyOidc()` の `config` に、Next.js では `_oidc-provider/provider.ts` の `options.config` に書く。
FAPI 2.0 Security Profile の認可サーバーには、このほかに PAR の必須化（`par` の `requirePushedAuthorizationRequests`）、DPoP か mTLS、ES256 か PS256 の署名鍵、60 秒以下の認可コード（`authorizationCodeTtl`）、ローテーションなしのリフレッシュトークン（`refreshTokenRotationEnabled: false`）が要る。
それぞれの振る舞いと、あわせて要る設定は [FAPI 2.0 Security Profile の設定のガイド](../../docs/library-document/src/content/docs/guides/fapi-2-0.md) を参照。

### 拡張機能

拡張機能は既定では無効。`--enable` で個別に選べる。

PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA、RP-Initiated Logout、Back-Channel Logout、Front-Channel Logout、Session Management は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。
旧版の `@maronn-openid-connect/experimental` で提供していた `/par`、`/jarm`、`/jwt-introspection-response`、`/dynamic-client-registration`、`/ciba`、`/rp-initiated-logout` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。

`--fapi2` は `par` と `jwt-introspection-response` を有効にし、`jarm` は指定時だけ有効にする。通常の生成ではこの3機能のほか、`dynamic-client-registration` と `ciba` も個別に選べる。

`google-login` はログイン方式を足す。core が意図して持たないもの（上流の ID プロバイダーと、その公式クライアントライブラリ）を取り込むので、実装は専用の package にあり、有効にしたときだけ import される。
`dpop` は DPoP（RFC 9449）を足す。package を持たず、コードはすべて生成コードの `features/dpop/`（Next.js は `_oidc-provider/features/dpop/`）に入る。
`mtls` は mTLS（RFC 8705）の証明書束縛のアクセストークンと、自己署名証明書によるクライアント認証を足す。package を持たず、コードはすべて生成コードの `features/mtls/`（Next.js は `_oidc-provider/features/mtls/`）に入る。
`rp-initiated-logout` は、RP がユーザーエージェントを送って OP のブラウザセッションを終えるログアウトのエンドポイント（`end_session_endpoint`）を足す。
`backchannel-logout`、`frontchannel-logout`、`session-management` は、OP がブラウザセッションを終えたことを RP が知る手段を足す。この 3 つは `rp-initiated-logout` のログアウトのエンドポイントを使うので、`--enable rp-initiated-logout` も指定しないとエラーになる。

```bash
maronn-oidc generate express --enable google-login
pnpm add express hono @maronn-openid-connect/google-login google-auth-library
pnpm add -D @types/express

maronn-oidc generate hono --enable dpop
pnpm add hono

maronn-oidc generate hono --enable mtls
pnpm add hono

maronn-oidc generate hono --enable rp-initiated-logout,backchannel-logout
pnpm add hono
```

| 機能名 | 既定 | 内容 | 実装 package |
|---|---|---|---|
| `google-login` | 無効 | ログイン画面に「Google でログイン」（Google Identity Services の redirect mode）を追加し、Google が ID トークンを POST する `POST /login/google` を生成する。ID トークンの検証は Google 公式の `google-auth-library` に委ね、CSRF（`g_csrf_token` の Double Submit Cookie）、nonce による認証トランザクションへの束縛、Google ユーザーの JIT 登録を生成コードが行う（初めてのログインでランダムな ID のユーザーを作り、Google の sub を Federated_identity として記録する。`--db` 無しは `db/` のメモリ、`--db sql` は `federated_identities` テーブル、`--db kv` は `federated_identity:` のキーに入る） | `@maronn-openid-connect/google-login`（Node.js 22 以上限定。Cloudflare Workers などのエッジでは動かない） |
| `dpop` | 無効 | OAuth 2.0 Demonstrating Proof of Possession（DPoP、RFC 9449）。DPoP proof の検査（`features/dpop/proof.ts`）と、その設定（`ProviderConfig.dpopSigningAlgValuesSupported`、`dpopProofMaxAgeSeconds`、`dpopProofLeewaySeconds`、`dpopNonceLifetimeSeconds`、`dpopNonceRequiredAtAuthorizationServer`、`dpopNonceRequiredAtResourceServer`）を生成する。トークンエンドポイントは、`DPoP` ヘッダーで DPoP proof を送ったトークンリクエストの proof を検査し、どのグラントでもアクセストークンをその鍵に束縛する（`cnf.jkt`、`token_type` は `DPoP`。受け付けない proof には 400 の `invalid_dpop_proof`）。パブリッククライアントのリフレッシュトークンも同じ鍵に束縛し、鍵に束縛したリフレッシュトークンと認可コード（レコードの `cnf.jkt`）は、同じ鍵の DPoP proof を送ったリクエストだけが使える（無い・別の鍵なら 400 の `invalid_grant`）。認可エンドポイントは、認可リクエストの `dpop_jkt`（鍵の JWK Thumbprint、RFC 9449 §10）を、発行する認可コードを束縛する鍵として読む（クエリ、Request Object、PAR でプッシュしたパラメータのどれからでもよく、Request Object の値がクエリより優先する。JWK Thumbprint の形でない値は、クライアントへリダイレクトする `invalid_request` で拒否する）。`par` と一緒に有効にすると、PAR エンドポイントは `DPoP` ヘッダーの DPoP proof を検査し（受け付けない proof には 400 の `invalid_dpop_proof`）、その鍵の JWK Thumbprint を `dpop_jkt` としてプッシュしたリクエストに入れる（RFC 9449 §10.1）。プッシュした `dpop_jkt` が DPoP proof の鍵と違えば 400 の `invalid_dpop_proof`、JWK Thumbprint の形でなければ 400 の `invalid_request` で拒否する。`DPoP` ヘッダーの無いリクエストのトークンは Bearer のまま。ただし、`dpopBoundAccessTokens: true`（クライアントメタデータの `dpop_bound_access_tokens`、RFC 9449 §5.2）で登録したクライアントの `DPoP` ヘッダーの無いトークンリクエストは、どのグラントでも 400 の `invalid_dpop_proof` で拒否する。`dynamic-client-registration` と一緒に有効にすると、`POST /register` は `dpop_bound_access_tokens`（真偽値。省略すると `false`）を検証して登録し、201 で返す（真偽値でなければ 400 の `invalid_client_metadata`。`customClientMetadata` に同じ名前の検証関数を置くと、その関数が返した値を検証して登録する）。トークンエンドポイントは、そのクライアントの登録したメタデータ（`registrationMetadata`）の値を読む。`dpopNonceRequiredAtAuthorizationServer: true`（Next.js は環境変数 `OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1`）にすると、トークンエンドポイントと PAR エンドポイントは、`DPoP` ヘッダーのあるリクエストへのレスポンス（リクエストを解析した後の成功とエラー。`DPoP` ヘッダーの値が二つあるか、空か、空白を含むリクエストへの 400 の `invalid_dpop_proof` と、nonce の秘密が 32 バイトより短いときの 500 を除く）に次の DPoP proof に入れる nonce を `DPoP-Nonce` ヘッダーで付け、認可サーバーが `dpopNonceLifetimeSeconds` 秒（既定は 120）の間に発行した nonce の無い DPoP proof を 400 の `use_dpop_nonce` で拒否する（RFC 9449 §8。クライアントの認証の前に確かめるので、拒否したリクエストの `private_key_jwt` のクライアントアサーションはやり直しにも使える）。`dpopNonceRequiredAtResourceServer: true`（Next.js は環境変数 `OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1`）にすると、UserInfo エンドポイントは、DPoP スキーム（`Authorization: DPoP`）のリクエストへのレスポンス（そのスキームを読んだ後の成功とエラー。nonce の秘密が 32 バイトより短いときの 500 を除く）に、保護されたリソースの次の nonce を `DPoP-Nonce` ヘッダーで付け、保護されたリソースが `dpopNonceLifetimeSeconds` 秒の間に発行した nonce の無い DPoP proof を、401 の `use_dpop_nonce`（エラーは `DPoP` のチャレンジが伝える）で拒否する（RFC 9449 §9）。認可サーバーと保護されたリソースの nonce は別のもので、互いの nonce を受け付けない。nonce は秘密の鍵の HMAC で作り、状態を保存しない。秘密（32 バイト以上）は、Hono・Express・Fastify では `applyOidc()` の `dpopNonceSecret`、Next.js では環境変数 `OIDC_DPOP_NONCE_SECRET` で渡し、どのインスタンスにも同じ値を渡す。渡さなければ、インスタンス（Cloudflare Workers の Hono では isolate、Node.js の Hono・Express・Fastify と `next start` の Next.js ではプロセス、サーバーレス関数の Next.js ではその関数のインスタンス）ごとに乱数の鍵を作るので、ほかのインスタンスや再起動した後のインスタンスは、その nonce を受け付けない。Discovery は `dpop_signing_alg_values_supported` を返し、クライアントが直接呼ぶエンドポイント（トークン、UserInfo など）の CORS は `DPoP` ヘッダーを許し、`WWW-Authenticate` と `DPoP-Nonce` を読ませる。UserInfo エンドポイントは、`Authorization: DPoP` で提示したアクセストークンを、`ath` を入れた同じ鍵の DPoP proof と一緒のときだけ受け付け（受け付けない proof には 401 の `invalid_dpop_proof`、鍵の違うトークンには 401 の `invalid_token`）、鍵に束縛したアクセストークンを Bearer として提示されたら 401 の `invalid_token` で拒否する。UserInfo の失敗の応答は、`Bearer realm="UserInfo"` のチャレンジに `DPoP algs="…"` のチャレンジを並べ（エラーはトークンを提示したスキームのチャレンジが伝える）、Bearer と DPoP の両方でトークンを送ったリクエストは、両方のチャレンジにエラーを入れた 400 の `invalid_request` で拒否する（`Authorization` の二つのフィールドは、二つ目を捨てる Node.js の `http` モジュールの上で動く Express、Fastify、Next.js では最初のフィールドだけが届くので、そのスキームのリクエストとして答える） | なし。生成コードの `features/dpop/` にすべて入る（Web Crypto だけで動くので、エッジランタイムでも動く） |
| `mtls` | 無効 | OAuth 2.0 Mutual-TLS（RFC 8705）の証明書束縛のアクセストークンと、証明書によるクライアント認証（`self_signed_tls_client_auth` と `tls_client_auth`）。OP は TLS を終端せず、証明書を検証しない。OP の前の TLS 終端がハンドシェイクで受け取ったクライアント証明書を、RFC 9440 の `Client-Cert` ヘッダーから読み（`features/mtls/request.ts` と `features/mtls/certificate.ts`。ヘッダーが無いか読めなければ、証明書が無いものとして扱う）、その DER の SHA-256 を求める。トークンエンドポイントは、`tlsClientCertificateBoundAccessTokens: true`（クライアントメタデータの `tls_client_certificate_bound_access_tokens`、RFC 8705 §3.4）で登録したクライアントのトークンリクエストを、クライアントの認証の後に確かめ、どのグラントでもアクセストークンをその証明書に束縛する（JWT のアクセストークンと保存するレコードの `cnf` の `x5t#S256`。`token_type` は `Bearer` のまま）。そのクライアントの、証明書の無いリクエストと `DPoP` ヘッダーのあるリクエストは、400 の `invalid_request` で拒否する。登録していないクライアントのトークンは、証明書を提示していても証明書に束縛しない（`dpop` も有効なら、DPoP proof を送ったリクエストのトークンは DPoP の鍵に束縛する）。束縛を登録したクライアントがパブリッククライアント（`none`）のときは、リフレッシュトークンも同じ証明書に束縛し（RFC 8705 §4）、束縛したリフレッシュトークンは、同じ証明書を提示したトークンリクエストだけが使える（証明書が無いか別の証明書なら 400 の `invalid_grant` で、リフレッシュトークンはローテーションしない）。コンフィデンシャルクライアントのリフレッシュトークンは証明書に束縛しない。UserInfo エンドポイントは、証明書に束縛したアクセストークンを、同じ証明書を提示したリクエストにだけ使わせる（証明書が無いか別の証明書なら 401 の `invalid_token`）。イントロスペクションは、束縛したアクセストークンに `cnf` を返す。`dynamic-client-registration` と一緒に有効にすると、`POST /register` は `tls_client_certificate_bound_access_tokens`（真偽値。省略すると `false`）を検証して登録し、201 で返す（真偽値でないとき、`dpop_bound_access_tokens` と両方が `true` のときは 400 の `invalid_client_metadata`）。Discovery は `tls_client_certificate_bound_access_tokens: true` と、`ProviderConfig.mtlsEndpointAliases` に設定した別名（`mtls_endpoint_aliases`、RFC 8705 §5。クライアントが直接呼ぶエンドポイントのものだけ）を返す。クライアントを認証するエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA のバックチャネル認証）は、`tokenEndpointAuthMethods` に `self_signed_tls_client_auth` を登録したクライアントを、リクエストの証明書で認証する（RFC 8705 §2.2）。クライアントは `client_id` で自分を名乗り、OP は証明書の SHA-256 を、クライアントが登録した証明書（用途 `self_signed_tls_client_auth` の鍵の `x5c` の先頭、または `jwks_uri` の鍵の `x5c` の先頭）の SHA-256 と比べる（証明書が無いか、どれとも一致しなければ 401 の `invalid_client`）。`tokenEndpointAuthMethods` に `tls_client_auth` を登録したクライアントは、認証局が発行した証明書で認証する（RFC 8705 §2.1）。OP は、`readClientCertificate()` が `chainVerified: true` を返した証明書の SAN を、クライアントが登録した主体（`tlsClientAuthSanDns`、`tlsClientAuthSanUri`、`tlsClientAuthSanIp`、`tlsClientAuthSanEmail` のどれか一つ。クライアントメタデータの `tls_client_auth_san_dns` など、§2.1.2）と比べる。DNS 名、URI、メールアドレスは文字列が完全に同じときだけ、IP アドレスはバイト列が同じときだけ、同じとする。`readClientCertificate()` は既定で `chainVerified` に `false` を返すので、`tls_client_auth` のクライアントは 401 の `invalid_client` になる。前段が検証したリーフ証明書だけを渡し、外部からの同名ヘッダーを上書きする場合に限り、`certificatePolicy.trustVerifiedClientCert` を `true` にする。主体の DN（`tls_client_auth_subject_dn`）での登録には対応していない。`dynamic-client-registration` と一緒に有効にすると、`POST /register` は、`token_endpoint_auth_method` が `tls_client_auth` の登録の主体のメタデータを検証して登録する（一つも無い、二つ以上ある、値が空でない文字列でない、`tls_client_auth_san_ip` が IP アドレスとして読めない、`tls_client_auth_subject_dn` がある登録は、400 の `invalid_client_metadata`）。Discovery の `token_endpoint_auth_methods_supported` に `tls_client_auth` と `self_signed_tls_client_auth` を加える | なし。生成コードの `features/mtls/` にすべて入る（Web Crypto だけで動くので、エッジランタイムでも動く） |

`google-login` は、有効化しても `config.googleLogin` を渡すまでボタンは表示されず、`/login/google` は 404 を返す。設定は `ProviderConfig.googleLogin = { clientId, hostedDomain?, requireVerifiedEmail? }` で、Google Cloud コンソールの OAuth クライアントには `<issuer>/login/google` を「承認済みのリダイレクト URI」に、ログイン画面のオリジンを「承認済みの JavaScript 生成元」に登録する。生成される Next.js では `_oidc-provider/features/google-login/feature.ts` の `readGoogleLoginConfig()` が、本リポジトリの Express と Fastify の samples では `src/app.ts` が、`GOOGLE_CLIENT_ID` / `GOOGLE_HOSTED_DOMAIN` からこれを読む。詳細は [`@maronn-openid-connect/google-login` の README](../google-login/README.md) を参照。

`dpop` を有効にしても、`DPoP` ヘッダーを送らないクライアントには、これまでどおり Bearer トークンを発行する（`dpop_bound_access_tokens` を登録したクライアントを除く）。
設定で変えられない方針（受け付ける alg と鍵の形、`htu` の比べ方、束縛の規則、nonce の形、エラーの応答など）は、`features/dpop/`（Next.js は `_oidc-provider/features/dpop/`）のファイルを直して変える。

| ファイル | 内容 |
|---|---|
| `proof.ts` | DPoP proof の検査（RFC 9449 §4.3）。`DPoP` ヘッダーの読み取り、JWS の分解、`alg`、署名、`jti` / `htm` / `htu` / `iat`、`nonce`、`ath` の検査と、`jti` の消費 |
| `jwk.ts` | `jwk` ヘッダーの公開鍵の検査、署名の検証、JWK Thumbprint（RFC 7638）。検証できる alg（`SUPPORTED_DPOP_SIGNING_ALGS`） |
| `htu.ts` | `htu` とエンドポイントの URI を比べる前の正規化（RFC 3986 §6.2.2 / §6.2.3） |
| `binding.ts` | トークンと認可コードの鍵への束縛（`cnf.jkt`、`dpop_jkt`、`dpop_bound_access_tokens`、パブリッククライアントのリフレッシュトークン） |
| `resource.ts` | UserInfo エンドポイントの `Authorization: DPoP` の読み取り、束縛の検査、DPoP のチャレンジ |
| `nonce.ts`、`server-nonce.ts` | サーバーが発行する nonce（RFC 9449 §8 / §9）。nonce の発行と確認、エンドポイントが nonce を求めるかと、その付与 |
| `base64url.ts` | JWS と JWK Thumbprint が使う base64url |
| `errors.ts` | 検査の失敗（`DpopError`）と、どのエンドポイントがどのエラーコードを返すか |
| `error-responses.ts` | `DpopError` から作る、トークンエンドポイント、PAR エンドポイント、UserInfo エンドポイントのエラーレスポンス |
| `config.ts` | `ProviderConfig`、`RegisteredClient`（と Hono・Express・Fastify では `OidcProviderOptions`）に足す設定と既定値 |
| `feature.ts` | 機能の登録（設定の既定値、Discovery の `dpop_signing_alg_values_supported`、CORS の `DPoP`、`WWW-Authenticate`、`DPoP-Nonce`） |
| `steps/` | トークン、UserInfo、認可、PAR、動的クライアント登録の各エンドポイントで、上のファイルの検査を呼ぶステップ。PAR と動的クライアント登録のものは、その機能を有効にしなくても生成され、そのときはどこからも呼ばれない |

エンドポイントごとの動き、設定、クライアントのメタデータ、運用の注意、既存の生成物に足すときの移行、制限は [DPoP（拡張）のガイド](../../docs/library-document/src/content/docs/guides/dpop.md) を参照。

`mtls` を有効にした OP は、`Client-Cert` ヘッダーの値を信じる。クライアントが自分で送った `Client-Cert` ヘッダーを消すか上書きする、信頼できる TLS 終端の後ろに置く（RFC 9440 §4）。クライアントが秘密鍵を持つことの確認、チェーンの検証、失効の確認は、TLS 終端の仕事である（RFC 8705 §6.5）。
証明書を別の方法で渡す TLS 終端（別の形のヘッダーやリクエストに付随するメタデータなど）を使うときは、`features/mtls/request.ts` の `mtlsRequestOf()` と `features/mtls/certificate.ts` の `readClientCertificate()` を書き換える。

| ファイル | 内容 |
|---|---|
| `request.ts` | リクエストから、検査が読む値（`Client-Cert` ヘッダーの値、`DPoP` ヘッダーがあるか）を取り出す |
| `certificate.ts` | `Client-Cert` ヘッダーの読み取り（RFC 9440 §2.1）と、証明書の DER の SHA-256（`x5tS256`）。証明書の DER（`der`）も返す。`chainVerified` の既定値は `false` で、読むのは `tls_client_auth` だけである |
| `binding.ts` | トークンの証明書への束縛（`cnf` の `x5t#S256`、`tls_client_certificate_bound_access_tokens` の読み取り、提示された証明書との照合、パブリッククライアントのリフレッシュトークン） |
| `client-auth.ts` | 証明書によるクライアント認証（`self_signed_tls_client_auth` は、登録した証明書の読み取りと、提示された証明書との照合。`tls_client_auth` は `subject.ts` の照合を呼ぶ） |
| `subject.ts` | `tls_client_auth` のクライアントが登録した主体の読み取りと、証明書の SAN との照合（IP アドレスの読み取りを含む） |
| `x509.ts` | 証明書の DER から SAN を読む。証明書のほかの部分は読まず、署名も検証しない |
| `errors.ts` | 検査の失敗（`MtlsError`） |
| `error-responses.ts` | `MtlsError` から作る、トークンエンドポイントと UserInfo エンドポイントのエラーレスポンス |
| `config.ts` | `RegisteredClient` に足すメタデータ（`tlsClientCertificateBoundAccessTokens` と、`tls_client_auth` の主体の `tlsClientAuthSanDns`、`tlsClientAuthSanUri`、`tlsClientAuthSanIp`、`tlsClientAuthSanEmail`） |
| `feature.ts` | 機能の登録（Discovery の `tls_client_certificate_bound_access_tokens`、`token_endpoint_auth_methods_supported` の `tls_client_auth` と `self_signed_tls_client_auth`、`mtls_endpoint_aliases`） |
| `steps/` | トークン、UserInfo、動的クライアント登録と、クライアントを認証する各エンドポイントで、上のファイルの検査を呼ぶステップ。有効にしていない機能のエンドポイントのものも生成され、そのときはどこからも呼ばれない |

`mtlsEndpointAliases` は `mtls` の機能ではなく OP の設定（`ProviderConfig`）にある。`mtls` を有効にしていない OP でも、設定に別名を書けば、クライアントアサーションの `aud` と DPoP proof の `htu` の検査は、そのエンドポイントの別名の URL を受け付ける（Discovery には出ない）。
証明書の受け取り方、証明書でクライアントを認証するための登録、DPoP と一緒に使うときの規則、エンドポイントの別名、制限は [mTLS（拡張）のガイド](../../docs/library-document/src/content/docs/guides/mtls.md) を参照。

## カスタムスコープ（--scope）

標準スコープ（`openid` / `profile` / `email` / `address` / `phone` / `offline_access`）以外に受け付けるスコープを、生成時に宣言できる。

```bash
maronn-oidc generate hono --scope reports.read,reports.write
```

スコープポリシーの `scopes.ts`（Next.js は `_oidc-provider/scopes.ts`）は `--scope` の有無にかかわらず生成され、宣言したスコープはその `CUSTOM_SCOPES` に書き込まれる。宣言すると、生成 OP は次のようになる。

- discovery の `scopes_supported` に宣言したスコープが載る
- **宣言していないスコープ値は `invalid_scope` で拒否される**（RFC 6749 §3.3 / §4.1.2.1）。宣言が 1 つも無ければ `findUnsupportedScopes()` はどの値も拒否しないので、既定の生成物はどのスコープ値も受け付ける
- ユーザーごとの絞り込みは、生成された `scopes.ts` に書く

### ユーザーごとの絞り込みは生成コードに書く

「誰にどのスコープを許すか」は CLI のオプションにしていない。運用ごとに条件（ロール、テナント、DB 参照）が違い、生成コードを改造して検証するというこのライブラリの使い方に合わないためである。代わりに、生成される `scopes.ts` に絞り込みの入口を用意し、判断が必要な全ステップから呼び出した状態で生成する。

```typescript
// scopes.ts（--scope reports.read,reports.write で生成した場合）
export const CUSTOM_SCOPES: readonly string[] = ['reports.read', 'reports.write'];

export const RESTRICTED_SCOPE_SUBJECTS: Record<string, readonly string[]> = {
  'reports.read': ['alice'],   // ← 手早く絞るならここに書く（生成直後は空）
};

export async function resolveGrantableScopes(
  requested: readonly string[],
  subject: string,
): Promise<string[]> {
  // ← ロール・テナント・DB 参照など、複雑な条件はここに書く（async なので
  //    DB / KV 参照を入れても呼び出し側の変更は不要）
  return requested.filter((scope) => { /* ... */ });
}
```

`resolveGrantableScopes()` は End-User が確定した後に呼ばれ、生成コードの次の箇所からすでに `await` されている。

| 呼び出し元 | タイミング |
|---|---|
| `endpoints/consent/steps/describe-consent-screen.ts` / `endpoints/consent/steps/issue-authorization-code.ts` | 同意画面の表示内容と、承認時の付与スコープ |
| `endpoints/authorize/steps/reuse-session.ts` / `endpoints/authorize/steps/authenticate-silently.ts` | SSO fast path と `prompt=none`（同意画面を出さずに付与する経路）。どちらも**保存済み同意を引く前**に適用する。絞る前の scope で同意を探すと、そのユーザーが持てないスコープをキーに検索することになり永久に一致しない |
| `features/device-authorization-grant/endpoints/device/steps/` / `features/ciba/endpoints/ciba/` | device / CIBA の承認ステップ（該当機能を有効にした場合） |

Next.js では、`_oidc-provider/` の下の同じ相対パスのファイルが、同じ場面で呼ぶ。

落としたスコープはリクエストを失敗させず、付与スコープを狭めるだけになる（RFC 6749 §3.3 は要求より狭いスコープの発行を認めており、トークンレスポンスの `scope` に実際の付与内容が載る）。リクエストごと拒否したい場合は、呼び出し元で throw する。

カスタムスコープに対応する UserInfo クレームは無い（OIDC Core 1.0 §5.4 が定義するのは profile / email / address / phone のみ）。独自クレームを返す場合は `endpoints/userinfo/steps/resolve-claims.ts`（Next.js は `_oidc-provider/` の下の同じファイル）を編集する。

## 認証コンテキスト（acr_values と acr）

`/authorize` は、省略できるパラメータ `acr_values`（OIDC Core 1.0 §3.1.2.1）を受け付ける。
値は空白区切りで、各値が RFC 6749 §3.3 の scope-token と同じ文字（`"` と `\` を除く、表示できる ASCII 文字）だけでできていれば通し、ほかの文字を含めば `invalid_request` をクライアントへ返す。
空文字と空白だけの値は、省略と同じに扱う。

Hono / Express / Fastify の生成物では、トークンに載せる acr を `endpoints/token/steps/resolve-acr-amr.ts` の `resolveTokenAcrAmr()` が決める。
`applyOidc` に `acrResolver` を渡していれば、その戻り値の acr / amr を使う。
渡していなければ、要求された値のうち最も優先する値（先頭の値）を acr にし、amr は載せない。
`claims` パラメータの `id_token.acr.values` も、`acr_values` と同じ要求として扱う（OIDC Core 1.0 §5.5.1.1）。
要求が無ければ acr も載せない。
Next.js の生成物では、`_oidc-provider/provider.ts` の `acrResolver` が同じく最も優先する値を返し、amr には使ったログイン方式の値を入れる。使った方式が分からないログイン済みのセッションでは、`pwd` を入れる。クライアントが acr を要求しなければ、acr も amr も ID トークンに載せない。

決めた acr は、ID トークンの `acr`、JWT のアクセストークンの `acr`（RFC 9068 §2.2.1）、アクセストークンの保存レコードに入る。
保存レコードの acr はイントロスペクションのレスポンスにも `acr`（RFC 9470 §6.2）として載るので、クレームを持たない Opaque のアクセストークンでも、リソースサーバーは acr を確かめられる。
リフレッシュで発行するトークンは、最初に決めた acr / amr を引き継ぐ（OIDC Core 1.0 §12.1）。

要求された値をそのまま acr にした場合、その acr は OP が実際に行った認証を表すとは限らない。
ログインの方式に合った acr を返すときは、`acrResolver` を渡す（Next.js では書き換える）。
使ったログイン方式の amr が、`acrResolver` の引数の `amr` に入る（[ログイン方式と多要素認証](#ログイン方式と多要素認証)）。

## クライアント認証の方式

生成 OP は、client_secret_basic、client_secret_post、private_key_jwt（OIDC Core 1.0 §9）と、public client の `none` を受け付ける。
`--enable mtls` を付けた生成 OP は、self_signed_tls_client_auth（RFC 8705 §2.2）と tls_client_auth（§2.1）も受け付ける（[拡張機能](#拡張機能)）。
1 つのクライアントに、client_secret_basic と client_secret_post の両方を登録できる。
登録する方式は、クライアントの `tokenEndpointAuthMethods`（core の `TokenClientInfo`）に一覧で書く。
省略すると RFC 7591 §2 の既定どおり `['client_secret_basic']` になり、`['none']` は public client を表す。
`none` はクライアント認証をしない方式なので、ほかの方式と並べた登録は例外になる。
OP はリクエストが送った資格情報から方式を決め、一覧に無い方式なら `invalid_client` で拒否する。
`ProviderConfig.requireConfidentialClients` を `true` にすると、`none` のクライアントを受け付けない（[FAPI 2.0 Security Profile の設定](#fapi-20-security-profile-の設定)）。

```typescript
{
  clientId: 'my-client',
  clientSecret: '...',
  redirectUris: ['https://client.example.com/callback'],
  tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'],
}
```

どの方式で送られても、OP が照合するシークレットは 1 つである（RFC 7591 §2 の `client_secret`）。
`--db sql` では `client_auths` に方式ごとの行を置き、client_secret_basic と client_secret_post の行の `client_secrets` に同じシークレットのハッシュを入れる。
`--db kv` では、クライアントのレコードの `client_auths` に方式ごとの要素を置き、client_secret_basic と client_secret_post の要素の `secret` を同じハッシュにする。
private_key_jwt の行（要素）はシークレットを持たない。
OP は private_key_jwt のクライアントアサーション（RFC 7523 §3）を、`private_key_jwt` の用途で登録した公開鍵か `jwks_uri` の鍵で検証する。
アサーションの `aud` には、呼ばれたエンドポイントの URL、その mTLS 用の別名（`mtlsEndpointAliases`）、issuer のどれかがあればよい。`ProviderConfig.requireIssuerAsClientAssertionAudience` を `true` にすると、issuer と同じ文字列の `aud` だけを受け付ける。
`registerClient()` はこの形で書き込む。
シークレットの異なる行（要素）を持つクライアントは設定の誤りとして扱い、OP はそのクライアントを読むときに例外を投げる。

## クライアントの公開鍵

クライアントの公開鍵は、鍵を使う処理（用途）ごとに登録する。
鍵を使う処理は、core の `ClientKeyResolver` の `findClientKeys(clientId, purpose)` で、自分の用途の鍵だけを受け取る。
生成 OP が鍵を読むのは、署名付き Request Object の検証（OIDC Core 1.0 §6.3.2）と private_key_jwt のクライアントアサーションの検証（§9）で、それぞれ `request_object` と `private_key_jwt` の用途の鍵を使う。

用途は文字列で、DB の側にも CHECK を付けていないので、ほかの処理の用途も同じ形で登録できる。
たとえば、DPoP（RFC 9449）の proof を、登録した鍵で署名したものに限る処理なら、`dpop` の用途で鍵を登録し、その処理から `findClientKeys(clientId, 'dpop')` を呼ぶ。
生成 OP は `request_object` と `private_key_jwt` 以外の用途の鍵を読む処理を持たない。`--enable dpop` で生成する DPoP proof の検査も、DPoP proof の `jwk` ヘッダーの鍵で署名を検証するので、`dpop` の用途の鍵は読まない。
`--enable mtls` を付けた生成 OP だけは、`self_signed_tls_client_auth` の用途の鍵も読む。読むのは鍵そのものではなく、鍵の `x5c`（RFC 7517 §4.7）の先頭にある証明書で、リクエストのクライアント証明書と比べる。

OP は、クライアントの鍵を発行する機能も、公開鍵を登録する API や画面も持たない。
鍵の組はクライアントが自分で作り、運用者が公開鍵を DB に書き込む。
`--db` 付きの生成物は、処理が鍵を使うたびに DB から読むので、書き込んだ変更は次のリクエストから効き、OP を再起動する必要は無い。

`--db sql` では、`client_jwks` に行を足す。
1 行は、1 つの用途と、公開鍵 1 つの JWK（RFC 7517）を JSON で持つ。
同じ鍵を 2 つの用途で使うときは、用途ごとに 1 行ずつ足す。

```sql
INSERT INTO client_jwks (id, client_id, purpose, jwk)
  VALUES ('my-client:request_object:2026-10', 'my-client', 'request_object',
          '{"kty":"RSA","kid":"2026-10","alg":"RS256","n":"...","e":"AQAB"}');
```

`client_jwks` には公開鍵だけを入れ、`d` などの秘密鍵のメンバーを持つ JWK は入れない。
鍵を入れ替えるときは、新しい鍵の行を先に足し、クライアントが新しい鍵で署名し始めてから古い鍵の行を消す。
1 つの用途にはいくつでも鍵を登録できるので、入れ替えの途中はどちらの鍵の署名も通る。

`--db kv` では、`client_jwks:<client_id>:<purpose>` のキーに、その用途の鍵を JWK Set（`{ "keys": [ <JWK>, ... ] }`）で書く。
鍵を足すときも消すときも、この `keys` を書き換える。

`--db` を付けない生成物は、`registerClient()` に渡したクライアント（`ClientRegistration`）を `db/` のメモリに持ち、その `keys` から鍵を返す（`db/clients.ts` の `createClientKeyResolver()`。Next.js は `_oidc-provider/db/clients.ts`）。
`keys` は、用途ごとにその用途の鍵を JWK Set で持つ。
同じ鍵を 2 つの用途で使うときは、両方の用途に書く。
鍵は呼ばれるたびにメモリから読むので、`registerClient()` で登録し直せば次のリクエストから効く。
登録し直すと、そのクライアントの前の登録は `keys` ごと置き換わる。
メモリに持つだけなので、OP を再起動すると登録ごと消える。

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

`applyOidc` の `clientResolver` に自前のクライアントの一覧から作った resolver を渡すときは、同じ一覧から鍵を引く resolver を `clientKeyResolver` に渡す（core の `createClientKeyResolver((clientId) => clients.get(clientId)?.keys)` のように作れる）。
`clientKeyResolver` の既定は `db/` に登録したクライアントの鍵を返すので、渡さなければ自前のクライアントの鍵は見つからない。

鍵の保存先を変えるときは、`ClientKeyResolver` を実装して差し替える。
Hono / Express / Fastify は `applyOidc` の `clientKeyResolver` オプションに渡し、Next.js は `_oidc-provider/provider.ts` の `clientKeyResolver` を書き換える。
鍵の追加や削除がすぐ効くように、実装は呼ばれるたびに保存先を読む。

`--db` 付きの `registerClient()` は、渡したクライアント（`ClientRegistration`）の `keys` の鍵を、それぞれの用途で DB に足す。
`registerClient()` は鍵を足すだけで、DB にある鍵を消すことはない。
起動のたびに `registerClient()` で登録し直しても、運用中に DB へ足した鍵は残る。
鍵を消すときは、DB から消すのに加えて、`registerClient()` に渡すクライアントの `keys` からも外す。
外さなければ、次の登録で足し直される。

## DB に保存する（--db）

`--db` を付けると、生成 OP はクライアント、ユーザー、認可トランザクション、認可コード、トークン、セッション、同意を利用者の DB に保存する。
保存先の種類は `--db` の値で選ぶ。
`--db sql` は SQL のテーブル（SQLite、Cloudflare D1、PostgreSQL）に、`--db kv` は Redis などのキー・バリューストアに保存する。
`--db` を付けなければ、同じデータを `db/` のメモリ（`globalThis` の Map）に持つ。
メモリのデータは OP を再起動すると消え、OP の複数のインスタンスの間で共有されないので、試用とテスト向けである。

```bash
maronn-oidc generate express --db sql
maronn-oidc generate nextjs --db kv --output ./src/app
```

出力先の `db/`（Next.js は `_oidc-provider/db/`）は、どの種類でも同じ名前の関数を export する。
`db/index.ts` が export するのは、DB を返す `createDatabase`、ストアを作る `createProviderStores`、クライアントを読む `createClientResolver` と `createClientKeyResolver`、登録する `registerClient` と `registerUser`、それに DB の型 `Database` である。
`app.ts`（Next.js は `_oidc-provider/provider.ts`）はこの関数でデータを読み書きするので、`--db` を変えて生成し直しても、クライアントやユーザーを登録する利用者のコードは変わらない。
`--db sql` と `--db kv` で利用者が書くのは DB インスタンスを返す `instance.ts` だけで、それ以外は CLI が生成する。

| ファイル | `--db` 無し | `--db sql` | `--db kv` |
|---|---|---|---|
| `index.ts` | 上の関数と型を export する | 同じ（`createDatabase` は `instance.ts` の DB を返す。Next.js では、最初の読み書きまで `instance.ts` を呼ばない） | 同じ |
| `instance.ts` | 生成しない | DB インスタンス。`createDatabase()` で利用者の DB を返す。CLI は無いときだけ作り、`--force` を付けても上書きしない | 同じ（Next.js では生成したままで動く。[データの保存先（_oidc-provider/db/）](#データの保存先_oidc-providerdb)を参照） |
| `database.ts` | メモリ上の DB の型 `MemoryDatabase` と、それを `globalThis` に 1 つだけ作る `createDatabase()` | `createDatabase()` が返す `SqlDatabase` の型。SQL を 1 文実行する `all` と `run` を持つ | `createDatabase()` が返す `KvDatabase` の型。`get`、`set`、`setIfAbsent`、`delete` を持つ |
| `schema.sql`、`schema.ts` | 生成しない | テーブル定義と、同じ内容の文字列 `SCHEMA_SQL`。SQLite、Cloudflare D1、PostgreSQL のどれでもそのまま通る | 生成しない |
| `keys.ts` | 生成しない | 生成しない | キーの一覧と、各キーに入れる JSON レコードの型 |
| `stores.ts` | `store.ts` の `ProviderStores` の実装 | 同じ | 同じ |
| `clients.ts` | 登録クライアントを読む `ClientResolver` と `ClientKeyResolver`、クライアントを登録する `registerClient()` | 同じ | 同じ |
| `users.ts` | ユーザーを登録する `registerUser()` と、パスワードのハッシュを作って照合する `hashPassword()` / `verifyPassword()` | 同じ | 同じ |

`--db sql` と、Hono / Express / Fastify の `--db kv` の `instance.ts` は、生成直後には実装されておらず、「`createDatabase()` が未実装である」というエラーを投げる。
ファイルの末尾に DB ごとの例を載せているので、使う DB に合わせて書き換える。

Hono / Express / Fastify の `applyOidc` は、`storage` オプションを渡さなければ `db/` のストアを使い、`clientResolver` と `clientKeyResolver` のオプションを渡さなければ `db/` からクライアントとその鍵を読む。
`createDatabase()` を呼ぶ時機は、Hono / Express / Fastify と Next.js で異なる。

- **Hono / Express / Fastify**：`app.ts` がリクエストごとに、そのリクエスト（`http.ts` の `ProviderRequest`）を渡して呼ぶ。`env` には Hono の `c.env` が入るので、Cloudflare D1 のバインディング（`env.DB`）や環境変数をそこから読める。Express と Fastify では `env` は `undefined` になる。引数を取らない `createDatabase()` でもよい。リクエストをまたいで使う接続（PostgreSQL のプール、SQLite のファイル）は、ここで開かずにモジュールの変数に置く
- **Next.js**：`_oidc-provider/provider.ts` はモジュールを読み込むときに `db/index.ts` の `createDatabase()` で DB を作るが、`--db sql` と `--db kv` の `db/index.ts` は、`db/instance.ts` の `createDatabase()` を最初の読み書きのときに 1 回だけ呼ぶ。`next build` が Route Handler のモジュールを読み込んでも `instance.ts` は呼ばれないので、`instance.ts` がモジュールの読み込み時に接続しない限り、ビルドに DB は要らない。Next.js はモジュールをモジュール層ごとに読み込み、層ごとに `instance.ts` を呼ぶので、接続は `globalThis` に置いて層の間で 1 つにする（生成される `--db kv` の `instance.ts` と、`--db sql` の `instance.ts` にある node:sqlite の例はそうしている）

### SQL のテーブル（--db sql）

Hono、Express、Fastify、Next.js では、PAR の要求を `pushed_authorization_requests`、動的に登録したクライアントを `dynamically_registered_clients` に保存する。既存の SQL 生成物を更新するときは、更新した `db/schema.sql` で両テーブルとインデックスを作ってからデプロイする。PAR は `DELETE ... RETURNING` で一度だけ消費し、画面の再表示を許可した場合も `request_uri` の有効期限は変わらない。動的登録はプロセス再起動後も件数に含む。独自の `storage` では `parStore` と `dynamicClientStore` を個別に指定できる。省略したストアはプロセス内のメモリを使う。メモリ・KV の既定設定でも、この 2 機能はメモリを使う。

`SqlDatabase` は SQL を実行する口を 2 つ持つだけなので、どのドライバーでも実装できる。
ORM も生の SQL を実行するメソッドを持っているので、CLI は ORM ごとのコードを生成しない。
Hono / Express / Fastify の `instance.ts` の末尾には Cloudflare D1、node:sqlite、PostgreSQL（pg）、Prisma、Drizzle、Kysely の例がある。
Next.js の `instance.ts` には、Cloudflare D1 を除いた同じ例がある。
Prisma、Drizzle、Kysely の例は、プロジェクトですでに作ってあるクライアント（`prisma` や `db`）をそのまま使う。

Hono / Express / Fastify では `createDatabase()` がリクエストごとに呼ばれるので、次の例は SQLite のファイルをモジュールの読み込み時に 1 回だけ開く（Next.js の `instance.ts` にある例は、開いた DB を `globalThis` にも置く）。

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

テーブルは、OP が扱うデータをエンティティごとに分けている。
`schema.sql` の各テーブルのコメントには、そのテーブルが表すエンティティ（Client、Transaction など）の名前を書いている。

| テーブル | 保存するもの |
|---|---|
| `clients` | 登録クライアント（`id` が client_id、`name` が `client_name`）。`is_deleted` を立てたクライアントは OP から見えなくなる。クライアントに 1 つしかない登録メタデータ（`jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri`）も列に持ち、登録していない値は NULL になる。列の無いメタデータ（`default_max_age`、ID トークンと UserInfo の署名アルゴリズム、機能が `RegisteredClient` に足すメタデータ）は、`RegisteredClient` のメンバーの名前をキーにした JSON のオブジェクト（`{"defaultMaxAge":300,"idTokenSignedResponseAlg":"ES256"}` など）で `payload` 列に持ち、無ければ NULL になる |
| `client_auths`、`client_secrets` | クライアント認証の方式（client_secret_basic / client_secret_post / private_key_jwt / tls_client_auth / self_signed_tls_client_auth。1 つのクライアントにいくつでも登録できる）と、client_secret_basic と client_secret_post のシークレットのハッシュ。private_key_jwt の行と、証明書で認証する 2 つの方式の行はシークレットを持たない |
| `client_jwks` | クライアントの公開鍵。1 行が 1 つの用途（`purpose`）と JWK 1 つを持ち、生成 OP は `request_object` の用途の鍵で署名付き Request Object を、`private_key_jwt` の用途の鍵でクライアントアサーションを検証する（[クライアントの公開鍵](#クライアントの公開鍵)を参照） |
| `client_redirect_uris`、`client_grant_types`、`client_response_types`、`client_scopes` | リダイレクト URI、使ってよい grant type と response type、要求してよいスコープ |
| `client_request_uris` | クライアントが登録した `request_uris`（OIDC Core 1.0 §6.2） |
| `client_assertion_jtis` | 受け付けた private_key_jwt のクライアントアサーションの client_id と `jti` のハッシュ。アサーションの期限（`expired_at`）まで、同じアサーションの再送を拒否するのに使う。`dpop` を有効にすると、受け付けた DPoP proof の鍵と `jti` から作ったハッシュも、その DPoP proof を受け付ける最後の秒まで入る |
| `users` | ユーザー。パスワードのハッシュ（`password_hash`）は NULL にでき、`email` と `is_verified` 以外のクレームは `claims` 列に JSON で持つ |
| `transactions`、`authentication_requests` | 認可リクエスト 1 件の進み具合と、検証済みのパラメータ。OpenID Connect Core 1.0 が定める認可リクエストのパラメータ（`response_mode`、`prompt`、`max_age`、`claims` など）は、それぞれ `authentication_requests` の列に持つ |
| `auth_users` | トランザクションでログインしたユーザー。ログイン画面から同意画面へ渡す |
| `codes`、`access_tokens`、`refresh_tokens` | 認可コードとトークン。値そのものは保存せず、SHA-256 のハッシュで引く |
| `browser_sessions`、`consent_scopes`、`consent_grants` | SSO、`prompt=none`、`max_age` に使うブラウザセッションと、ユーザーが与えた同意。`browser_sessions` の `login_methods` 列には、済ませたログイン方式を JSON で書き込む |
| `browser_session_clients` | ブラウザセッションでログインしたクライアント（`session_id` と `client_id` の組）。ログアウトを RP に知らせる機能を有効にしたときだけ行が書き込まれ、ブラウザセッションを消すときに一緒に消される |

`schema.sql` には、Sign in with Google のための 2 つのテーブルも入っている。
`federated_identities` は Google アカウントとユーザーの対応を、`upstream_auth_requests` はログイン画面の Google ボタンに埋めた nonce を持つ。
`--enable google-login` を付けなくても作られるが、OP がこの 2 つに書き込むのは google-login を有効にしたときだけである。
`federated_identities` は、`auth_users.auth_type` を決めるために、パスワードでのログインでも読む。

ID トークンは保存しない。
RP は ID トークンを署名で検証し、OP も `id_token_hint` を署名で検証するので、DB から引く場面が無いためである。
authorization_details（RFC 9396）のテーブルは、その機能を実装するときに足す前提で、今は作っていない。

`access_tokens.acr` は、トークンに載せた acr（[認証コンテキスト（acr_values と acr）](#認証コンテキストacr_values-と-acr)を参照）を持ち、acr を決めなかったトークンでは NULL になる。

`schema.sql` の文はどれも `CREATE TABLE IF NOT EXISTS` なので、`acr` 列が加わる前の CLI で作ったデータベースに実行し直しても、列は増えない。
そのデータベースでは、新しい生成コードでトークンを発行する前に、次の文で列を足す。

```sql
ALTER TABLE access_tokens ADD COLUMN acr VARCHAR(5000);
```

`clients.payload` も、その列が加わる前の CLI で作ったデータベースには無い。
そのデータベースでは、新しい生成コードでクライアントを登録したり読んだりする前に、次の文で列を足す。

```sql
ALTER TABLE clients ADD COLUMN payload TEXT;
```

列を足しただけの行は `payload` が NULL なので、そのクライアントはこれまでどおり列の値だけで読まれる。
列の無いメタデータを持たせるには、`registerClient()` で登録し直す。

`client_auths.client_auth_type` の CHECK には、`tls_client_auth` と `self_signed_tls_client_auth` が後から加わった。
この 2 つが加わる前の CLI で作ったデータベースは、`schema.sql` を実行し直しても CHECK が古いままなので、この 2 つの方式のクライアントを登録すると `client_auths` への INSERT が失敗する。
そのデータベースでは、登録する前に OP を止め、`client_auths` と `client_secrets` を次の順で作り直す。

```sql
CREATE TABLE client_auths_copy AS SELECT * FROM client_auths;
CREATE TABLE client_secrets_copy AS SELECT * FROM client_secrets;
DROP TABLE client_secrets;
DROP TABLE client_auths;
```

ここで新しい `schema.sql` を実行し直し、2 つのテーブルを新しい CHECK で作る。続けて行を戻す。

```sql
INSERT INTO client_auths (id, client_id, client_auth_type) SELECT id, client_id, client_auth_type FROM client_auths_copy;
INSERT INTO client_secrets (id, client_auth_type, secret) SELECT id, client_auth_type, secret FROM client_secrets_copy;
DROP TABLE client_auths_copy;
DROP TABLE client_secrets_copy;
```

この手順は SQLite で確かめた。Cloudflare D1 と PostgreSQL では確かめていないので、先にデータベースの控えを取る。
この 2 つの方式のクライアントを登録しないなら、作り直さなくてよい。`--db kv` のクライアントのレコードには、移行は要らない。

`client_response_types` は列ではなくテーブルなので、そのテーブルが加わる前の CLI で作ったデータベースでも、`schema.sql` を実行し直せば作られる。
行の無いクライアントは、これまでどおり `response_type=code` だけを使える。

`browser_sessions.login_methods` は、その列が加わる前の CLI で作ったデータベースには無い。
新しい生成コードはログインのたびにこの列へ書くので、デプロイする前に、次の文で列を足す。

```sql
ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT;
```

`browser_session_clients` もテーブルなので、そのテーブルが加わる前の CLI で作ったデータベースでも、`schema.sql` を実行し直せば作られる。
新しい生成コードをデプロイする前に、`schema.sql` を実行し直す。
ブラウザセッションを消すときは、このテーブルの行も消される。
ブラウザセッションを消すのは、RP-Initiated Logout（`rp-initiated-logout`）のログアウトと、`prompt` に `login` か `select_account` を含む認可リクエストのログインである。
テーブルの無いデータベースでは、ブラウザセッションの行を消した後でこの削除が失敗し、そのリクエストはエラーになる。ログアウトでは Cookie も消えない。
ログアウトを RP に知らせる機能を有効にしていなくても、同じように失敗する。

`transactions.status` は、認可リクエストがどこまで進んだかを表す。
`/authorize` で `requested` になり、Google ボタン付きのログイン画面を出すと `upstream_pending`、ログインすると `authenticated`、認可コードを発行すると `code_issued`、そのコードをトークンに交換すると `token_issued` に進む。
Implicit Flow（`implicit-flow`）でトークンを認可エンドポイントから返したトランザクションは、コードを経ずに `token_issued` になる。
Hybrid Flow（`hybrid-flow`）のトランザクションは認可コードを発行するので `code_issued` になり、認可エンドポイントが Access Token も返したときはその保存で、返さなかったときは認可コードの交換で `token_issued` に進む。
同意の拒否や `prompt=none` のエラーのように、コードもトークンも発行せずに終わったトランザクションは `failed` になる。
OP は終わったトランザクションの行を消さず、`codes` と `access_tokens` から `transaction_id` で参照するので、どの認可リクエストからどのコードとトークンが出たかを後から追える。
期限切れの行も OP は消さないので、必要なら定期的に削除する。

### キー・バリューストア（--db kv）

`--db kv` の生成物は、キー・バリューストアに 4 つの操作だけを求める。
`get`、`set`（TTL を付けられる）、`delete` と、キーが無いときだけ値を書く `setIfAbsent` である。
値はどれも JSON の文字列で、キーの一覧は `keys.ts` にある。

Hono / Express / Fastify の `instance.ts` の末尾には、Upstash Redis の REST API（fetch だけで動き、Vercel の KV もこれに当たる）、TCP で Redis につなぐ node-redis と ioredis（Node.js だけで動き、Cloudflare Workers では動かない）、メモリ上の Map の例がある。
生成される例はバインディング（`c.env`）から Upstash の URL とトークンを読むので、Node.js で動かすなら、次のように環境変数から読む形に書き換える。
Next.js の `instance.ts` は、Upstash Redis か node:sqlite で生成したままで動く（[データの保存先（_oidc-provider/db/）](#データの保存先_oidc-providerdb)を参照）。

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

ストアには 2 つの条件がある。
1 つ目は、`setIfAbsent` を 1 回の不可分な操作にすることである（Redis の `SET NX` や、DynamoDB の条件付き書き込み）。
認可コードとリフレッシュトークンは、使ったときに使用済みの印のキーを `setIfAbsent` で書くことで 1 回限りにしている。
読んでから書く 2 段階に分けると、同じ認可コードで同時に来た 2 つのリクエストがどちらも未使用と判断し、両方にトークンが発行される。
2 つ目は、書き込みの完了後に始めた読み込みが、その書き込みを必ず見ることである。
Cloudflare Workers KV は、書き込みがほかの拠点に届くまで時間がかかり、不可分な書き込みも持たないので、どちらの条件も満たさない。
ログイン画面で発行した認可コードを、別の拠点に届いたトークンリクエストが見つけられないことがある。
Cloudflare では D1（`--db sql`）か、Durable Objects の上に作ったストアを使う。

#### キーの構成

レコードは、`--db sql` のテーブルと同じ ER モデルのエンティティごとにキーを分け、属性の名前もそろえている。
1 つのエンティティに属するものは、そのレコードの中に入れる。
たとえばクライアントのレコードは、認証の方式、シークレットのハッシュ、リダイレクト URI、grant type、スコープを持ち、1 回の `set` で書く。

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
| `browser_session:<session_id>`、`consent:<subject>:<client_id>` | ブラウザセッションと、ユーザーが与えた同意。済ませたログイン方式は、ブラウザセッションの `login_methods` に書く。前の CLI で書いたデータに `login_methods` は無いが、移行は要らない |
| `browser_session_clients:<session_id>` | ブラウザセッションでログインしたクライアントの client_id の配列。ログアウトを RP に知らせる機能を有効にしたときだけ書き込まれ、ブラウザセッションを消すときに一緒に消される。このキーが加わる前の CLI で書いたデータには無いが、無いキーは記録の無いセッションとして読まれるので、移行は要らない |

`keys.ts` には、Sign in with Google のための `federated_identity:<provider>:<sub>`（Google アカウントとユーザーの対応）と、`upstream_auth_request:<transaction_id>`、`upstream_nonce:<nonce>`（Google ボタンに埋めた nonce）も載っており、OP がこれらを書くのは google-login を有効にしたときだけである。
キーにはすべて `oidc:` が付き、リクエストから来た値（ID やサブジェクト）は URI エンコードしてから入れる。

期限のあるレコードは TTL を付けて書き、期限（`expired_at`、`exp`）もレコードの中に持つ。
ストアは読むたびにこの期限を確かめるので、期限切れのキーを遅れて消すストア（DynamoDB の TTL など）でも、期限切れのレコードは返らない。
クライアント、ユーザー、ブラウザセッション、同意は期限を持たないので、不要になったら利用者が消す。

`access_token:<hash>` のレコードは、`--db sql` の `access_tokens.acr` と同じ `acr` を持つ。
`acr` が加わる前の CLI で書いたレコードはこの属性を持たないが、移行は要らない。
そのレコードは acr の無いトークンとして読まれ、アクセストークンの期限が来ると消える。

`client:<client_id>` の `payload` も、`--db sql` の `clients.payload` と同じ値を持つ。
`payload` が加わる前の CLI で書いたレコードはこの属性を持たないが、移行は要らない。
そのクライアントは、`registerClient()` で登録し直すまで、これまでどおり項目の値だけで読まれる。

`--db kv` は、`--db sql` の UPDATE や JOIN の代わりにキーを分けて動きをそろえている。

- **トランザクションの終了**：`transaction:<id>` を残したまま、`transaction_result:<id>` を書く。`transaction:<id>` を書き直す処理はこのキーに触れないので、終わったトランザクションが再び始まることはない
- **grant 単位の失効**：`grant_access_tokens_revoked:<grant_id>` などの印のキーを書き、トークンを読むときに印を確かめる。ローテーション済みのリフレッシュトークンも、この印で読めなくなる
- **値の読み書き**：grant、同意、進行中のトランザクションの状態は、読んでから書き戻す。同じレコードを 2 つのリクエストが同時に書き換えると、片方の変更が失われることがある。grant を書き換えるのはコードとトークンを発行するリクエストで、リフレッシュは使用済みの印で 1 つしか通らないので、同じ grant が同時に書き換わることは無い。同意は、1 人のユーザーが 1 つのクライアントを 2 つのタブで同時に認可したときに同時に書き換わりうる。失われるのがスコープならユーザーにもう一度同意を求め、grant の ID なら `revokeConsentAndTokens()` がその grant を失効しない

### クライアントのスコープ

スコープを登録したクライアント（`--db sql` は `client_scopes` の行、`--db kv` はクライアントのレコードの `scopes`）は、登録外のスコープを要求すると `invalid_scope` で拒否される。
`/authorize` のほか、Device Authorization Grant と CIBA の要求も同じ規則で検証する。
`openid` や `offline_access` も、要求させるなら登録する。
スコープを登録していないクライアントには制限を掛けず、OP が受け付けるスコープをすべて要求できる。

検証は core の `validateClientScope()` が `ClientInfo.scope`（RFC 7591 §2 の `scope`）を見て行うので、`--db` を使わない場合も、`registerClient()` に渡すクライアントに `scope` を書けば同じ制限が掛かる。
`scopes.ts` の `resolveGrantableScopes()` は、この検証を通った後で、ユーザーごとにスコープを絞る場所として残る。

### クライアントとユーザーの登録

生成した直後の OP には、クライアントもユーザーも登録されていない。
クライアントは、`db/clients.ts` の `registerClient()` で `db/` に入れる（`db/index.ts` からも import できる）。
同じ client_id で呼び直すと、前の登録を置き換える。
`--db sql` と `--db kv` では、同じ値で呼び直しても DB の中身は変わらないので、複数のインスタンスが起動時に同時に呼んでもよい。
`--db` 無しの `db/` はメモリなので、起動のたびに登録する。
Hono（Node.js）、Express、Fastify なら、起動時に次のように登録できる。

```typescript
import { createDatabase, registerClient, registerUser } from './oidc-provider/db/index.js';

const db = createDatabase();
await registerClient(db, {
  clientId: 'my-client',
  clientSecret: '...',
  redirectUris: ['https://client.example.com/callback'],
  grantTypes: ['authorization_code', 'refresh_token'],
  tokenEndpointAuthMethods: ['client_secret_basic'],
});
await registerUser(db, {
  sub: 'alice',
  email: 'alice@example.com',
  email_verified: true,
  name: 'Alice',
  password: process.env.ALICE_PASSWORD,
});
```

Hono（Cloudflare D1）では、管理用のスクリプトから `registerClient()` を呼ぶか、`hashClientSecret()` で作ったハッシュを使って `INSERT` 文で登録する。
Workers はリクエストの処理中にしか D1 を使えないので、起動のたびに登録するなら、isolate ごとの最初のリクエストで行う（`samples/hono-cloudflare` の `src/app.ts`）。
Next.js は、`instrumentation.ts` の `register()` で登録する（[クライアントとユーザーの登録（instrumentation.ts）](#クライアントとユーザーの登録instrumentationts)を参照）。
`--db sql` と `--db kv` では、テーブルの列やレコードの項目に無い登録メタデータ（`defaultMaxAge`、`idTokenSignedResponseAlg`、`userinfoSignedResponseAlg` や、ciba の `backchannelTokenDeliveryMode`、dpop の `dpopBoundAccessTokens`、mtls の `tlsClientCertificateBoundAccessTokens` のように機能が `RegisteredClient` に足すメタデータ）を `payload`（`--db sql` は `clients.payload` 列）に JSON で保存し、クライアントを読むときにそのまま返す。
JSON で表せない値（関数など）は残らない。
`clientSecret` と公開鍵（`keys`）は `payload` に入れない。
クライアントの公開鍵は `RegisteredClient` に入れず、鍵を使う処理が用途ごとに読む（`--db sql` は `client_jwks` から。[クライアントの公開鍵](#クライアントの公開鍵)を参照）。

ユーザーは、`db/users.ts` の `registerUser()` で `db/` に入れる。
`password` を渡すと PBKDF2（HMAC-SHA256、100,000 回）のハッシュを保存し（`--db sql` は `password_hash` 列）、渡さなければハッシュを持たない（`--db sql` は NULL）。
反復回数は Cloudflare Workers の上限に合わせた値で、上限の無い環境では `users.ts` の `PASSWORD_HASH_ITERATIONS` で上げられる。
ハッシュには回数とソルトも記録しているので、回数を上げても既存のハッシュはそのまま検証できる。

ログインフォームのユーザー名は、ユーザーの ID（`--db sql` は `users.id`、`--db kv` は `user:<id>` のキー、`--db` 無しは `registerUser()` に渡した `sub`）と照合する。
メールアドレスでログインさせる場合、`--db sql` では `stores.ts` の `authenticate()` が引く列を `email` に変え、`--db kv` ではメールアドレスからユーザーの ID を引くキーを足す。
パスワードの無いユーザーは、ログインフォームでは認証できない。
TOTP やパスキーなど、パスワードのほかの方式を使うときは、[ログイン方式と多要素認証](#ログイン方式と多要素認証)を参照。
試用のための開発用ユーザー（testuser と otheruser）は `development.ts` にあり、`registerDevelopmentUsers(db)` を呼んだときだけ登録される。
パスワードはどちらも `password` なので、本番の DB には登録しない。
生成コードはこれを呼ばないので、そのユーザーでログインを試すときは自分で呼ぶ（`samples/*` はどれも、起動時か最初のリクエストで `registerDevelopmentUsers()` か `registerUser()` を呼んで登録している）。

Sign in with Google のユーザーはパスワードを持たず、Google の `sub`（Federated_identity の `provider_sub`）で同じ人かを判断して、初めてのログインでランダムな ID のユーザーを作る。
メールアドレスは Google アカウント側で変えられるので、同じ人かの判断には使わない。

### stores.ts を書き換えるときに保つ動き

`stores.ts` を ORM のクエリや別のストアの API で書き直してもよいが、エンドポイントと `resolvers.ts` が頼っている次の動きは保つ必要がある。

1. `ProviderStores` の型（メソッド名、引数、戻り値）を変えない。
2. `authCodeStore.consume` と `refreshTokenStore.consume` は、使用済みにする操作を 1 回の不可分な操作で行い、使用済みにできなければ `TokenError`（`invalid_grant`）を投げる。
3. 認可コードとトークンの `consume` は、レコードを消さない。使用済みの認可コードとローテーション済みのリフレッシュトークンを読めるように残し、再利用を見つけてその grant のトークンを失効させるためである。
4. `get` は、期限の切れたレコードを返さず、使用済みのレコードは返す。
5. `revokeByGrantId` は、その grant のローテーション済みのリフレッシュトークンも失効させる。
6. `hasConsent` は、要求されたスコープがすべて同意済みのときだけ `true` を返す。
7. 認可コードとトークンは、SHA-256 のハッシュで保存して引く。元の値は保存しない。
8. `transactionStore.get` は、進行中（`requested`、`upstream_pending`、`authenticated`）のトランザクションだけを返す。`delete` はレコードを消さずにトランザクションを終わらせ、状態を `failed` にする。そのトランザクションから認可コードを発行すると `code_issued` になる。その認可コードを交換したときと、Implicit Flow が認可エンドポイントから返すトークンを `recordTokenIssued` が記録したときに、`token_issued` になる。
9. トランザクション、認可コード、アクセストークン、リフレッシュトークンのストアは、`store.ts` の型に無い項目も保存して `get` で返す。
10. `--db sql` の `parStore.consume` は、PAR で受け取ったリクエストを 1 つの文で読んで消す。

2 の例を挙げる。
`--db sql` は「`is_used` が FALSE の行だけを TRUE にする」を 1 回の `UPDATE` で行い、`--db kv` は使用済みの印のキーを `setIfAbsent` で書く。
読んでから書く 2 段階に分けると、同じ認可コードで同時に来た 2 つのリクエストがどちらも未使用と判断し、両方にトークンが発行される。

トランザクション、認可コード、アクセストークン、リフレッシュトークンのストアは、受け取ったレコードの項目を、`store.ts` の型に無いものも含めて保存し、そのまま返す（`--db sql` と `--db kv` は、専用の列や項目の無い値を `payload` に JSON で持つ）。
例外は認可コードとアクセストークンの `transactionId` である。レコードがどのトランザクションから来たかをストアに伝える値で、ストアはトランザクションの状態の記録に使い、返さなくてよい（`--db sql` と `--db kv` は返さない）。
型に無い項目の一つが、鍵や証明書への束縛の確認 `cnf`（`token-binding.ts`）で、`dpop` と `mtls` の束縛の検査はこれを読み、`cnf` の無いレコードを束縛の無いものとして扱う。
`cnf` を落とすストアでは、鍵に束縛した認可コードとリフレッシュトークンが DPoP proof 無しで使え、証明書に束縛したリフレッシュトークンが証明書無しで使え、鍵や証明書に束縛したアクセストークンが束縛の無いトークンとして通る。
`stores.ts` を書き直すときも、自前の `ProviderStores` を使うときも同じである。

PAR、Device Authorization Grant、CIBA、動的クライアント登録のストアは、`--db` を付けてもメモリのままである（`features/<id>/store.ts`。Next.js は `_oidc-provider/features/<id>/store.ts`）。

## 生成後のセットアップ

1. ProviderConfig と署名鍵を、環境変数や秘密情報の保存先から `applyOidc` の `config` と `signingKeyProvider` に渡す
2. データの保存先を決める。`--db` 無しのメモリは試用とテストに限る。`--db` 付きで生成した場合は `db/instance.ts` の `createDatabase()` を書き、`--db sql` なら `db/schema.sql` を DB に適用する。自前のストアを使うなら、`store.ts` の `ProviderStores` を実装して `storage` に渡す（[stores.ts を書き換えるときに保つ動き](#storests-を書き換えるときに保つ動き)を保つ）
3. `db/clients.ts` の `registerClient()` と `db/users.ts` の `registerUser()` でクライアントとユーザーを登録する（[クライアントとユーザーの登録](#クライアントとユーザーの登録)を参照）
4. `config.ts` の既定値と `development.ts` の開発用ユーザーは、ローカル検証専用として扱う
5. 依存をインストールしてサーバーを起動する（例: `pnpm add hono`。Express と Fastify も画面のために `hono` を入れる。core は生成コードの `core/` にあるので入れない。`--enable` した機能の package は、`generate` の最後に表示されるコマンドに入っている）

Next.js では、設定と署名鍵を `_oidc-provider/provider.ts` で組み立て（設定は環境変数から読む）、クライアントとユーザーを `instrumentation.ts` で登録する。`provider.ts` の署名鍵はサーバーの起動時に生成するので、再起動すると発行済みのトークンは検証できなくなり、インスタンスの間でも鍵は共有されない。複数のインスタンスで動かす前に、固定の鍵を読み込むように書き換える。

署名鍵は `SigningKeyProvider`（`getSigningKeys()` で鍵の配列を返す）として注入する。配列の先頭の鍵が新しいトークンの署名に使われ、すべての鍵が JWKS で公開される。ローテーションでは新しい鍵を先頭に置き、古い鍵はそれで署名したトークンが失効するまで後ろに残す。`createCachedSigningKeyProvider()`（core 提供）でラップすると、TTL 付きキャッシュで鍵ローテーションに追随できる。

```typescript
import { applyOidc } from './oidc-provider/hono.js'; // Express は express.js、Fastify は fastify.js

applyOidc(app, {
  config: { issuer: 'http://localhost:3000' },
  signingKeyProvider: yourSigningKeyProvider,
  // 自前のストアを使うときだけ渡す。省略すると db/ のストアを使う
  storage: yourProviderStores,
});
```

`storage` には、`ProviderStores` のほか、リクエスト（`ProviderRequest`）を受け取って `ProviderStores` を返す関数（`edge.ts` の `ProviderStoresFactory`）も渡せる。本リポジトリの `samples/*` はどれも `--db` で生成しており、`db/instance.ts` の実例を参照できる（`samples/nextjs-vercel` は `--db kv` で Upstash Redis とローカルの node:sqlite、ほかは `--db sql` で node:sqlite と Cloudflare D1）。

## ライセンス

MIT
