# @maronn-openid-connect/google-login

Sign in with Google（Google Identity Services、以下 GIS）の redirect mode を、`@maronn-openid-connect/core` で組んだ OpenID Provider のログイン手段として使うための拡張パッケージ。

## 位置づけ

- **core と組み合わせて使う。単体では使わない。** Google のログイン結果を core の認証トランザクション（`getAuthTransaction` → 認証セッションの確立 → 同意 → `completeAuthTransaction`）へ接続するための部品で、OP 本体の機能は持たない
- **CLI 生成コードから呼び出す想定で API を切っている。** core と同じく HTTP の配線（ルーティング・本文解析・Cookie の発行）は呼び出し側の責務とし、このパッケージは検証と設定のステップ関数だけを提供する。`@maronn-openid-connect/cli` の `--enable google-login` で生成コードに組み込まれる（[CLI での利用](#cli-での利用)）。CLI を使わない場合の配線例は [生成コードへの配線](#生成コードへの配線)
- **UI は生成しない。** ログイン画面に何を置くかは [フロント側の設定](#フロント側の設定ログイン画面に置くもの) に書いてあるとおりで、描画はプレーン HTML / React / Vue など利用側の方法で行う。パッケージが提供するのは、忘れると動かない・安全でなくなる設定（`data-ux_mode="redirect"` / `data-login_uri` / `data-nonce`）を必ず含んだ `g_id_onload` の属性オブジェクトを組み立てる `buildGoogleSignInAttributes` だけで、Node 非依存のサブパス `@maronn-openid-connect/google-login/sign-in` から import する（ブラウザ向けバンドルや React の client component に google-auth-library を引き込ませないため）
- **ID トークンの検証は Google 公式の [`google-auth-library`](https://github.com/googleapis/google-auth-library-nodejs) に委ねる。** 公開鍵の取得とローテーション追随、署名・`iss`・`aud`・`exp` の検証はライブラリが行い、Google 側の仕様変更にはライブラリの更新で追随する。このパッケージが自前で持つのは、redirect mode の POST の読み取り、Double Submit Cookie の検証、core の認証トランザクションへの束縛、ログイン画面のボタン生成だけ
- **Node.js 22 以上限定。** `google-auth-library` が Node.js の API を前提にするため、core / experimental と違い Cloudflare Workers などのエッジランタイムでは動かない。production 依存に外部ライブラリを持つのはモノレポ内でこのパッケージだけ
- **core は peerDependency**（`>=0.3.0 <1.0.0`）。experimental と同じ理由で `dependencies` には置かない（アプリ内の core のインスタンスを 1 つに保つため。[RELEASE.md](../../RELEASE.md)「バージョニング方針」）

## 参照ドキュメント

実装は次の 2 つの Google のドキュメントに従う。

- [Google ログインからの移行 — redirect mode](https://developers.google.com/identity/gsi/web/guides/migration?hl=ja#redirect-mode_1): `ux_mode: 'redirect'` では、ユーザーがアカウントを選ぶとブラウザが `login_uri` へ ID トークンを POST する
- [サーバーサイドで Google ID トークンを検証する](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token?hl=ja): 検証条件（署名・`aud`・`iss`・`exp`、任意で `hd`）、Node.js では `google-auth-library` の `verifyIdToken` を使うこと、`g_csrf_token` による Double Submit Cookie の CSRF 対策

## 全体の流れ

```
RP ──(認可リクエスト)──> OP /authorize        core: 認可リクエスト検証のステップ関数 → createAuthTransaction
                          │
                          └─> OP /login（GET。transaction_id は生成コードの HttpOnly Cookie で届く）
                                issueGoogleLoginNonce       … nonce → transaction_id をストアに保存（サーバー側）
                                buildGoogleSignInAttributes … g_id_onload の属性（data-ux_mode="redirect" / data-login_uri / data-nonce）
                                画面側がその属性で g_id_onload と g_id_signin を描画（HTML / React / Vue）
                          │
ユーザーが Google でアカウントを選択（GIS クライアントが g_csrf_token Cookie を設定）
                          │
Google ──(POST credential, g_csrf_token, select_by)──> OP login_uri（例: /login/google）
                                handleGoogleLoginRedirect
                                  1. parseGoogleCsrfTokenCookie / parseGoogleRedirectCredential / validateGoogleCsrfToken
                                  2. verifyGoogleIdToken … google-auth-library（署名 → aud → iss → exp）+ 任意の hd / email_verified
                                  3. consumeGoogleLoginNonce … ID トークンの nonce から transaction_id を復元（単回使用）
                                core: getAuthTransaction(transactionId)
                                resolveGoogleLoginSubject … Google アカウント → OP の subject
                                以降はユーザー名 + パスワードのログインと同じ（セッション確立 → /consent）
```

Google の POST には `credential` と `g_csrf_token` しか入らず、`login_uri` は Google Cloud コンソールに登録した URI と完全一致させる必要がある（クエリでトランザクション ID を運べない）。そこで GIS の `data-nonce` に載せた nonce が ID トークンの `nonce` クレームとして返ることを使い、検証を通ったトークンの `nonce` で認証トランザクションを引く。nonce は CSPRNG 由来（32 バイト）で、引いた時点で削除する。

## インストール

```bash
pnpm add @maronn-openid-connect/core @maronn-openid-connect/google-login
```

`google-auth-library` は本パッケージの `dependencies` に入っているので、別途追加する必要はない。

エントリポイントは 2 つある。

| import 元 | 役割 | 動く環境 |
|---|---|---|
| `@maronn-openid-connect/google-login` | サーバー側: `login_uri` に届いた POST の処理、ID トークン検証、nonce の発行と消費 | Node.js 22 以上 |
| `@maronn-openid-connect/google-login/sign-in` | フロント側: `g_id_onload` の属性の組み立てと HTML 文字列化、GIS の定数 | どこでも（依存なし。ブラウザ / React / Vue / エッジ可） |

## Google Cloud コンソール側の設定

1. OAuth 2.0 クライアント ID（種類: ウェブ アプリケーション）を作成する
2. **承認済みの JavaScript 生成元**に、ログイン画面を配信するオリジン（例: `https://op.example.com`）を登録する
3. **承認済みのリダイレクト URI**に、ID トークンの POST 先（`loginUri` に渡す値。例: `https://op.example.com/login/google`）を登録する。GIS はこの値と `data-login_uri` の完全一致を要求する

`login_uri` はログイン画面と同一サイトに置く。GIS クライアントが `g_csrf_token` Cookie をログイン画面のドメインに設定し、同じ値を POST 本文にも入れるため、別サイトでは Cookie が届かず Double Submit Cookie の検証に失敗する。

## フロント側の設定（ログイン画面に置くもの）

Google のドキュメント（redirect mode）どおり、ログイン画面には次の 3 つを置く。これだけで、ユーザーがアカウントを選ぶとブラウザが `login_uri` へ ID トークンを POST する。

```html
<!-- 1. GIS クライアント -->
<script src="https://accounts.google.com/gsi/client" async></script>

<!-- 2. 設定。id は g_id_onload 固定 -->
<div id="g_id_onload"
     data-client_id="<OAuth クライアント ID>"
     data-ux_mode="redirect"
     data-login_uri="https://op.example.com/login/google"
     data-nonce="<サーバーで issueGoogleLoginNonce が発行した nonce>"
     data-login_hint="<任意: OIDC の login_hint>"
     data-hd="<任意: Google Workspace のドメイン>"></div>

<!-- 3. ボタン。class は g_id_signin 固定。見た目は GIS のボタン属性で自由に -->
<div class="g_id_signin" data-type="standard" data-theme="outline" data-size="large"></div>
```

| 属性 | 値 | 忘れると |
|---|---|---|
| `data-ux_mode` | `redirect` 固定 | popup mode になり、ID トークンが `login_uri` に届かない |
| `data-login_uri` | Google Cloud コンソールに登録したリダイレクト URI と完全一致 | Google が POST を拒否する |
| `data-nonce` | リクエストごとにサーバーで発行した値 | ID トークンに `nonce` が入らず、`login_uri` 側でどの認証トランザクションか分からない（`consumeGoogleLoginNonce` が 400 にする） |

これらを手で書くと `nonce` の埋め忘れが起きやすいので、`@maronn-openid-connect/google-login/sign-in` の `buildGoogleSignInAttributes` で `g_id_onload` の属性オブジェクトを組み立てる。3 つの必須属性は必ず含まれ、キーは GIS の属性名そのものなので、描画方法を問わずそのまま渡せる。

```typescript
import { buildGoogleSignInAttributes, GOOGLE_GSI_CLIENT_SCRIPT_URL } from '@maronn-openid-connect/google-login/sign-in';

// サーバー側で nonce を発行してから（issueGoogleLoginNonce）、画面へ渡す
const googleSignIn = buildGoogleSignInAttributes({
  clientId: process.env.GOOGLE_CLIENT_ID!,
  loginUri: 'https://op.example.com/login/google',
  nonce,
  loginHint: transaction.loginHint, // 任意
});
// => { id: 'g_id_onload', 'data-client_id': '…', 'data-ux_mode': 'redirect', 'data-login_uri': '…', 'data-nonce': '…', 'data-login_hint': '…' }
```

プレーン HTML（文字列テンプレート）:

```typescript
import { googleSignInAttributesToHtml } from '@maronn-openid-connect/google-login/sign-in';

const html = `
  <script src="${GOOGLE_GSI_CLIENT_SCRIPT_URL}" async></script>
  <div ${googleSignInAttributesToHtml(googleSignIn)}></div>
  <div class="g_id_signin" data-type="standard"></div>
`;
```

React（Next.js の App Router なら `<Script>` は `next/script`）:

```tsx
<script src={GOOGLE_GSI_CLIENT_SCRIPT_URL} async />
<div {...googleSignIn} />
<div className="g_id_signin" data-type="standard" />
```

Vue:

```vue
<div v-bind="googleSignIn" />
<div class="g_id_signin" data-type="standard"></div>
```

`data-auto_select` / `data-context` などの他の GIS 属性は要素側で足す（`{ ...googleSignIn, 'data-context': 'signin' }`）。ログイン画面に Content-Security-Policy を設定している場合は `GOOGLE_SIGN_IN_CSP_SOURCES` の値を各ディレクティブに追加する。

## 提供機能（API 概要）

### フロント側（`@maronn-openid-connect/google-login/sign-in`）

| API | 役割 |
|---|---|
| `buildGoogleSignInAttributes` | `g_id_onload` 要素の属性オブジェクトを組み立てる。`data-ux_mode="redirect"` / `data-login_uri` / `data-nonce` を必ず含め、`data-login_hint`（OIDC の `login_hint`）/ `data-hd` は指定時のみ |
| `googleSignInAttributesToHtml` | 属性オブジェクトを HTML 文字列テンプレート用の `name="value"` 列にする（値はエスケープ、`undefined` は省く） |
| `assertGoogleLoginUri` | `loginUri` が GIS の条件（絶対 URL・HTTPS・fragment 無し。localhost のみ HTTP 可）を満たすことを検証する |
| `GOOGLE_GSI_CLIENT_SCRIPT_URL` / `GOOGLE_SIGN_IN_ONLOAD_ID` / `GOOGLE_SIGN_IN_BUTTON_CLASS` | GIS のスクリプト URL と、`g_id_onload` / `g_id_signin` の要素名 |
| `GOOGLE_SIGN_IN_CSP_SOURCES` | ログイン画面に Content-Security-Policy を設定している場合に各ディレクティブへ足す GIS のソース |

### ログイン画面のサーバー側

| API | 役割 |
|---|---|
| `issueGoogleLoginNonce` | 認証トランザクション ID に対応する nonce を発行し、`GoogleLoginNonceStore` に保存する（TTL はトランザクションの `expiresAt` まで）。画面を描画するたびに発行し、`buildGoogleSignInAttributes` の `nonce` に渡す |

### login_uri（redirect mode の POST 先）

| API | 役割 |
|---|---|
| `handleGoogleLoginRedirect` | 下記ステップ関数を Google のドキュメントの順序で呼び出す合成関数。`transactionId`（core の `getAuthTransaction` に渡す）と検証済みの Google アカウントを返す |
| `parseGoogleCsrfTokenCookie` | `Cookie` ヘッダーから `g_csrf_token` を取り出す |
| `parseGoogleRedirectCredential` | POST 本文（`Record` / `URLSearchParams` / `FormData`）から `credential` / `g_csrf_token` / `select_by` を取り出す |
| `validateGoogleCsrfToken` | Double Submit Cookie 検証（Cookie 無し → 本文無し → 不一致の順で拒否。比較は constant-time） |
| `consumeGoogleLoginNonce` | 検証済み ID トークンの `nonce` からログイン試行の記録を引き、同時に削除する（単回使用） |
| `resolveGoogleLoginSubject` | `GoogleAccountResolver` で Google アカウントを OP の subject に対応付ける。未連携なら `account_not_linked` |

### ID トークンの検証

| API | 役割 |
|---|---|
| `verifyGoogleIdToken` | verifier で検証（下記）したあと、任意の `hostedDomain` / `requireVerifiedEmail` / `expectedNonce` を確認して `GoogleIdTokenPayload`（`google-auth-library` の `TokenPayload`）を返す |
| `createGoogleIdTokenVerifier` | `google-auth-library` の `OAuth2Client.verifyIdToken` で検証する verifier を作る。ライブラリが Google の公開鍵を取得して `Cache-Control` の間キャッシュし、署名・`aud`（複数可）・`iss`・`exp` / `iat` を検証する。`OAuth2Client` のオプション（`transporter` / `endpoints` など）や既存のインスタンスを渡せる |
| `getDefaultGoogleIdTokenVerifier` | プロセスで共有する既定の verifier（初回に生成）。`verifier` を省略したときに使われる。公開鍵のキャッシュは `OAuth2Client` が持つので、検証のたびに作り直さない |
| `validateGoogleHostedDomain` | 任意。`hd` が許可した Google Workspace のドメイン（のいずれか）と一致する |
| `validateGoogleEmailVerified` | 任意。`email_verified` が `true`（メールでユーザーを対応付ける構成向け） |
| `validateGoogleIdTokenNonce` | 任意。`nonce` が期待値と一致する（nonce をストアではなく Cookie やセッションで持つ構成向け） |

`GoogleIdTokenVerifier` はインターフェースなので、テストや特殊な環境では差し替えられる。

### エラー

`GoogleLoginError`（`code: GoogleLoginErrorCode`、`httpStatusCode`）。core の `AuthTransactionError` と同じ形なので、生成コードは同じ catch 節で扱える。

| `httpStatusCode` | 対象 |
|---|---|
| 400 | `credential` 無し、`g_csrf_token` の Cookie 無し / 本文無し / 不一致、`nonce` 無し・未発行・使用済み・期限切れ |
| 401 | `invalid_id_token`: `google-auth-library` が ID トークンを受け入れなかった（形式・署名・`iss`・`aud`・`exp` / `iat`）。ライブラリのエラーは `cause` に入り、`message` はそのまま |
| 403 | トークンは正しいが受け入れない（`hd` 不一致、`email_verified` でない、OP のユーザーに未連携） |
| 503 | `signing_key_unavailable`: Google の公開鍵を取得できない（ライブラリのエラーは `cause`） |

## CLI での利用

```bash
maronn-oidc generate <hono|express|fastify|nextjs> --enable google-login
pnpm add @maronn-openid-connect/core @maronn-openid-connect/google-login
```

`google-login` は CLI の**拡張機能**（Optional / Experimental とは別カテゴリ。既定では無効）で、有効にすると生成コードに次の機能のファイルが加わり、有効な機能の一覧（`features/enabled.ts`、Next.js は `_oidc-provider/features/enabled.ts`）に `googleLogin` が 1 行増える。それ以外の生成物は無効時と同じで、ログイン画面や `config.ts` などの OP 本体は、機能のフック（`routes` / `context` / `config` / `loginMethods`）と、機能のディレクトリからの型の拡張（`declare module`）を通して google-login を取り込む。生成コードは CLI が `apps/hono`（Hono / Express / Fastify）と `apps/nextjs`（Next.js）から写したもので、パスは Hono / Express / Fastify では出力先（`oidc-provider/`）から、Next.js では `app/` からの相対パス。

| 生成物 | 内容 |
|---|---|
| `features/google-login/config.ts` | `GoogleLoginConfig`（`clientId` / 任意の `hostedDomain` / `requireVerifiedEmail`）。`declare module` で `config.ts` の `ProviderConfig` に `googleLogin?` を足す。`config.googleLogin` が未設定ならボタンは出ず、`/login/google` は 404 |
| `features/google-login/feature.ts` | 機能の宣言。`routes` で `POST /login/google` をマウントし、`context` でリクエストごとに nonce ストア、`googleIdTokenVerifier`（既定は `getDefaultGoogleIdTokenVerifier()`）、`googleAccountResolver`（既定は `userStore.linkFederatedIdentity` による JIT 登録）を入れ、`loginMethods` でボタンをログイン画面に足す。`declare module` で `app.ts` の `OidcProviderOptions` に `googleIdTokenVerifier?` / `googleAccountResolver?` を足す |
| `features/google-login/sign-in.ts`、`login-method.tsx`、`views.tsx` | ログイン画面のボタン。`sign-in.ts` の `buildGoogleSignIn()` がトランザクションに束縛した nonce を `issueGoogleLoginNonce` で発行して `g_id_onload` の属性を組み立て、`views.tsx` の `googleSignInButton` が GIS の 3 要素（スクリプト / `g_id_onload` / `g_id_signin`）を書き出す。ログイン画面では、`describe-login-screen` のステップが `login-method.tsx` の `describe()`（`buildGoogleSignIn()` を呼ぶ）で属性を集め、`endpoints/login/page.tsx` が `render()`（`googleSignInButton` で描く）でパスワードフォームの下に置く。`googleSignInButton` は `declare module` で `Views` に足したメンバーなので、`createApp()` / `applyOidc()` の `views` で差し替えられる |
| `features/google-login/endpoints/login-google/` | `login_uri`（`POST /login/google`）。`page.ts` は、`config.googleLogin` が未設定ならフォームを読まずに 404 を返し、設定されていればフォームの `credential` と `g_csrf_token` を読んで `pipeline.ts` の `completeGoogleLogin()` を呼ぶ。`completeGoogleLogin()` は `steps/` を `verify-google-callback`（`handleGoogleLoginRedirect` → `resolveGoogleLoginSubject`）→ `load-transaction` → `discard-session-for-fresh-login` → `establish-session` → `hand-off-to-consent` の順に実行して `/consent` へ進む。後ろの 4 つはパスワードログインのステップ（`endpoints/login/steps/`）そのもの。ステップは依存と、`request.ts` のマッパーが取り出した `Cookie` ヘッダー、`page.ts` が読んだフォームの値を受け取る。失敗は OP のエラー画面（`pages/errors.tsx`）に `GoogleLoginError` の `httpStatusCode` で表示する |
| `features/google-login/store.ts` | パッケージの `GoogleLoginNonceStore` を `db/` の `upstreamLoginStore` の上に作る `createGoogleLoginNonceStore()` と、検証済みの Google アカウントを Federated_identity にする `googleAccountToFederatedIdentity()` |
| Next.js: `_oidc-provider/features/google-login/` | `config.ts` は Hono と同じ（`GoogleLoginConfig` と、`declare module` による `ProviderConfig.googleLogin?`）。`feature.ts` は、`GOOGLE_CLIENT_ID` / `GOOGLE_HOSTED_DOMAIN` を読む `readGoogleLoginConfig()`（`GOOGLE_CLIENT_ID` が無ければ未設定）の結果を `config` のフックで設定に重ね、`context` のフックで nonce ストア、`googleIdTokenVerifier`（既定は `getDefaultGoogleIdTokenVerifier()`）、`googleAccountResolver`（既定は `userStore.linkFederatedIdentity` による JIT 登録）を依存に加え、`loginMethods` でボタンを足す。`sign-in.ts`（nonce の発行とボタンの属性）と `store.ts` は Hono と同じ。`login-method.tsx` はログイン画面（`login/page.tsx`）のボタンで、`describe()` が `buildGoogleSignIn()` の属性を返し、`render()` が `next/script` の `<Script>` と `<div {...googleSignIn} />` で描画する |
| Next.js: `(google-login)/login/google/route.ts` | `login_uri` の Route Handler（Node.js ランタイム）。署名鍵を読み込めなければ 503、`config.googleLogin` が未設定ならフォームを読まずに 404 で応答する。それ以外は、Hono と同じステップ（`_oidc-provider/features/google-login/endpoints/login-google/steps/`）を同じ順に呼んで `/consent` へ 302 でリダイレクトし、OP のセッションの Cookie を `Set-Cookie` で付ける。ステップは、`dependencies()` が返す依存（nonce ストア、`googleIdTokenVerifier`、`googleAccountResolver` は `feature.ts` の `context` が加えたもの）と、共有のマッパー（`login-google/request.ts`）が取り出した `Cookie` ヘッダー、同じディレクトリの `request.ts` がフォームから取り出した `credential` と `g_csrf_token` を受け取る。ステップの並びは `endpoint.ts` にある。失敗は OP のエラーページ `oidc-error/page.tsx` へ 303 でリダイレクトして表示する |

生成コードは `config.googleLogin` が無いときはボタンを描画せず `/login/google` を 404 で閉じるので、まず生成だけしておき、Google Cloud コンソールの準備ができてから `clientId` を渡す（Next.js では `GOOGLE_CLIENT_ID` を設定する）、という順でも動く。`login_uri` は `new URL('/login/google', config.issuer)` で組み立てるため、Google 側には `<issuer>/login/google` を登録する。

Google アカウントはパスワードのユーザーとは別に扱われる。保存先の種類（`--db` 無しのメモリ、`--db sql`、`--db kv`）によらず、初めてのログインでランダムな ID のユーザーを作ってそれを subject にし、Google の sub は Federated_identity（`--db` 無しは `db/` のメモリ、`--db sql` は `federated_identities` テーブル、`--db kv` は `federated_identity:` のキー）に記録して同じ人かの判断に使う（`email` は変わりうるので識別子にしない）。ログイン画面で発行した nonce も `db/` の `upstreamLoginStore`（`--db sql` は `upstream_auth_requests` テーブル、`--db kv` は `upstream_auth_request:` と `upstream_nonce:` のキー）に置く。Next.js の保存先は `_oidc-provider/db/` で、中身は同じ。`name` / `given_name` / `family_name` / `picture` / `locale` / `email` / `email_verified` は ID トークンからそのままクレームに写す。既存ユーザーと紐付けたい場合は、Hono / Express / Fastify では `applyOidc(app, { googleAccountResolver })`（`createApp()` も同じオプションを受け取る）で、Next.js では `_oidc-provider/features/google-login/feature.ts` の `context` が返す `googleAccountResolver` を書き換えて差し替える。

配線済みの実例は本リポジトリの `samples/express-flyio` / `samples/fastify-flyio` / `samples/nextjs-vercel`（いずれも `GOOGLE_CLIENT_ID` を設定すると有効化）を参照。`samples/hono-cloudflare` は Cloudflare Workers 向けで `google-auth-library` が動かないため有効にしていない。

## 生成コードへの配線

CLI を使わずに組み込む場合の例。`--enable google-login` の生成コードは同じ処理を、前節の表のとおりボタン（`features/google-login/sign-in.ts` と `login-method.tsx`）と `login_uri` のステップ（`features/google-login/endpoints/login-google/steps/`）に分けて持つ。ここでは生成コードのログインのステップと同じ材料（`ProviderStores` の `transactionStore` / `authSessionStore` / `browserSessionStore` と `views`）を使って、GET のログイン画面にボタンを足し、`login_uri` のルートを 1 つ追加する。以下は Hono の例。

```typescript
import { Hono } from 'hono';
import { getAuthTransaction, generateRandomString } from '@maronn-openid-connect/core';
import {
  handleGoogleLoginRedirect,
  issueGoogleLoginNonce,
  resolveGoogleLoginSubject,
  GoogleLoginError,
  type GoogleAccountResolver,
  type GoogleLoginNonceRecord,
  type GoogleLoginNonceStore,
} from '@maronn-openid-connect/google-login';
import {
  buildGoogleSignInAttributes,
  type GoogleSignInAttributes,
} from '@maronn-openid-connect/google-login/sign-in';
// アプリ側の OP のストアとセッション Cookie、issuer。CLI の生成コードでは ProviderStores（db/ の
// createProviderStores()）の同名のストアと、cookies.ts の buildSessionCookie() にあたる
import { transactionStore, authSessionStore, browserSessionStore, userStore } from './stores.js';
import { buildSessionCookie } from './cookies.js';
import { issuer } from './config.js';

const googleLoginConfig = {
  clientId: process.env.GOOGLE_CLIENT_ID!,
  // Google Cloud コンソールの「承認済みのリダイレクト URI」と完全一致させる
  loginUri: new URL('/login/google', issuer).toString(),
};

// nonce → transaction_id の記録。core の AuthTransactionStore と同じ KV 契約
// （ここではインメモリ。TTL の扱いは consumeGoogleLoginNonce が期限を見るので省いてよい）。
// CLI の生成コードは features/google-login/store.ts で、db/ の upstreamLoginStore の上に作る
const nonceRecords = new Map<string, GoogleLoginNonceRecord>();
const googleLoginNonceStore: GoogleLoginNonceStore = {
  async get(key) {
    return nonceRecords.get(key) ?? null;
  },
  async put(key, record) {
    nonceRecords.set(key, record);
  },
  async delete(key) {
    nonceRecords.delete(key);
  },
};

// Google アカウント → OP の subject。sub をキーにし、email はキーにしない。
// findByGoogleSubject はアプリ側のユーザーストアに用意する（CLI の生成コードは代わりに
// userStore.linkFederatedIdentity で、初めてのログインのときにユーザーを作る）
const googleAccountResolver: GoogleAccountResolver = {
  async resolveSubject(account) {
    return (await userStore.findByGoogleSubject(account.sub))?.sub ?? null;
  },
};

export const googleLoginApp = new Hono();

// ログイン画面（GET /login）の描画に渡す g_id_onload の属性。描画そのもの
// （HTML / React / Vue）は views 側で行う（「フロント側の設定」を参照）
export async function googleSignInFor(transactionId: string): Promise<GoogleSignInAttributes> {
  const transaction = await getAuthTransaction(transactionId, transactionStore);
  const nonce = await issueGoogleLoginNonce({
    transactionId,
    expiresAt: transaction.expiresAt,
    store: googleLoginNonceStore,
  });
  return buildGoogleSignInAttributes({
    ...googleLoginConfig,
    nonce,
    loginHint: transaction.loginHint, // OIDC Core 1.0 §3.1.2.1
  });
}

// login_uri（POST /login/google）
googleLoginApp.post('/', async (c) => {
  let login;
  try {
    // verifier を省略すると、プロセス共有の google-auth-library 版が使われる
    login = await handleGoogleLoginRedirect({
      params: await c.req.parseBody(),
      cookieHeader: c.req.header('Cookie') ?? null,
      clientId: googleLoginConfig.clientId,
      nonceStore: googleLoginNonceStore,
    });
  } catch (error) {
    if (!(error instanceof GoogleLoginError)) throw error;
    return c.text(error.message, error.httpStatusCode as 400);
  }

  const transaction = await getAuthTransaction(login.transactionId, transactionStore);
  const subject = await resolveGoogleLoginSubject(login.account, googleAccountResolver);

  // ここから先はユーザー名 + パスワードのログイン成功時と同じ
  const authTime = Math.floor(Date.now() / 1000);
  const sessionId = generateRandomString(32);
  await browserSessionStore.set(sessionId, { subject, authTime });
  c.header('Set-Cookie', buildSessionCookie(sessionId));
  await authSessionStore.set(login.transactionId, { subject, authTime, sessionId });

  // 同意画面は CLI 生成コードと同じく、トランザクション Cookie からトランザクションを引く
  return c.redirect(new URL('/consent', issuer).toString());
});
```

`prompt=login` / `select_account` の扱い、`max_age` による再認証、同意ステップは既存のログインルートの実装をそのまま使う。`GoogleLoginError` を `AuthTransactionError` と同じ catch 節で処理する場合は `error.httpStatusCode` をそのまま使える。

プロキシ経由でしか Google に到達できない環境では、`createGoogleIdTokenVerifier({ clientOptions: { transporterOptions: { ... } } })` で作った verifier を `handleGoogleLoginRedirect` の `verifier` に渡す（`OAuth2Client` のオプションはそのまま通る）。

### 生成コードのトランザクション Cookie との関係

CLI の生成コードは、認可トランザクションの ID を HttpOnly Cookie（`__Host-oidc_txn`、`SameSite=Lax`）だけでブラウザに渡す。Google からの POST はクロスサイトの遷移なので、ブラウザは Lax の Cookie をこの POST に付けない。そのため `login_uri` のルートではトランザクションを Cookie ではなく nonce から復元し、nonce の単回使用を束縛とみなす（nonce を発行するログイン画面は、Cookie を持つブラウザにしか表示されない）。続く `/consent` への遷移は通常のナビゲーションなので Cookie が付き、同意画面は Cookie からトランザクションを引く。生成コードが `POST /login`・`POST /consent` に掛ける送信元チェック（`Origin` / `Sec-Fetch-Site`）も、クロスサイトの POST を受ける `login_uri` には掛けない。

## 検証内容とドキュメントの対応

| Google のドキュメントの条件 | 実装 |
|---|---|
| Google の公開鍵で署名を検証する。鍵はローテーションされるため `Cache-Control` を見て再取得する | `google-auth-library`（`OAuth2Client.verifyIdToken`） |
| `aud` がアプリのクライアント ID と同じ | `google-auth-library`（`verifyIdToken` の `audience`） |
| `iss` が `accounts.google.com` または `https://accounts.google.com` | `google-auth-library` |
| `exp` が経過していない | `google-auth-library`（`iat` が未来でないことも含む） |
| （任意）`hd` でホストされたドメインを確認する | `validateGoogleHostedDomain` |
| `g_csrf_token` の Cookie と POST 本文を突き合わせる（Double Submit Cookie） | `validateGoogleCsrfToken` |
| ユーザーの識別子には `sub` を使う（`email` は変わりうる） | `GoogleAccountResolver` に `sub` を含む検証済みペイロードを渡す |

tokeninfo エンドポイント（`https://oauth2.googleapis.com/tokeninfo`）は使わない。ドキュメントが本番環境での利用を推奨していない（レイテンシとネットワークエラーの可能性）ため、ライブラリがローカルで署名を検証する。

## テスト

`google-auth-library` が公開鍵を取りに行くエンドポイント（`OAuth2Client` の `endpoints` オプション）をローカルの HTTP サーバーに向け、テスト用の RSA 鍵で署名した ID トークンをライブラリ本体に検証させる。ライブラリの拒否が `GoogleLoginError` に写ること、検証を通ったペイロードがそのまま返ること、Double Submit Cookie と nonce の束縛が仕様どおりに動くことを確認する。

## 制限事項

- **Node.js 22 以上のみ。** `google-auth-library` の要件。エッジランタイムで動かしたい場合は `GoogleIdTokenVerifier` を Web 標準 API だけで実装して差し替える必要がある（このパッケージは提供しない）
- **redirect mode のみ。** popup mode / One Tap の JavaScript コールバック（`callback`）で受け取った credential をブラウザから別途送る構成は対象外。ただし `verifyGoogleIdToken` 単体は、どの経路で受け取った Google の ID トークンにも使える
- **エッジ向けの生成コードでは有効化しない。** `--enable google-login` の生成物は Node.js 22 以上を前提にする。`samples/hono-cloudflare`（Cloudflare Workers）で有効にしていないのはこのため
- `login_uri` へ届く POST の本文解析と Cookie の発行は行わない（core と同じく呼び出し側の責務）
- **ログイン画面の UI は生成しない。** 置くべき要素と属性は「フロント側の設定」のとおりで、`buildGoogleSignInAttributes` は属性オブジェクトを返すだけ。ボタンの見た目（`g_id_signin` の GIS 属性）も利用側で決める

## ライセンス

MIT
