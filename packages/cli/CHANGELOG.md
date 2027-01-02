# @maronn-openid-connect/cli

## 0.28.0

### Minor Changes

- e62e45c: 生成するコードの `pipeline.ts` から、ステップの見出しのコメント（`// [parse-request] …` など）を消した。`maronn-oidc explain` は、ストアやリゾルバのメソッドから実装までたどれるようになった。
  
  - 生成するコードの動きは変わらない。`steps.config.ts` の関数を呼ぶ行に付いていた `// [after-…]` のコメントも出力しない。
  - ステップの始まりは、`steps/` の関数を呼ぶ文で分かる。ステップの名前と仕様の節は、ステップのファイルの `meta` と、`maronn-oidc graph --detail steps` の図にある。
  - 同意、認可、トークンのステップの一部で、引数と戻り値を変えた。`issueAccessToken()` は発行時刻（`issuedAt`）を引数で受け取らず、自分で決めて返す。`completePromptNoneRequest()`、`reuseExistingSession()`、`rejectCombinedPromptNone()` は `prompt` の値を、`buildApprovedConsentRedirect()` と `denyAuthorizationRequest()` などは `issuer` を、引数で受け取らずに自分で読む。
  - `explain` は、ストアやリゾルバのメソッドを `AccessTokenStorage.set` のように表示し、その下の `⇒` の行に実装の場所を出す。`--db sql` や `--db kv` を付けると、その保存先の実装を表示する。
  - `explain` が見落としていた、`...accessTokenRecordOf(binding)` のような呼び出しも出るようになった。
  - `explain --format json` に、呼び出すメソッドと実装の一覧（`members`）を足した。`graph --format json` のステップの `dynamicCalls` は無くなり、メソッドの ID を並べた `members` に代わった。
  - `--flow` の文書から、`/authorize` の `issue-authorization-code` を、それを呼ぶ `authenticate-silently` と `reuse-session` と一緒に外しても、`generate` がエラーで止まらないようにした。

## 0.27.0

### Minor Changes

- 0bcf302: `rp-initiated-logout` の確認画面に、ログアウトの要求の誤りを出すようにした。リダイレクトしないことと、ボタンを押すまでログアウトしないことは変わらない。
  
  - 誤りは 3 つで、`invalid_request` と次の説明文を見出しの下に出し、その下で、それでもログアウトするかを尋ねる。`id_token_hint is not valid`（`id_token_hint` を検証できない）、`id_token_hint is missing`（`post_logout_redirect_uri` だけが送られた）、`post_logout_redirect_uri is not registered`（`id_token_hint` のクライアントが登録していない）。
  - 誤りは要求の値とクライアントの登録だけで決まり、OP のセッションを見ない。画面からセッションの状態が分かることはない。
  - `views` の `logoutConfirmationPage` の引数に、省略できる `error`（`error` と `errorDescription`）を足した。確認画面を差し替えたアプリは、そのまま動く。誤りを出すときは `error` を読む。

## 0.26.0

### Minor Changes

- 96712e6: 生成する OP のログイン方式を差し替えられるようにし、多要素認証に対応した。
  
  `applyOidc()` のオプション（Next.js は `_oidc-provider/provider.ts` の `options`）に、次の 3 つを足した。
  
  - `loginMethods`：ログインに使う方式（`LoginMethod`）の配列。TOTP やパスキーなど、パスワードのほかの方式を自分で書いて渡せる。
  - `loginMethodViews`：方式ごとの画面（`LoginMethodView`）の配列。
  - `loginPolicy`：方式を一つ済ませるたびに呼ばれ、ログインを終えるか、次の方式を求めるかを返す関数。多要素認証をするかどうかは、この関数に書く。
  
  どれも渡さなければ、これまでと同じ方式でログインする。
  TOTP とパスキーの例は、[ログイン方式と多要素認証のガイド](https://maronnjapan.github.io/maronn-openid-connect/guides/login-methods/)にある。
  
  デバイスフローの `/device` と CIBA の `/ciba` も、ログインには `/login` を使うようにした。どの方式も使え、次の方式を求めるかどうかは `loginPolicy` が決める。
  
  以前の CLI で生成した OP を新しい CLI で生成し直すときは、次の変更に合わせる。
  
  - **SQL のデータベース**：`ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT;` を一度実行する。ログインのたびに、済ませた方式をこの列へ書く。
  - **`loginPolicy` を使うとき**：以前の CLI で生成した OP が作ったセッションは、ログインし直しになる。`sessionResolver` や `storage` を自分で書いているときは、セッションの `loginMethods` も保存して返すように直す。
  - **`/device` と `/ciba` の画面**：`/device/login` と `/ciba/login`、画面の `deviceLoginPage` と `cibaLoginPage`、設定の `deviceAuthorizationConfig.maxLoginAttempts` と `cibaConfig.maxLoginAttempts` は無くなった。Next.js では、この 2 つのパスの `route.ts` を消す。`/device` を使う OP は、`@maronn-openid-connect/experimental` も新しくする。
  - **生成コードの変更（ログイン画面）**：`views.loginPage` を自分で書いているときは、`offersPassword` が `false` ならパスワードのフォームを出さないように直す。`loginMethods` も `loginPolicy` も使わないなら、直さなくてよい。
  - **生成コードの変更（ログインの結果）**：`LoginOutcome` と `GoogleLoginOutcome` に、種類 `continue` と `returned` を足した。`/login` の画面のファイルを書き換えているときは、`continue` なら `/login` へ、`returned` なら結果の `location` へリダイレクトするように直す。`LoginSubmission` の `username` と `password` は、`form` の項目になった。
  - **生成コードの変更（`acrResolver`）**：引数に、ログインで使った方式の `amr` を足した。ID トークンに入れる値は、これまでどおり `acrResolver` が決める。
  - **`steps.config.ts`**：`/login` と `/login/google` に、ステップ `decide-login-completion` と `return-to-screen` が加わった。`/login` の `authenticate-user` の後の関数は、方式を一つ済ませるたびに動き、済ませた方式の `id` を `loginMethod` で受け取る。`/device` では `submit-login` が無くなり、`prepare-approval` が加わった。`/ciba` では `submit-login` が無くなった。
  - **以前の CLI のフロー文書**：以前の CLI の `graph --format json` で書いたフロー文書を `--flow` に渡すと、`endpoint "login" has a fixed sequence of steps` のエラーになる。新しい CLI の `graph --format json` で書き出し直してから、編集を写す。

### Patch Changes

- 8258bd0: 生成するコードと、パッケージの型定義から、コメントを取り除いた。動きは変わらない。
  
  - **生成コードの変更**：`generate` と `setup` が書くファイルに入るコメントは、ステップの印（`// [step-id] Label — Spec`）と、ツールが読む指示（`// eslint-disable-next-line` など）だけになった。関数の説明、ファイルの先頭の説明、文の説明は入らない。`--update` で生成し直すと、生成した後に変えていないファイルは、コメントの無いものに置き換わる。
  - `db/stores.ts` の先頭のコメントに書いていた、書き換えるときに保つ動きは、README の「stores.ts を書き換えるときに保つ動き」に移した。
  - `@maronn-openid-connect/experimental` と `@maronn-openid-connect/google-login` の型定義（`.d.ts`）に JSDoc が入らなくなった。エディターで関数にカーソルを合わせても、説明は出ない。
  - `maronn-oidc explain` が表示する関数の説明と仕様の節は、これまでと同じである。

## 0.25.0

### Minor Changes

- a02e2b1: 生成する OP のステップの間に、利用者の関数を差し込めるようにした。
  
  `generate` と `setup` は、`steps.config.ts` と `step-values.ts`（Next.js は `_oidc-provider/` の下）も書く。
  `steps.config.ts` のステップの名前の配列に関数を書き、`--update` を付けて生成し直すと、その関数はそのステップの直後に動く。
  `/token` などのエンドポイントだけでなく、`/login`、`/consent`、`/logout`、`/device`、`/ciba`、`/session/check` の画面にも差し込める。
  関数が受け取る値の型は、書いた位置で決まる。
  関数が返した値は、同じリクエストで後に動く関数が `results` として受け取る。
  応答を返せるのは `{ run, canRespond: true }` と書いた関数だけで、`status` を持つオブジェクトを返すと、リクエストの処理はそこで終わる。
  `routes` にはルートを足せる。
  関数は条件なしで並べ、条件は関数の中で調べる。`条件 ? [denyClosed] : []` のように条件で選ぶ配列やルートは、生成のときに条件が成り立たないと呼び出しが入らないので、何も書き込まずにエラーで止まる。
  
  書き換えた `steps.config.ts` は、`--update` でも `--force` でも上書きしない。書き換えたファイルを読むには Node.js 22.13 以上が要る。
  
  - **生成コードの変更**：`AuthorizationOutcome`、`LoginOutcome`、`ConsentOutcome`、`GoogleLoginOutcome` に種類 `response` を足し、`prepareLogin()` と `prepareConsent()` もこの種類を返せるようにした。これらの結果を `switch` などで網羅しているコードは、この種類も扱うように直す。
  - **生成コードの変更**：ディスカバリー、認可サーバーのメタデータ、`check_session_iframe` のページの処理を非同期にした。応答は変わらない。
  - **生成コードの変更（Next.js）**：`login/answer/route.ts` と `consent/answer/route.ts` を足した。関数が画面の代わりに返した応答を送るためのルートである。`ProviderPage` の `render` は、画面のほかに、移す先（`PageRedirect`）も返す。`handlePage()` は、そのとき `status` を 307 にし、`screen` の代わりに `redirectTo` を返す。`nextjs.ts` をほかのフレームワークのために書き直しているコードは、307 も扱うように直す。
  - **生成コードの変更**：`toResponse()` は、`headers` の `Set-Cookie` を `cookies` に移す。
  - **生成コードの変更**：`GET /device` の処理をステップ `prepare-user-code-form` にし、`DeviceOutcome` に種類 `code_entry` を足した。応答は変わらない。書き換えた `/device` の画面のファイルは、この種類を受けてユーザーコードの入力フォームを返すように直す。
  - **以前の CLI のフロー文書**：device-authorization-grant を有効にして以前の CLI の `graph --format json` で書いたフロー文書を `--flow` に渡すと、`endpoint "device" has a fixed sequence of steps` のエラーになる。新しい CLI の `graph --format json` で書き出し直すか、`device` の `steps` の先頭に `prepare-user-code-form` を足す。
- 8e697b9: 生成する OP のうち、フレームワークに依存するファイルを 1 つにした。Hono は `hono.ts`、Express は `express.ts`、Fastify は `fastify.ts`、Next.js は `_oidc-provider/nextjs.ts` である。
  
  このファイルに書いてあるのは、パスの登録、リクエストを OP が受け取る値にする変換、OP が返した値をフレームワークのレスポンスにする変換だけである。
  受け渡す値の型は `http.ts` の `ProviderRequest`（`method`、`query`、`headers`、`readBody()`、`env`）と `ProviderResponse`（`status`、`headers`、`cookies`、`body`）で、フレームワークの型も Fetch API の `Request` / `Response` も含まない。
  CORS、受け付けない HTTP メソッドへの 405、署名鍵を使えないときの 503、エンドポイントの処理、画面の描画は、フレームワークを import しないファイルが受け持つ。別のフレームワークへ移すときは、このファイルだけを書き直す。
  
  以前の CLI で生成した OP を新しい CLI で生成し直すときは、次の変更に合わせる。
  
  - **破壊的変更：起動ファイルの import（Hono、Express、Fastify）**：`applyOidc()` は `apply.ts` から、フレームワークの名前のファイルに移った。`./oidc-provider/apply.js` の import を、`./oidc-provider/hono.js`（`express.js`、`fastify.js`）に変える。`setup` を使っているときは、`setup --update` がこの import を書き換える。
  - **破壊的変更：`createApp()` を削除**：Hono のアプリを返す `createApp()` は無くなった。OP だけのアプリは、`const app = new Hono(); applyOidc(app, options);` で作る。フレームワークのファイルを自分で書くときは、`app.ts` の `createProvider(options)` を呼ぶ。返り値の `routes` がパスの一覧で、`handle(route, request)` が `ProviderRequest` を受け取り、`ProviderResponse` を返す。`corsOrigins` オプションの型 `CorsOrigins` は `app.ts` から `cors.ts` に移り、`providerRoutes()`、`setRequestContext()`、`createCorsMiddleware()` は無くなった。
  - **破壊的変更：`createDatabase()` と、`storage` オプションに渡す関数の引数**：Hono の `Context` の代わりに、`ProviderRequest`（`http.ts`。`env` には Hono の `c.env` が入る）を受け取る。`c.env.DB` のようにバインディングを読むコードは、そのまま動く。`c.req`、`c.get()`、`c.var`、`c.executionCtx` は使えない。`c.req.header('x-tenant')` は `request.headers['x-tenant']`（名前は小文字）に、クエリは `new URLSearchParams(request.query)` に変える。`db/instance.ts` は CLI が上書きせず、直さなくても型検査は通るので、`c.req` を読んでいないかを確かめる。
  - **破壊的変更：画面を描く関数の引数（Hono、Express、Fastify）**：`renderErrorPage()` や `page.tsx` の `render*Page()` は、Hono の `c` の代わりに `views` を受け取る。ログイン手段の `LoginMethodView.render()` の第 1 引数も `views` になった。
  - **破壊的変更：ハンドラーの形（Hono、Express、Fastify）**：`pipeline.ts` と `page.tsx` は、Hono のルーター（`tokenApp` など）の代わりに、パス、HTTP メソッドごとのハンドラー、CORS の種類を持つルート（`tokenRoute` など）を export する。ハンドラーは `c` の代わりに `{ deps, request, edge }`（画面は `views` も）を受け取り、`ProviderResponse` を返す。機能の `routes` フックも、このルートを並べる（型は `FeatureRoute` の代わりに、`pages/screen.ts` の `ScreenRoute`）。Express と Fastify の `web-router.ts` と、Fetch API の値に変換していた関数は無くなった。
  - **破壊的変更：`Request` と `Response` を受け渡さない**：`customSessionRequestInputOf()` と、`request.ts` の関数は、`Request` の代わりに `ProviderRequest` を受け取る。`request.headers.get('authorization')` は `request.headers['authorization']` に変える。`page.tsx` の `render*Page()` は `Promise<ProviderResponse>` を返すので、自分で作った `Response` を返していたときは、`{ status, headers, cookies, body }` を返すように直す。`renderView()` も `Promise<ProviderResponse>` を返すので、`withCookies(await renderView(…), cookies)` のように `await` する。`renderView()` の `headers` に渡せるのは、名前と値のオブジェクトだけである。`withCookies()` と `redirectWithCookies()` は `ProviderResponse` を返す。core の `SessionResolver` の型引数は、`Request` の既定が無くなり、必須になった。
  - **破壊的変更：Next.js のファイルの配置**：`route.ts` と `page.tsx` は、エンドポイントを `routeHandlers()` か `pageComponent()` に渡す数行だけになった。ステップを呼ぶブロックと画面は、`_oidc-provider/endpoints/<名前>/`（機能のものは `_oidc-provider/features/<機能名>/endpoints/<名前>/`）の `pipeline.ts`、`pages.ts(x)`、`screens.ts` に移った。`endpoint.ts` も同じ場所に移り、`_oidc-provider/pages/page-request.ts` は無くなった。`_oidc-provider/http.ts` は、CORS とレスポンスの関数を書いたファイルから、`ProviderRequest` と `ProviderResponse` を書いたファイルに変わった。CORS の方針（`clientCors`、`publicCors`）は `_oidc-provider/cors.ts` の `corsPolicyOf()` に移り、`corsPreflight()` と `withCors()` は無くなった。`http.ts` を直していたときは、その変更を `cors.ts` に移し、`http.ts` を消してから `--update` をもう一度実行する。`route.ts` や `page.tsx` を直していたときは、その変更を移った先のファイルに入れる。ログイン手段の `LoginMethodView.render()` は、第 2 引数で、`next/script` の `Script` を持つオブジェクトを受け取る（`render(display, { Script })`）。
  - **もう生成しないファイルを示す**：前に生成したファイルのうち、いまの版やオプションでは生成しないものが残っていれば、`generate` と `setup` は、`--update` でも `--force` でも、最後に一覧で示す（`--dry-run` では `Would leave:`）。そのファイルは消さず、利用者が消すまで、実行するたびに示す。上の変更で無くなったファイルが残っていると型検査に落ちるので、加えた変更を新しいファイルへ移してから消す。
  - **振る舞いの変更（Express）**：パスの照合を Express に任せるようにした。Express の既定では大文字と小文字、末尾のスラッシュを区別しないので、これまで 404 だった `/TOKEN` や `/device/login/` も、`/token` や `/device/login` と同じ応答になる。OP が知らないパスの 404 のボディは、Express の標準のものになる。
  - **振る舞いの変更（フォーム）**：画面のフォームは `application/x-www-form-urlencoded` だけを読む。生成した画面はこの形式で送るので、`multipart/form-data` で送る画面を自分で作ったときだけ、直す必要がある。
  - **振る舞いの変更（Fastify）**：アプリに非同期の `onSend` フックがあるときに、OP の応答を二度送ろうとして `Reply was already sent` がログに残る問題を直した。
  - **振る舞いの変更（Hono、Express）**：`/device/unknown` のような、OP に登録していない下位のパスの応答は、署名鍵を使えないときも、503 ではなくアプリの 404 になる。Fastify では以前からこうなっている。Hono では、CIBA とログアウトの画面、`form_post` の応答に `Content-Length` が付く。
  - **振る舞いの変更（Hono）**：エンドポイントの処理の途中でエラーが投げられたとき（`storage` オプションの関数が投げたときなど）は、アプリのエラーハンドラー（`app.onError()`）の応答に、OP の CORS のヘッダーが付かなくなった。Express、Fastify、Next.js では以前からこうなっている。アプリのミドルウェアが `c.header()` で付けたヘッダーは、OP の画面の応答にも残るようになった。

## 0.24.0

### Minor Changes

- 154091c: 生成するコードに core を含めるようにした。`@maronn-openid-connect/core` は npm で配るのをやめ、npm にある 0.14.1 が最後の版になる。
  
  - **生成物の `core/`**：`generate` が、core のソース（テスト以外のファイル）を、生成するコードの `core/`（Next.js は `_oidc-provider/core/`）に写す。生成したコードは、npm の `@maronn-openid-connect/core` の代わりに、`'../core/index.js'` のような相対パス（Next.js は拡張子の無い `'../core'`）で core を import する。core のファイルも、生成したコードの一部として読み、変えられる。
  - **インストールの案内**：`generate` の最後に表示するコマンドから core を消した。Hono は `pnpm add hono`、Express は `pnpm add express hono && pnpm add -D @types/express`、Fastify は `pnpm add fastify hono`、Next.js は `pnpm add -D next react react-dom` を表示する。`--enable` した機能が npm のパッケージを使うときは、`pnpm add` にそのパッケージが足される。
  - **以前の CLI で生成した OP**：npm の core 0.14.1 を import したまま動き続ける。core の新しい版は npm に出ない。新しい CLI で生成し直すと、`core/` が生成される。手で書いたコードの core の import を `core/` に向けてから、`package.json` から `@maronn-openid-connect/core` を外す。npm の core と生成物の `core/` が両方読み込まれると、片方の `TokenError` などのエラーを、もう片方の `instanceof` が認めない。
  - **`generate --update`**：生成した後に利用者が変えていないファイルだけを上書きし、変えたファイルは上書きせずに残して、最後に一覧で示す。core とステップの修正は、新しい CLI に `--update` を付けて生成し直して取り込む。変えたかどうかは、`.maronn-openid-connect.json` に記録したハッシュと出力先のファイルを、改行を LF にそろえてから比べて決める。ハッシュの記録が無いファイルも、生成する内容と違えば残す。`--force` とは一緒に使えない。出力先に同じ名前のファイルがあって止まるときの案内にも、`--update` を足した。
  - **`.maronn-openid-connect.json` の `files`**：生成するファイルごとの SHA-256 を、出力先からのパスをキーにして記録する。`db/instance.ts` は記録しない。
  - **`maronn-oidc explain`**：core の関数は、これまでどおり `core client-auth.ts:368` のように示される。生成物の `core/client-auth.ts`（Next.js は `_oidc-provider/core/client-auth.ts`）の同じ行である。

## 0.23.0

### Minor Changes

- 38f9e5c: SQL を選ぶと、PAR の要求を `pushed_authorization_requests`、動的に登録したクライアントを `dynamically_registered_clients` に保存します。既存のデータベースには `db/schema.sql` で両テーブルとインデックスを作成してください。

## 0.22.0

### Minor Changes

- 680128b: 生成する OP が、ブラウザセッションでログインしたクライアントを記録し、ID トークンに `sid` を入れられるようにした。
  ログアウトを RP に知らせる機能（OpenID Connect Front-Channel Logout 1.0、Back-Channel Logout 1.0）が、この 2 つを使う。
  
  - **`storage` に渡す `ProviderStores`**：`store.ts` の `BrowserSessionStorage` に `addClient(sessionId, clientId)` と `listClients(sessionId)` が加わり、機能を有効にしなくても必須になった。`delete(sessionId)` は、`addClient()` で記録したクライアントも一緒に消す。`createApp()` / `applyOidc()` の `storage` に自前のストアを渡している場合（Next.js では `_oidc-provider/provider.ts` の `stores` を書き換えている場合）は、この 2 つを実装する。
  - **`--db sql`**：テーブル `browser_session_clients`（`session_id` と `client_id`。主キーはその組）が加わった。ブラウザセッションの `delete()` がこのテーブルの行も消すので、以前の CLI で作ったデータベースでは、新しい生成コードをデプロイする前に `schema.sql` を実行し直す。実行し直さないと、RP-Initiated Logout のログアウトと、`prompt` に `login` か `select_account` を含む認可リクエストのログインがエラーになる。ログアウトを RP に知らせる機能を有効にしていなくても同じである。
  - **`--db kv`**：キー `browser_session_clients:<session_id>`（client_id の JSON 配列）が加わった。無いキーは記録の無いセッションとして読まれるので、移行は要らない。
  - **ID トークンの `sid`**：ブラウザセッションをクライアントに示す機能（`features/feature.ts` の `session.identifiesSessions`）が有効なときだけ、ID トークンに `sid` が入り、ログインしたクライアントが記録される。`sid` は、`sid:` を前に付けたセッション ID の SHA-256 を base64url で表した値で、セッション ID そのものではない。`offline_access` のリフレッシュトークンで発行し直す ID トークンには入らない。その機能の無い OP では、ID トークンも書き込まれるデータも、これまでと同じである。
  - **生成コードの形**：`logged-in-clients.ts` が加わった。`features/feature.ts` に `session` のフック（`identifiesSessions`、`ended`）が加わった。インプリシットフローとハイブリッドフローのトークンを発行する関数（`issueImplicitTokens()`、`issueHybridTokens()`、`issueHybridIdToken()`）の入力と、レスポンスタイプのハンドラの入力（`AuthorizationResponseInput`）に、ID トークンに入れる `sid` が加わった。画面の要らない認可リクエストで、レスポンスタイプのハンドラが応答したときにクライアントを記録するのは、ハンドラではなく `[issue-authorization-code]` のステップである。
  - **ログアウトの 4 つの機能の置き場所**：`rp-initiated-logout` は、実験的な機能から拡張機能に変わった。この版で足した `backchannel-logout`、`frontchannel-logout`、`session-management` も拡張機能である。4 つとも既定では生成されず、`--enable` で選んだときだけ生成される。処理はすべて生成コードの `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に入り、`@maronn-openid-connect/experimental` を import しない。以前の CLI の `--enable rp-initiated-logout` で生成した OP は、`@maronn-openid-connect/experimental/rp-initiated-logout` を import している。そのパッケージの次の版はこの subpath を持たないので、新しい CLI で生成し直す。生成し直した OP は、同じ関数を `features/rp-initiated-logout/` の `end-session-request.ts`（`parseEndSessionRequest()`、`extractIdTokenHintAudience()`）、`decision.ts`（`decideLogoutFlow()`）、`redirect.ts`（`resolvePostLogoutRedirect()`）から使う。ほかの実験的な機能を有効にしていなければ、`@maronn-openid-connect/experimental` を依存から外せる。
  - **破壊的変更（`rp-initiated-logout`）：RP-Initiated Logout の戻り先**：`features/rp-initiated-logout/config.ts` の `rpInitiatedLogoutConfig`（`postLogoutRedirectUris`）を削除した。戻り先は、クライアントの登録の `postLogoutRedirectUris`（クライアントメタデータ `post_logout_redirect_uris`）に書く。`--enable dynamic-client-registration` も有効なら、`POST /register` でも登録でき、登録した値は応答で返る。`rpInitiatedLogoutConfig.postLogoutRedirectUris` に値を入れていた場合は、各クライアントの `postLogoutRedirectUris` に移す。移さないと、ログアウトの後に RP へリダイレクトしない。リポジトリのアプリ（`apps/hono`、`apps/nextjs`）と Cloudflare のサンプル（`samples/hono-cloudflare`）がこの設定に入れていた環境変数 `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON` も削除した。これらを元にした OP では、戻り先を `OIDC_CLIENTS_JSON` の各クライアントの `postLogoutRedirectUris` に移す。
  - **振る舞いの変更（`rp-initiated-logout`）：登録していない戻り先**：送られた `post_logout_redirect_uri` が登録値と一致しないときは、現在のセッションの End-User を指す有効な `id_token_hint` があっても確認画面を出す。承認するとログアウトして完了画面を出し、その URI へはリダイレクトしない。これまでは確認なしにログアウトして完了画面を出していた。
  - **セッションを終えるとき**：`session-end.ts`（`endBrowserSession()`）が加わり、ログアウトのエンドポイントがセッションを終えるときに機能の `session.ended` を呼ぶ。`LogoutOutcome` の `redirect` と `completed` に `frontchannelLogoutUris` が加わった。機能がフロントチャネルのログアウトの URI を返したときは、302 や完了画面の代わりに、その URI を iframe で開く画面（Next.js 以外は `views` の `logoutNotificationPage`、Next.js は `logout/screens.ts` の `logoutNotificationScreen()`）を返す。
  - **Back-Channel Logout（`--enable backchannel-logout`）**：拡張機能 `backchannel-logout`（OpenID Connect Back-Channel Logout 1.0）を足した。`--enable rp-initiated-logout` も要る。有効にすると `features/backchannel-logout/`（Next.js は `_oidc-provider/features/backchannel-logout/`。route group は無い）が生成される。ログアウトのエンドポイントがブラウザセッションを終えると、そのセッションでログインしたクライアントのうち `backchannel_logout_uri` を登録したものへ、ログアウトトークン（`typ` は `logout+jwt`。`sub` と `sid` を両方含み、クライアントの ID トークンと同じ鍵で署名される）が並べて POST される。送り先は `https` の公開されたホストだけで、`ProviderConfig` の `allowInsecureClientJwksUri` が `true` のときは `http` とプライベートアドレスにも送られる。送信の失敗はホストと理由だけがログに書かれ、ログアウトは続く。この機能を有効にすると、ID トークンに `sid` が入り、ログインしたクライアントが記録され、ディスカバリーに `backchannel_logout_supported` と `backchannel_logout_session_supported` が出て、`claims_supported` に `sid` が加わる。送り先は、クライアントの登録の `backchannelLogoutUri`（クライアントメタデータ `backchannel_logout_uri`）に書く。
  - **動的クライアント登録とバックチャネルのログアウト**：`--enable dynamic-client-registration` と `--enable backchannel-logout` を両方有効にすると、登録エンドポイントのパイプラインに `[validate-backchannel-logout-metadata]` のブロックが入り、`POST /register` で `backchannel_logout_uri`（フラグメントのない `https` の絶対 URI。`http` は機密クライアントだけ）と `backchannel_logout_session_required`（真偽値）を登録できる。規則に反する値は `400 invalid_client_metadata` で拒否される。この組み合わせでは、`backchannel_logout_session_required` を送らなかった登録の 201 の応答にも `backchannel_logout_session_required: false` が入る。
  - **Front-Channel Logout（`--enable frontchannel-logout`）**：拡張機能 `frontchannel-logout`（OpenID Connect Front-Channel Logout 1.0）を足した。`--enable rp-initiated-logout` も要る。有効にすると `features/frontchannel-logout/`（Next.js は `_oidc-provider/features/frontchannel-logout/`。route group は無い）が生成される。ログアウトのエンドポイントがブラウザセッションを終えると、そのセッションでログインしたクライアントのうち `frontchannel_logout_uri` を登録したものの URI が、登録されたクエリに `iss` と `sid` を足して、ログアウトの画面の見えない iframe で開かれる。`iss` と `sid` は `frontchannel_logout_session_required` の値によらず両方付く。`https` と `http` のほかのスキームの URI は開かれない。この機能を有効にすると、ID トークンに `sid` が入り、ログインしたクライアントが記録され、ディスカバリーに `frontchannel_logout_supported` と `frontchannel_logout_session_supported` が出て、`claims_supported` に `sid` が加わる。URI は、クライアントの登録の `frontchannelLogoutUri`（クライアントメタデータ `frontchannel_logout_uri`）に書く。
  - **動的クライアント登録とフロントチャネルのログアウト**：`--enable dynamic-client-registration` と `--enable frontchannel-logout` を両方有効にすると、登録エンドポイントのパイプラインに `[validate-frontchannel-logout-metadata]` のブロックが入り、`POST /register` で `frontchannel_logout_uri`（フラグメントのない絶対 URI で、スキーム・ホスト・ポートが `redirect_uris` のどれかと同じもの。`https` で、`http` は機密クライアントだけ）と `frontchannel_logout_session_required`（真偽値）を登録できる。規則に反する値は `400 invalid_client_metadata` で拒否される。この組み合わせでは、`frontchannel_logout_session_required` を送らなかった登録の 201 の応答にも `frontchannel_logout_session_required: false` が入る。
  - **Session Management（`--enable session-management`）**：拡張機能 `session-management`（OpenID Connect Session Management 1.0）を足した。`--enable rp-initiated-logout` も要る。有効にすると `features/session-management/`（Next.js は `_oidc-provider/features/session-management/` と route group `(session-management)/`）が生成される。ブラウザセッションの成功の認可レスポンス（認可コード、インプリシットフロー、ハイブリッドフローのどれでも、どのレスポンスモードでも）に `session_state` が付き、ブラウザ状態の Cookie `oidc_browser_state`（`Secure; SameSite=None; Path=/`。スクリプトが読むので `HttpOnly` は付かない）が置かれる。エラーの認可レスポンスには付かない。RP が見えない iframe で開く `GET /session/check`（check_session_iframe）と、そのスクリプトがメッセージの送り主のオリジンを確かめる `GET /session/check/origin` が加わり、ディスカバリーに `check_session_iframe` が出る。ログアウトのエンドポイントがセッションを終えると、ブラウザ状態の Cookie が新しい値で上書きされ、iframe は終えたセッションの `session_state` に `changed` を返す。
  - **成功の認可レスポンスに機能が足すもの**：`features/feature.ts` の `session` のフックに `authorizationResponse` が加わり、`session-response.ts`（`sessionResponseExtrasOf()`）が、成功の認可レスポンスを作るところでそのフックを読む。レスポンスタイプのハンドラの入力（`AuthorizationResponseInput`）に、機能が足すパラメーターと Cookie（`extras`）が加わり、ハンドラはそのパラメーターを応答に入れ、Cookie を結果の `cookies` で返す。`AuthorizationOutcome` の `authorization_response` に `cookies` が加わった。同意の `[build-authorization-response]` のステップの関数は、`buildConsentRedirect()` から `buildApprovedConsentRedirect()` に替わった（`buildConsentRedirect()` は、拒否の応答を作る関数として残る）。どの機能もフックを持たなければ、応答はこれまでと同じである。

## 0.21.0

### Minor Changes

- 8ce7feb: 生成する OP に、FAPI 2.0 Security Profile の認可サーバーに要る 3 つの設定と、mTLS（RFC 8705）の証明書束縛のアクセストークンと証明書によるクライアント認証（`self_signed_tls_client_auth` と `tls_client_auth`）を足す拡張機能 `mtls` を加えた。
  どの設定も既定は `false`、`mtls` は既定で無効である。設定も `--enable mtls` もしない OP で変わるのは、登録した JWK の `x5c` を残すこと（動的クライアント登録のレスポンスの `jwks` にも出る）と、鍵の用途の既定値に `self_signed_tls_client_auth` が増えることだけである。
  生成コードは `@maronn-openid-connect/core` 0.14.0 以上を使う。
  
  **`ProviderConfig` の設定（FAPI 2.0 Security Profile §5.3.2.1）**
  
  - `requireIssuerAsClientAssertionAudience`。`true` にすると、クライアントアサーションの `aud` が issuer と同じ文字列のときだけ受け付ける。エンドポイントの URL、その mTLS 用の別名、配列（issuer だけを入れた配列も含む）は `invalid_client` で拒否する。
  - `requireSenderConstrainedAccessTokens`。`true` にすると、トークンエンドポイントは、発行するアクセストークンを DPoP の鍵にもクライアント証明書にも束縛できないリクエストを、どのグラントでも 400 の `invalid_request` で拒否する。認可エンドポイントは `token` を含む `response_type` を `unsupported_response_type` で拒否し、Discovery の `response_types_supported` と、動的クライアント登録が受け付ける `response_types` からも外す。実験的な機能 `wag-draft-02` の Workload Authorization Grant は、発行するトークンがいつも束縛の無い `Bearer` なので、この設定が `true` の OP では 400 の `invalid_request` で拒否する。
  - `requireConfidentialClients`。`true` にすると、`token_endpoint_auth_method` が `none` のクライアントを受け付けない。動的クライアント登録は `none` の登録を 400 の `invalid_client_metadata` で拒否し、Discovery は `token_endpoint_auth_methods_supported` に `none` を出さない。登録済みのパブリッククライアントのリクエストは、クライアントを認証するエンドポイントでは `invalid_client`、認可エンドポイントでは `unauthorized_client` で拒否する。
  - `mtlsEndpointAliases`。クライアントが直接呼ぶエンドポイントの mTLS 用の別名（RFC 8705 §5）。設定すると、クライアントアサーションの `aud` と DPoP proof の `htu` の確認が、別名の URL も受け付ける。Discovery の `mtls_endpoint_aliases` に出すのは、`mtls` を有効にした OP だけである。
  
  **拡張機能 `mtls`（`--enable mtls`）**
  
  - OP は TLS を終端せず、証明書を検証しない。OP の前の TLS 終端が受け取ったクライアント証明書を、RFC 9440 の `Client-Cert` ヘッダーから読む。ほかの渡し方の環境では、生成コードの `features/mtls/request.ts` を書き換える。
  - トークンエンドポイントは、`tlsClientCertificateBoundAccessTokens: true`（クライアントメタデータの `tls_client_certificate_bound_access_tokens`）で登録したクライアントのアクセストークンを、どのグラントでも提示された証明書に束縛する（`cnf` の `x5t#S256`）。そのクライアントの、証明書の無いリクエストと `DPoP` ヘッダーのあるリクエストは、400 の `invalid_request` で拒否する。登録していないクライアントのトークンは、証明書を提示していても束縛しない。
  - 束縛を登録したクライアントがパブリッククライアント（`tokenEndpointAuthMethods` が `none`）のときは、リフレッシュトークンも同じ証明書に束縛する（RFC 8705 §4。保存するレコードの `cnf` の `x5t#S256`）。証明書に束縛したリフレッシュトークンは、同じ証明書を提示したトークンリクエストだけが使える。証明書の無いリクエストと、別の証明書のリクエストは、400 の `invalid_grant` で拒否し、リフレッシュトークンをローテーションしない。コンフィデンシャルクライアントのリフレッシュトークンは束縛しない。
  - UserInfo エンドポイントは、証明書に束縛したアクセストークンを、同じ証明書を提示したリクエストにだけ使わせる（証明書が無いか別の証明書なら 401 の `invalid_token`）。
  - `dynamic-client-registration` と一緒に有効にすると、`POST /register` は `tls_client_certificate_bound_access_tokens` を検証して登録する。`dpop_bound_access_tokens` と両方が `true` の登録は 400 の `invalid_client_metadata` で拒否する。
  - クライアントを認証するエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA のバックチャネル認証）は、`tokenEndpointAuthMethods` に `self_signed_tls_client_auth` を登録したクライアントを、リクエストのクライアント証明書で認証する（RFC 8705 §2.2）。クライアントは `client_id` で自分を名乗り、OP は提示された証明書の SHA-256 を、クライアントが登録した証明書（用途 `self_signed_tls_client_auth` の鍵の `x5c` の先頭、または `jwks_uri` の鍵の `x5c` の先頭）の SHA-256 と比べる。証明書が無いか、登録したどれとも一致しなければ 401 の `invalid_client` で拒否する。証明書の鍵が JWK の鍵と同じかどうかは確かめない。
  - `jwks_uri` で証明書を登録したクライアントが証明書を入れ替えたときは、キャッシュした鍵に一致する証明書が無ければ、`jwks_uri` を取り直してからもう一度比べる（取り直しの間隔は `clientJwksUriRefetchIntervalSeconds` に従う）。
  - `dynamic-client-registration` は、`jwks` の鍵の `x5c` を登録に残す。`self_signed_tls_client_auth` を `token_endpoint_auth_method` として登録できるようにするには、動的クライアント登録の設定の `tokenEndpointAuthMethods` に足す（既定では受け付けない）。
  - 同じエンドポイントは、`tokenEndpointAuthMethods` に `tls_client_auth` を登録したクライアントを、認証局が発行した証明書で認証する（RFC 8705 §2.1）。OP は、`readClientCertificate()` が `chainVerified: true` を返した証明書の SAN を、クライアントが登録した主体と比べる。主体は `tlsClientAuthSanDns`、`tlsClientAuthSanUri`、`tlsClientAuthSanIp`、`tlsClientAuthSanEmail`（クライアントメタデータの `tls_client_auth_san_dns` など、§2.1.2）のどれか一つで登録する。DNS 名、URI、メールアドレスは文字列が完全に同じときだけ、IP アドレスはバイト列が同じときだけ、同じとする。主体が一つも無いか二つ以上あるクライアント、チェーンを検証済みと伝えられていない証明書、SAN が登録と違う証明書は、401 の `invalid_client` で拒否する。
  - 生成したままの `readClientCertificate()`（`features/mtls/certificate.ts`）は、`chainVerified` に常に `false` を返す（RFC 9440 の `Client-Cert` ヘッダーには、チェーンを検証したかを伝える方法が無い）。そのため、`tls_client_auth` のクライアントは、この関数を、TLS 終端がチェーンを検証できた証明書にだけ `true` を返すように書き換えるまで、認証できない。関数が返す値に、証明書の DER（`der`、省略できる）が加わった。SAN はここから読む。
  - 主体の DN（`tls_client_auth_subject_dn`）での登録には対応していない。
  - `dynamic-client-registration` で `tls_client_auth` を `token_endpoint_auth_method` として登録できるようにするには、設定の `tokenEndpointAuthMethods` に足す（既定では受け付けない）。足すと、`POST /register` は主体のメタデータを検証して登録し、201 で返す。主体が一つも無い、二つ以上ある、値が空でない文字列でない、`tls_client_auth_san_ip` が IP アドレスとして読めない、`tls_client_auth_subject_dn` がある登録は、400 の `invalid_client_metadata` で拒否する。ほかの認証方式の登録では、これらのメタデータを読まない。
  - Discovery は `tls_client_certificate_bound_access_tokens: true` と `mtls_endpoint_aliases` を返し、`token_endpoint_auth_methods_supported` に `tls_client_auth` と `self_signed_tls_client_auth` を加える。`introspection_endpoint_auth_methods_supported` と `revocation_endpoint_auth_methods_supported` には加えない。
  
  **設定とデータベース**
  
  - `clientJwksUriPurposes` と、動的クライアント登録の `jwksPurposes` の既定値に、用途 `self_signed_tls_client_auth` を加えた。`jwks_uri` を登録したクライアントと、動的に登録したクライアントの鍵は、この用途でも読まれる。
  - `--db sql` の `client_auths.client_auth_type` の CHECK に、`tls_client_auth` と `self_signed_tls_client_auth` を加えた。`--db kv` のクライアントのレコードの `client_auths` は、この 2 つの方式をシークレットの無い要素で持つ。前の CLI で作った SQL のデータベースは CHECK が古いままなので、この 2 つの方式のクライアントを登録する前に、`client_auths` と `client_secrets` を作り直す（手順は README の「SQL のテーブル（--db sql）」にある）。この 2 つの方式を使わなければ、作り直さなくてよい。
  
  **生成コードの形**
  
  - トークンエンドポイントのパイプラインに、`[require-sender-constraint]`（`endpoints/token/steps/require-sender-constraint.ts`）が加わる。`mtls` を有効にすると、クライアントの認証の後に `[bind-client-certificate]`、UserInfo に `[verify-certificate-bound-access-token]`、動的クライアント登録に `[validate-mtls-client-metadata]` が加わる。
  - `mtls` を有効にすると、クライアントを認証する 6 つのエンドポイントのパイプラインで、`[authenticate-client]` の前に `[authenticate-mtls-…-client]`（`features/mtls/steps/authenticate-mtls-*.ts`）が加わる。`[authenticate-client]` のステップは、その結果（`mutualTls`）を最後の引数で受け取る。`mtls` を有効にしない生成コードでは、その値は `undefined` である。
  - `mtls` を有効にすると、`features/mtls/` に、主体を照合する `subject.ts` と、証明書の DER から SAN を読む `x509.ts` も生成される。
  - `confidential-clients.ts` と `mtls-endpoint-aliases.ts` が加わり、`client-auth.ts` がこれらを読む。
  
  使い方は README の「FAPI 2.0 Security Profile の設定」と「拡張機能」、ドキュメントの mTLS と FAPI 2.0 Security Profile のガイドにある。
- 60926fb: CLI の `--fapi2` で既存の認証、PAR、PKCE、mTLS、DPoP などの設定をまとめて選べます。`--enable request-object,jarm` を加えると、PAR の署名付き要求と署名付きの認可応答が必須になります。PS256 の検証に対応し、JARM と署名付き照会に ES256 を選べるようにしました。通常の生成では従来の選択を保ちます。認可応答は登録済みクエリの符号化を保持し、DPoP の有効期間と要求オブジェクトの未対応の JOSE ヘッダーも検証します。
  
  PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。
  
  旧版の `@maronn-openid-connect/experimental` で提供していた `/par`、`/jarm`、`/jwt-introspection-response`、`/dynamic-client-registration`、`/ciba` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。

## 0.20.0

### Minor Changes

- 53635ea: 既定で有効な機能 `oauth-authorization-server-metadata` を追加した。
  生成した OP が、RFC 8414 の認可サーバーのメタデータを `GET /.well-known/oauth-authorization-server` で返す。
  
  - 返す文書は、`/.well-known/openid-configuration` と同じステップで組み立てた、同じ文書である。OIDC Discovery の項目も載せる（RFC 8414 §2 が許す）。応答は `openid-configuration` と同じく、200、`Cache-Control: public, max-age=3600`、CORS `*` である。
  - パスは `openid-configuration` と同じくオリジンの直下である。パスを含む issuer に合わせたパス（`/.well-known/oauth-authorization-server/<issuer のパス>`）には置かない。
  - 既定の生成物に `features/oauth-authorization-server-metadata/`（Next.js は `_oidc-provider/features/oauth-authorization-server-metadata/` と `app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/`）が加わる。`.maronn-openid-connect.json` の `features` に `"oauthAuthorizationServerMetadata": true` が加わる。
  - 要らなければ `--disable oauth-authorization-server-metadata` で外せる。外すと、このエンドポイントと機能のファイルは生成されない。下の `cors: 'public'` の分岐（`app.ts`）と型（`features/feature.ts`）、`.maronn-openid-connect.json` の `"oauthAuthorizationServerMetadata": false` は、外しても生成物に入る。
  - 機能のルートの `cors` に `'public'` を指定できるようになった。ディスカバリーと JWKS と同じく、どのオリジンにも GET を許す。
  - `openid-configuration` も、機能が加えた要素が 0 の配列の項目を載せなくなった（OIDC Discovery 1.0 §4.2 の MUST）。これまでは、request-object の機能で `requestObjectSigningAlgValuesSupported: []` と `allowUnsignedRequestObject: false` を設定すると、`request_object_signing_alg_values_supported: []` を返していた。この機能を外しても変わる。
  
  ## 破壊的変更
  
  - **以前の CLI のフロー文書**：既定で有効な機能が増えたので、以前の CLI の `graph --format json` が書いたフロー文書を `--flow` に渡すと、`Endpoint "authorization-server-metadata" (/.well-known/oauth-authorization-server) is generated by features.oauthAuthorizationServerMetadata. Set features.oauthAuthorizationServerMetadata to false to leave it out` のエラーになる。文書の `features` に、このキーが無いからである。新しい CLI の `graph --format json` で書き出し直すか、文書の `features` に `"oauthAuthorizationServerMetadata": false` を足す。

## 0.19.0

### Minor Changes

- cbab1d6: 実験的な機能 `wag-draft-02` を追加した。
  Workload Authorization Grant（draft-carleton-workload-authz-grant-02、IETF の個人ドラフトの第 2 版）の、認可サーバーの役割である。
  `--enable wag-draft-02` で生成すると、トークンエンドポイントが `jwt-bearer` グラントで、登録した Workload Identity Provider が署名したアサーション（`typ: oauth-wag+jwt`）を、その Agent のアクセストークンに引き換える。
  
  - 既定では無効で、`--enable wag-draft-02` を付けない生成物のコードは変わらない。`.maronn-openid-connect.json` の `features` に `"wagDraft02": false` が加わる。
  - 生成されるのは `features/wag-draft-02/`（Next.js は `_oidc-provider/features/wag-draft-02/`）の `feature.ts`、`config.ts`、`redemption.ts`、`steps/dispatch-wag-draft-02.ts`、`steps/dispatch-authenticated-wag-draft-02.ts` と、トークンエンドポイントのパイプラインの二つのブロックである。`[dispatch-wag-draft-02]` は `[parse-request]` の直後、クライアントの認証より前にあり、クライアントの資格情報を送らないリクエストに応答する。`[dispatch-authenticated-wag-draft-02]` はクライアントの認証のすぐ後にあり、資格情報を送って認証を通ったリクエストに応答する。
  - `@maronn-openid-connect/experimental` の `wag-draft-02` の subpath を持つ版が要る。
  - 信頼する Workload Identity Provider は `wagDraft02Config.registrations` に足す。既定は空で、足すまではどのアサーションも `invalid_grant` で拒否する。
  - `id-jag` と併用できる。どちらも `jwt-bearer` グラントを使うので、アサーションの `typ` で振り分ける。
  - 版を取り違えないよう、feature-id、設定、関数の名前はすべて `wag-draft-02`（`wagDraft02`）で始まる。ドラフトが改版されたら、別の名前の機能として追加する。
  
  feature-id を設定のキーに直す変換（`featureKeyOf`）が、ハイフンの後ろの数字も読むようになった（`wag-draft-02` は `wagDraft02`）。これまでの feature-id の変換結果は変わらない。

## 0.18.0

### Minor Changes

- f56cb81: 生成コードの機能のフックに `cors` を足す。機能が `defineFeature({ cors: { allowHeaders, exposeHeaders } })` で挙げたヘッダーを、保護されたエンドポイントの CORS が OP 自身のヘッダーの後ろに加える。`allowHeaders` はブラウザのクライアントに送らせるリクエストヘッダーとして `Access-Control-Allow-Headers` に、`exposeHeaders` は読ませるレスポンスヘッダーとして `Access-Control-Expose-Headers` に入る。対象は Hono、Express、Fastify ではトークンエンドポイント、UserInfo エンドポイントと `cors: 'protected'` で登録したルート、Next.js では `_oidc-provider/http.ts` の `clientCors` を使う Route Handler で、ディスカバリーと JWKS には入らない。
  
  あわせて、Hono の `createCorsMiddleware()` の `CorsOptions` と Next.js の `CorsPolicy` に `exposeHeaders` を足す。省くか空にすると `Access-Control-Expose-Headers` を付けない。
  
  今の機能はどれも `cors` を使わないので、生成した OP の CORS のヘッダーは変わらない。後のリリースで DPoP の機能が、`DPoP` リクエストヘッダーと、`WWW-Authenticate` などのレスポンスヘッダーをこのフックで挙げる。
- e1846b2: `--db sql` と `--db kv` の生成コードが、列（KV ではクライアントのレコードの項目）の無いクライアントのメタデータを捨てずに保存し、クライアントを読むときにそのまま返すようにする。後の段で加える DPoP（RFC 9449）の機能が `RegisteredClient` に足すクライアントメタデータ `dpop_bound_access_tokens`（RFC 9449 §5.2）を、どのデータベースでも登録どおりに読めるようにするためである。
  
  - `--db sql` の `schema.sql` の `clients` に、NULL を許す `payload TEXT` 列を足す。`registerClient()` は、`defaultMaxAge`、`idTokenSignedResponseAlg`、`userinfoSignedResponseAlg` や、ciba の `backchannelTokenDeliveryMode` のように機能が `RegisteredClient` に足すメタデータを、この列に `RegisteredClient` のメンバーの名前をキーにした JSON のオブジェクト（`{"defaultMaxAge":300}` など）で書き、`findClient()` はそれを `RegisteredClient` に戻す。列のあるメタデータは今までどおり列に書き、列に値があれば `payload` の同じ名前のメンバーより列を優先する。`INSERT` 文などで直に書いた `payload` が JSON のオブジェクトでなければ、`findClient()` はそのクライアントを読むときに、`client_id` を含むエラーを投げる（`client_jwks` の行と同じ）。
  - `--db kv` のクライアントのレコード（`ClientRecord`）に、省略できる `payload` を足す。中身と読み方は `--db sql` と同じで、残すメタデータが無ければ書かない。
  - `clientSecret` と公開鍵（`keys`）は `payload` に入れない。JSON で表せない値（関数など）は残らない。
  
  これまで `--db sql` と `--db kv` では、上のメタデータを登録しても既定値で動いていた（`default_max_age` による再認証をしない、ID トークンを RS256 で署名する、など）。今後は、こうした列の無いメタデータも、memory のデータベースと同じく登録どおりに効く。起動のたびに `registerClient()` でこうしたメタデータを登録している場合は、新しい生成コードで最初に登録したときから、その値が効く。たとえば `idTokenSignedResponseAlg: 'ES256'` のクライアントは、ES256 の ID トークンの署名鍵が無ければ、RS256 で署名する代わりに `server_error` になる。ciba の `backchannelTokenDeliveryMode` を `ping` か `push` で登録したクライアントは、これまで poll として通っていたが、この OP は poll しか扱わないので、バックチャネル認証リクエストが `unauthorized_client` で拒否されるようになる。列のあるメタデータだけで登録したクライアントは、前と変わらない。
  
  `schema.sql` は `CREATE TABLE IF NOT EXISTS` なので、以前の CLI で作った `--db sql` のデータベースに実行し直しても `payload` 列は増えない。新しい生成コードでクライアントを登録したり読んだりする前に、次の文で列を足す。列が無いままだと、クライアントを読む SQL 文が失敗する。
  
  ```sql
  ALTER TABLE clients ADD COLUMN payload TEXT;
  ```
  
  列を足しただけのクライアントは `payload` が NULL なので、これまでどおり読まれる。列の無いメタデータを持たせるには、`registerClient()` で登録し直す。`--db kv` は移行が要らない。`payload` の無い既存のレコードは、これまでどおり読まれる。
- 53052cd: 拡張機能に `dpop`（OAuth 2.0 Demonstrating Proof of Possession、RFC 9449）を加え、`maronn-oidc generate <framework> --enable dpop` で生成できるようにする。既定は無効で、`--enable dpop` を付けない生成物は変わらない（`.maronn-openid-connect.json` の `features` に `"dpop": false` が増えるだけ）。
  
  DPoP は、このリリースから後のリリースにかけて段階的に組み上げる。まずトークンエンドポイントが DPoP proof を検査してアクセストークンをその鍵に束縛し、続いてリフレッシュトークン、UserInfo エンドポイント、認可エンドポイントの `dpop_jkt`、PAR、`dpop_bound_access_tokens`、サーバーが発行する nonce を足していく。このリリースの `--enable dpop` が生成するのは次のものだけで、どのエンドポイントもまだ DPoP proof を検査しないので、トークンはすべて Bearer のまま発行される。ディスカバリーも、DPoP に対応していることを示す `dpop_signing_alg_values_supported`（RFC 9449 §5.1）をまだ返さない。トークンエンドポイントが DPoP proof を検査するリリースで返し始める。
  
  - `features/dpop/`（Next.js は `_oidc-provider/features/dpop/`）に、DPoP proof の検査（`proof.ts`、`jwk.ts`、`htu.ts`）と、その設定を生成する。設定は `ProviderConfig` の `dpopSigningAlgValuesSupported`（DPoP proof の署名に受け付ける alg。既定は `jwk.ts` が検証できるすべての非対称の alg）、`dpopProofMaxAgeSeconds`、`dpopProofLeewaySeconds`（DPoP proof の `iat` の範囲。既定はどちらも 60 秒）である。どのファイルも Web Crypto だけを使い、core のほかに package を読み込まないので、インストールするものは増えず、エッジのランタイムでも動く。
  - クライアントが直接呼ぶエンドポイント（トークン、UserInfo、イントロスペクション、PAR など）の CORS が、`Access-Control-Allow-Headers` に `DPoP` を加え、`Access-Control-Expose-Headers` に `WWW-Authenticate` を出す。
  
  あわせて、CLI の拡張機能の定義を「上流の ID プロバイダーを package で取り込むもの」から「実験的ではない、任意で足す機能」に改め、`--help` と README に `dpop` を載せる。`generate` と `setup` が出す拡張機能の案内は、有効にした拡張機能ごとに出す（`--enable dpop` だけのときに Google でログインの案内は出ない）。
- 2579615: `--enable dpop` で生成したトークンエンドポイントが、DPoP proof（RFC 9449）を検査し、発行するアクセストークンをその鍵に束縛するようにする。
  
  - クライアントがトークンリクエストの `DPoP` ヘッダーで DPoP proof を送ると、クライアントの認証の後で proof を検査し（`htm` は POST、`htu` は issuer の `/token`、`iat`、`jti` の再利用、alg と署名）、アクセストークンをその鍵に束縛する。JWT のアクセストークンには `cnf.jkt`（鍵の JWK Thumbprint）が入り、保存するアクセストークンのレコードには `cnf` と `tokenType` が残り、トークンレスポンスの `token_type` は `DPoP` になる。イントロスペクションは、このトークンを `cnf` と `token_type: "DPoP"` で報告する。
  - 束縛は、認可コード、リフレッシュトークン、機能が答えるグラント（client_credentials、トークン交換、ID-JAG の引き換え、デバイス認可、CIBA）のどれでも同じに行う。ID-JAG を発行するトークン交換は、ID-JAG がアクセストークンではないので束縛しない。
  - 受け付けない DPoP proof（形式、alg、署名、`htm`、`htu`、`iat`、`jti` のどれかが合わない、使用済み、`DPoP` ヘッダーが複数ある）には、キャッシュさせない 400 の `invalid_dpop_proof`（理由を書いた `error_description` 付き）で応答する。設定の `dpopProofMaxAgeSeconds` か `dpopProofLeewaySeconds` が 0 以上の有限の数でないときは、500 の `server_error` で応答する。
  - `DPoP` ヘッダーの無いリクエストのトークンとレスポンスは、これまでと同じ Bearer である。
  - ディスカバリーが `dpop_signing_alg_values_supported`（RFC 9449 §5.1）を返し始める。値は設定の `dpopSigningAlgValuesSupported` のうち検査が検証できる alg で、一つも無ければ項目ごと返さない。
  - 生成コードには、Hono（Express、Fastify を含む）のトークンエンドポイントのパイプラインに `[verify-dpop-proof]` のステップ（`features/dpop/steps/verify-dpop-proof.ts`）が、Next.js の `token/route.ts` に同じ名前のブロック（`_oidc-provider/features/dpop/token.ts` を呼ぶ）が加わる。
  
  この段階では、次のことはまだ行わない。後のリリースで加える。
  
  - パブリッククライアントのリフレッシュトークンを鍵に束縛すること（RFC 9449 §5 の MUST）と、束縛した認可コードとリフレッシュトークンを提示されたときに同じ鍵の DPoP proof を求めること。
  - UserInfo エンドポイントの `Authorization: DPoP`。それまで UserInfo エンドポイントは、鍵に束縛したアクセストークンも Bearer として受け付ける（RFC 9449 §7.2 は、束縛したトークンを Bearer として受け付けてはならないとしている）。
  - `dpop_bound_access_tokens` と、サーバーが発行する nonce。
  
  `dpop` を有効にしない生成物は、トークンエンドポイントのコードの形だけが変わり、振る舞いは変わらない。パイプラインとルートには `const tokenBinding = undefined;` が入り、それを発行のステップや dispatch へ渡す（束縛の無い値なので、トークンとレスポンスは前と同じ）。Next.js の `token/route.ts` は、アクセストークンのペイロード、保存するレコード、`token_type` を `token-binding.ts` の関数で組み立てるようになる。トークンエンドポイントのパイプライン（Hono、Express、Fastify の `endpoints/token/pipeline.ts`）か Next.js の `token/route.ts` に手を加えている場合は、生成し直したあと、その変更を新しい形に移す。
- 49b22ad: `--enable dpop` で生成したトークンエンドポイントが、パブリッククライアントのリフレッシュトークンを DPoP proof（RFC 9449）の鍵に束縛し、鍵に束縛した認可コードとリフレッシュトークンには同じ鍵の DPoP proof を求めるようにする。
  
  - パブリッククライアント（登録した認証方式が `none`）が DPoP proof を送ったトークンリクエストでは、発行するリフレッシュトークンもアクセストークンと同じ鍵に束縛し、保存するリフレッシュトークンのレコードに `cnf.jkt` を残す（RFC 9449 §5 の MUST）。認可コード、リフレッシュトークン、デバイス認可、CIBA のどのグラントで発行するリフレッシュトークンも同じである。束縛していないリフレッシュトークンを DPoP proof 付きでリフレッシュしたときも、新しいリフレッシュトークンをその鍵に束縛する。
  - コンフィデンシャルクライアントのリフレッシュトークンは、これまでどおり束縛しない。クライアント認証で送り手が限られているためである（RFC 9449 §5）。
  - 鍵に束縛したリフレッシュトークンと認可コード（レコードの `cnf.jkt`）を提示するトークンリクエストは、同じ鍵の DPoP proof を送らなければならない。DPoP proof が無いか別の鍵の DPoP proof なら、キャッシュさせない 400 の `invalid_grant`（理由を書いた `error_description` 付き）で応答し、認可コードを使用済みにせず、リフレッシュトークンもローテーションしない（RFC 9449 §5 / §10）。使用済みのもの、別のクライアントのもの、見つからないものは、これまでどおりグラントの検証が `invalid_grant` で拒否する。
  - 束縛の無い認可コードとリフレッシュトークン、`DPoP` ヘッダーの無いリクエストのトークンとレスポンスは、これまでと同じである。
  - 生成コードには、Hono（Express、Fastify を含む）のトークンエンドポイントのパイプラインに `[validate-dpop-grant-binding]` のステップ（`features/dpop/steps/validate-dpop-grant-binding.ts`）が、Next.js の `token/route.ts` に同じ名前のブロック（`_oidc-provider/features/dpop/token.ts` の `validateDpopGrantBinding()`）が加わる。`[verify-dpop-proof]` のステップは認証したクライアントを受け取り、DPoP proof の鍵の JWK Thumbprint も返すようになった（Hono は `verifyDpopTokenRequest(c, tokenClient)` が `{ dpopJkt, tokenBinding }` を、Next.js は `verifyDpopTokenRequest(request, tokenClient)` が `{ dpopJkt, tokenBinding, dpopRejection? }` を返す）。
  
  この段階の生成 OP は、まだ認可コードを鍵に束縛しない。認可リクエストの `dpop_jkt`（RFC 9449 §10）と PAR の `DPoP` ヘッダーは、後のリリースで加える。それまで認可コードの照合が効くのは、認可トランザクションに `cnf` を入れるよう手を加えた場合だけである。UserInfo エンドポイントの `Authorization: DPoP`、`dpop_bound_access_tokens`、サーバーが発行する nonce も後のリリースである。
  
  `dpop` を有効にしない生成物は、トークンエンドポイントのコメントだけが変わる。トークンエンドポイントのパイプライン（Hono、Express、Fastify の `endpoints/token/pipeline.ts`）か Next.js の `token/route.ts` に手を加えている場合は、生成し直したあと、その変更を新しい形に移す。
- c2bf0b0: `--enable dpop` で生成した UserInfo エンドポイントが、DPoP（RFC 9449）の認証スキームで提示したアクセストークンを受け付け、DPoP の鍵に束縛したアクセストークンを Bearer としては受け付けないようにする。
  
  - `Authorization: DPoP <アクセストークン>` と、`DPoP` ヘッダーの DPoP proof を送ったリクエストでは、DPoP proof を検査し（`htm` はリクエストのメソッド、`htu` は issuer の `/userinfo`、`ath` はそのアクセストークンのハッシュ。RFC 9449 §4.3 / §7）、アクセストークンがその鍵に束縛されている（保存したレコードの `cnf.jkt` が DPoP proof の鍵の JWK Thumbprint と同じ）ときだけクレームを返す（RFC 9449 §7.1）。
  - DPoP proof が無いか受け付けないときは 401 の `invalid_dpop_proof`、アクセストークンが DPoP proof の鍵に束縛されていない（束縛が無い、別の鍵）ときは 401 の `invalid_token` で応答する。`Authorization: DPoP` の値が一つの token68 でない（`DPoP` だけ、空白やコンマを含む値）ときと、フォームのボディの `access_token` も送ったときは 400 の `invalid_request` で応答する（RFC 9449 §7.1、RFC 6750 §2 / §3.1）。どれも理由を書いた `error_description` 付きで、キャッシュさせない。
  - DPoP スキームで提示したリクエストの失敗には、`WWW-Authenticate` の `Bearer realm="UserInfo"` の後ろに、受け付ける alg を並べた DPoP のチャレンジ（`DPoP algs="ES256 …"`）を足し、エラーの情報はそのチャレンジに入れる（RFC 9449 §7.1 / §7.2）。期限切れのトークンや `openid` スコープの無いトークンなど、トークンを取得した後の失敗も同じである。`algs` は、`dpopSigningAlgValuesSupported` のうち検査できる alg で、Discovery の `dpop_signing_alg_values_supported` と同じである。
  - DPoP の鍵に束縛したアクセストークンを Bearer（`Authorization: Bearer` か、フォームのボディの `access_token`）で提示したリクエストは、401 の `invalid_token` で拒否する（RFC 9449 §7.2 の MUST）。Bearer で提示したので、エラーの情報は Bearer のチャレンジに入る。トークンを束縛した鍵の照らし合わせ（この項と上の項の `invalid_token`）は、期限、`openid` スコープ、`aud` の検査の後に行うので、それらに通らないトークンへの答えはこれまでと同じエラー（`openid` スコープが無ければ 403 の `insufficient_scope`）である。
  - `Authorization: DPoP` を送らないリクエストのうち、DPoP の鍵に束縛していないアクセストークンを Bearer で提示したものと、アクセストークンを提示しないものへの答えは、`WWW-Authenticate` が `Bearer realm="UserInfo"` だけなのも含めて、これまでと同じである。
  - 生成コードには、Hono（Express、Fastify を含む）の UserInfo エンドポイントのパイプラインに `[read-dpop-access-token]`（`features/dpop/steps/read-dpop-access-token.ts` の `readDpopUserInfoRequest(c, challenges)`）と `[verify-dpop-access-token]`（`features/dpop/steps/verify-dpop-access-token.ts` の `verifyDpopUserInfoAccess(tokenInfo, dpopJkt)`）のステップが、Next.js の `userinfo/route.ts` に同じ名前のブロック（`_oidc-provider/features/dpop/userinfo.ts` の `readDpopUserInfoRequest(request, challenges)` と `verifyDpopUserInfoAccess(tokenInfo, dpopJkt)`）が加わる。どちらも、保護されたリソースの検査を集めた `features/dpop/resource.ts` を呼ぶ。DPoP の検査のエラーコード（`DpopErrorCode`）に `invalid_token` と `invalid_request` が加わる。
  
  この段階で止めたリリースは、RFC 9449 の MUST のうち、認可コードの鍵への束縛をまだ満たさない。認可リクエストの `dpop_jkt` を読まないので、トークンリクエストの DPoP proof の鍵がそれと違っても拒否しない（§10）。`par` と一緒に有効にしても、PAR の `dpop_jkt` と `DPoP` ヘッダーを受け付けない（§10.1）。どちらも後のリリースで加える。`dpop_bound_access_tokens`（§5.2）、サーバーが発行する nonce（§8 / §9）、認証情報の無いリクエストと Bearer のトークンの失敗にも DPoP のチャレンジを並べること（§7.2 の RECOMMENDED）も後のリリースである。
  
  `dpop` を有効にしない生成物は、UserInfo エンドポイントの `[parse-access-token]` の前に `const dpopAccessToken = undefined;` が入り、アクセストークンを `dpopAccessToken ?? (await …)` で決めるようになる（答えは変わらない）。UserInfo エンドポイントのパイプライン（Hono、Express、Fastify の `endpoints/userinfo/pipeline.ts`）か Next.js の `userinfo/route.ts` に手を加えている場合は、生成し直したあと、その変更を新しい形に移す。
- b0b6ee1: `--enable dpop` で生成した UserInfo エンドポイントが、失敗の応答の `WWW-Authenticate` に、Bearer のチャレンジと並べて DPoP のチャレンジを返すようにする（RFC 9449 §7.2 の RECOMMENDED）。
  
  - チャレンジを付けて答えるどの失敗にも、`Bearer realm="UserInfo"` の後ろに、受け付ける alg を並べた DPoP のチャレンジ（`DPoP algs="ES256 …"`）を並べる。エラーの情報（`error` と `error_description`）は、トークンを提示したスキームのチャレンジだけが伝える。
    - アクセストークンを提示しないリクエスト（Bearer でも DPoP でもない `Authorization` を含む）: `Bearer realm="UserInfo", DPoP algs="…"`（どちらもエラーを伝えない。RFC 9449 Figure 17）。
    - Bearer（`Authorization: Bearer` かフォームのボディの `access_token`）で提示したトークンの失敗: `Bearer realm="UserInfo", error="…", error_description="…", DPoP algs="…"`（RFC 9449 Figure 18）。DPoP の鍵に束縛したアクセストークンを Bearer で提示したときの 401 の `invalid_token` も、この形である。
    - DPoP スキームで提示したトークンの失敗は、これまでどおり `Bearer realm="UserInfo", DPoP algs="…", error="…", error_description="…"` である。
    - ステータスと JSON のボディは変わらない。読めないボディの 400 と、サーバーの誤りの 500 / 503 には、これまでどおりチャレンジを付けない。`WWW-Authenticate` を一つのチャレンジとして読むクライアントは、コンマで並んだ複数のチャレンジを読めるようにする（RFC 9110 §11.6.1）。
  - Bearer と DPoP の両方でアクセストークンを送ったリクエストは、400 の `invalid_request`（`Multiple access token methods are not allowed`）で拒否し、両方のチャレンジにエラーの情報を入れる（RFC 9449 Figure 19）。
    - `Authorization` のフィールドを Bearer と DPoP の二つ送ったリクエスト（Fetch の `Headers` は一つの値にコンマでつなぐ）。これまでは、`Bearer X, DPoP X` は 401 の `invalid_token`、`DPoP X, Bearer X` は DPoP のチャレンジだけがエラーを伝える 400 だった。
    - `Authorization: DPoP` とフォームのボディの `access_token` の両方で送ったリクエスト。400 の `invalid_request` は変わらず、これまで DPoP のチャレンジだけに入れていたエラーを、Bearer のチャレンジにも入れる。`Authorization: DPoP` にトークンが無いか、token68 でない値のときも同じである（これまでは、DPoP のチャレンジだけがその形の誤りを伝える 400 だった）。
    - Bearer のヘッダーとフォームのボディの両方で送ったリクエストは、どちらも Bearer の方法なので、これまでどおり Bearer のチャレンジだけがエラーを伝える。
    - 二つの `Authorization` を検出できるのは、ランタイムが二つの値をつないで渡すとき（Cloudflare Workers、`@hono/node-server`）である。Node.js の `http` モジュールは二つ目の `Authorization` を捨てるので、そのヘッダーから `Request` を作るランタイム（生成する Express と Fastify のアダプタ、`runtime = 'nodejs'` で動く Next.js の UserInfo のルートなど）では、最初のフィールドのスキームのリクエストとして答える。
  - 生成コードでは、`readDpopUserInfoRequest()`（Hono、Express、Fastify では `[read-dpop-access-token]` のステップの `features/dpop/steps/read-dpop-access-token.ts`、Next.js では `userinfo/route.ts` の `[read-dpop-access-token]` のブロックが呼ぶ `_oidc-provider/features/dpop/userinfo.ts`）が DPoP のチャレンジを先に足し、`features/dpop/resource.ts` の `namesBearerAndDpopSchemes(authorizationHeader)` と `features/dpop/error-responses.ts` の `ambiguousUserInfoRequestError()` で両方のスキームのリクエストを拒否する。ステップのラベルは「DPoP のチャレンジを並べ、DPoP スキームのアクセストークンを読んで DPoP proof を検証する」になる。
  
  この段階で止めたリリースも、RFC 9449 の MUST のうち、認可コードの鍵への束縛をまだ満たさない。認可リクエストの `dpop_jkt` を読まないので、トークンリクエストの DPoP proof の鍵がそれと違っても拒否しない（§10）。`par` と一緒に有効にしても、PAR の `dpop_jkt` と `DPoP` ヘッダーを受け付けない（§10.1）。どちらも後のリリースで加える。`dpop_bound_access_tokens`（§5.2）と、サーバーが発行する nonce（§8 / §9）も後のリリースである。
  
  `dpop` を有効にしない生成物は、UserInfo エンドポイントのパイプライン（Hono、Express、Fastify の `endpoints/userinfo/pipeline.ts`）と Next.js の `userinfo/route.ts` の先頭のコメントだけが変わり、答えは変わらない（`WWW-Authenticate` も `Bearer realm="UserInfo"` のチャレンジだけのままである）。
- 9b923f4: `--enable dpop` で生成した認可エンドポイントが、認可リクエストの `dpop_jkt`（DPoP の鍵の JWK Thumbprint、RFC 9449 §10）を読み、そこから発行する認可コードをその鍵に束縛するようにする。
  
  - `dpop_jkt` を付けた認可リクエストから発行した認可コード（SSO、同意画面、ハイブリッドフローのどれでも）は、トークンエンドポイントで、同じ鍵の DPoP proof を送った交換だけが使える。DPoP proof が無い交換と別の鍵の交換は 400 の `invalid_grant` で拒否する（RFC 9449 §10 の MUST）。拒否した交換では、認可コードを使用済みにしない。
  - `dpop_jkt` は、クエリ（`POST` ではボディ）、検証した Request Object、`par` と一緒に有効にしたときは PAR のボディで送ったパラメータのどれからでも読む。Request Object に `dpop_jkt` があれば、クエリの値より優先する（OIDC Core 1.0 §6.1）。
  - 値は、SHA-256 の JWK Thumbprint を正規の base64url にした 43 文字でなければならない。それ以外の値は、`state` と `iss` を付けた `invalid_request`（`dpop_jkt must be a base64url SHA-256 JWK Thumbprint`）でクライアントへリダイレクトする。空の値は省略と同じに扱う（RFC 6749 §3.1）。
  - `dpop_jkt` の無い認可リクエストへの答えは、これまでと同じである。
  - 生成コードには、Hono（Express、Fastify を含む）の認可エンドポイントのパイプラインに `[validate-dpop-jkt]` のステップ（`features/dpop/steps/validate-dpop-jkt.ts` の `validateDpopJktParameter(validatedRequest, params, requestObjectClaims)`）が、Next.js の `authorize/route.ts` に同じ名前のブロック（`_oidc-provider/features/dpop/authorize.ts` の `validateDpopJktParameter(request, requestParams, requestObjectClaims)`）が加わる。どちらも、`features/dpop/binding.ts` の `parseDpopJkt(value)` で値を確かめる。
  
  この段階で止めたリリースは、RFC 9449 の MUST のうち、PAR の `DPoP` ヘッダーをまだ満たさない。`par` と一緒に有効にしても、PAR のリクエストの `DPoP` ヘッダーの DPoP proof を検査せず、その鍵に認可コードを束縛しない（§10.1）。また、PAR のボディの形の正しくない `dpop_jkt` を PAR エンドポイントは受け付け、認可エンドポイントで `invalid_request` になる（プッシュしたリクエストを認可エンドポイントと同じに検証する RFC 9126 §2.1 に、`dpop_jkt` だけまだ合わない）。どちらも後のリリースで加える。`dpop_bound_access_tokens`（§5.2）と、サーバーが発行する nonce（§8 / §9）も後のリリースである。
  
  `dpop` を有効にしない生成物は、認可エンドポイントの `[create-transaction]` の前に `const codeConfirmation = undefined;` が入り、トランザクションを作る処理に渡すようになる（Hono、Express、Fastify では `createAuthorizationTransaction()` の 4 番目の引数、Next.js では `createAuthTransaction()` の結果に重ねる `confirmationRecordOf({ cnf: codeConfirmation })`。答えは変わらない）。認可エンドポイントのパイプライン（Hono、Express、Fastify の `endpoints/authorize/pipeline.ts`）か Next.js の `authorize/route.ts` に手を加えている場合は、生成し直したあと、その変更を新しい形に移す。
- ca48a64: `--enable dpop` を `--enable par` と一緒に指定して生成した PAR エンドポイントが、リクエストの `DPoP` ヘッダーの DPoP proof を検査し、その鍵の JWK Thumbprint をプッシュした認可リクエストの `dpop_jkt` として保存するようにする（RFC 9449 §10.1）。
  
  - `DPoP` ヘッダーを付けて PAR でプッシュした認可リクエストの `request_uri` から発行した認可コードは、トークンエンドポイントで、同じ鍵の DPoP proof を送った交換だけが使える。DPoP proof の無い交換と別の鍵の交換は 400 の `invalid_grant` で拒否する（RFC 9449 §10.1 の MUST）。
  - DPoP proof は、`htm` をリクエストのメソッド、`htu` を issuer の `/par` にして、トークンエンドポイントと同じに検査する。受け付けない DPoP proof（`htu` の違い、二つの `DPoP` ヘッダー、使い終えた `jti` など）は 400 の `invalid_dpop_proof`（理由を書いた `error_description` 付き、`Cache-Control: no-cache, no-store`）で拒否し、リクエストを保存しない。クライアントの認証に失敗したリクエストの DPoP proof は検査せず、その `jti` も覚えない。
  - ボディの `dpop_jkt` と `DPoP` ヘッダーの両方を送ったリクエストは、同じ鍵なら受け付け、違えば 400 の `invalid_dpop_proof`（`dpop_jkt does not match the key of the DPoP proof`）で拒否する（RFC 9449 §10.1 の MUST）。
  - PAR エンドポイントは、プッシュした `dpop_jkt` の形も認可エンドポイントと同じに確かめ、JWK Thumbprint の形でない値を 400 の `invalid_request`（`dpop_jkt must be a base64url SHA-256 JWK Thumbprint`）で拒否する（RFC 9126 §2.1）。これまでは 201 で受け付け、認可エンドポイントで `invalid_request` になっていた。空の値は省略と同じに扱い、`DPoP` ヘッダーがあればその鍵で置き換える。
  - `DPoP` ヘッダーの無いリクエストは、これまでどおり、ボディの `dpop_jkt`（あれば）ごとそのまま保存する。
  - 生成コードには、Hono（Express、Fastify を含む）の PAR エンドポイントのパイプライン（`features/par/endpoints/par/pipeline.ts`）に `[bind-pushed-dpop-key]` のステップ（`features/dpop/steps/bind-pushed-dpop-key.ts` の `bindPushedDpopKey(c, pushedParams)`）が、Next.js の `(par)/par/route.ts` に同じ名前のブロック（`_oidc-provider/features/dpop/par.ts` の `bindPushedDpopKey(request, pushedParams)`）が加わる。鍵の照らし合わせは `features/dpop/binding.ts` の `resolvePushedDpopJkt(dpopJkt, proofJkt)` が行う。`dpop` を有効にして `par` を有効にしない生成物にも、`bindPushedDpopKey` の二つのファイルは入るが、PAR エンドポイントがないので、どこからも呼ばれない。
  
  これで、RFC 9449 §10.1 の二つの方法（ボディの `dpop_jkt` と `DPoP` ヘッダー）の両方を受け付け、鍵が違うリクエストを拒否する。クライアントのメタデータ `dpop_bound_access_tokens`（§5.2）と、サーバーが発行する nonce（§8 / §9）は後のリリースで加える。
  
  `dpop` を有効にしない生成物（`par` を有効にしたもの）は、PAR エンドポイントのクライアントの認証の後に `const dpopBoundParams = undefined;` が入り、検証と保存に `dpopBoundParams ?? pushedParams` を渡すようになる（答えは変わらない）。PAR エンドポイントのパイプライン（Hono、Express、Fastify の `features/par/endpoints/par/pipeline.ts`）か Next.js の `(par)/par/route.ts` に手を加えている場合は、生成し直したあと、その変更を新しい形に移す。
- b3d2eea: `--enable dpop` で生成したトークンエンドポイントが、クライアントのメタデータ `dpop_bound_access_tokens`（RFC 9449 §5.2）を `true` で登録したクライアントの、`DPoP` ヘッダーの無いトークンリクエストを拒否するようにする（RFC 9449 §5.2 の MUST）。
  
  - クライアントは、`registerClient()` に `dpopBoundAccessTokens: true` を渡して登録する（`features/dpop/config.ts` が `RegisteredClient` に足すメンバー）。メモリ、SQL、KV のどのデータベースにも残る。SQL と KV では、列や項目の無いメタデータとしてクライアントの `payload` に入るので、`clients.payload` 列を足していない `--db sql` のデータベースでは、先に `ALTER TABLE clients ADD COLUMN payload TEXT;` を実行する。
  - そのクライアントの `DPoP` ヘッダーの無いトークンリクエストは、キャッシュさせない 400 の `invalid_dpop_proof`（`This client must send a DPoP proof with every token request`）で拒否する。クライアントの認証の直後、どのグラントよりも先に確かめるので、認可コード、リフレッシュトークン、client_credentials、デバイス認可、CIBA、トークン交換、ID-JAG のどのグラントも同じで、拒否したリクエストでは認可コードを使用済みにせず、リフレッシュトークンもローテーションしない。クライアントの認証に失敗したリクエストは、これまでどおり 401 の `invalid_client` である。
  - エラーコードは RFC 9449 §5.2 が決めていないので、DPoP proof の失敗と同じ `invalid_dpop_proof` にした。
  - DPoP proof を送ったリクエストは、これまでどおり DPoP proof を検査し、トークンをその鍵に束縛する。`dpopBoundAccessTokens` を省いたクライアントと `false` のクライアントには、これまでどおり DPoP proof の無いリクエストにも Bearer トークンを発行する。`true` 以外の値（文字列の `"true"` など）は `false` として扱う。
  - 動的クライアント登録で登録したクライアントは、登録したメタデータ（`registrationMetadata`）の `dpop_bound_access_tokens` を読む。動的クライアント登録がこの値を検証して登録するのは後のリリースで、それまでは、動的クライアント登録の設定の `customClientMetadata` に `dpop_bound_access_tokens` の検証関数を足した場合だけ、登録したメタデータに残る。
  - 生成コードには、`features/dpop/binding.ts`（Next.js は `_oidc-provider/features/dpop/binding.ts`）に `dpopBoundAccessTokensOf(client)` と `requireDpopProofForClient(dpopBoundAccessTokens, proof)` が加わり、トークンエンドポイントの `[verify-dpop-proof]` のステップ（Hono の `verifyDpopTokenRequest(c, tokenClient)`、Next.js の `verifyDpopTokenRequest(request, tokenClient)`）がこれらを呼ぶ。`verifyDpopTokenRequest` の引数と戻り値の形は変わらない。
  
  `dpop_bound_access_tokens` を登録したクライアントでも、認可エンドポイントが返すアクセストークン（Implicit Flow の `id_token token`、Hybrid Flow の `code token` など）は Bearer のままである。RFC 9449 §5.2 の要件はトークンリクエストに対するものだからである。サーバーが発行する nonce（§8 / §9）は後のリリースで加える。
  
  `dpop` を有効にしない生成物は、トークンエンドポイントのコメントだけが変わる。
- 846756f: `--enable dpop` と `--enable dynamic-client-registration` を一緒に指定して生成したクライアント登録エンドポイント（`POST /register`）が、クライアントメタデータ `dpop_bound_access_tokens`（RFC 9449 §5.2）を検証して登録し、201 のレスポンスで返すようにする。
  
  - 値は真偽値で、省略すると `false` を登録して返す。そのため `dpop` を有効にした OP では、この値を送らない登録の 201 のボディにも `"dpop_bound_access_tokens": false` が加わる。
  - 真偽値でない値（文字列の `"true"`、数、`null` など）は、何も保存せずに、キャッシュさせない 400 の `invalid_client_metadata`（`dpop_bound_access_tokens must be a boolean`）で拒否する。ほかのメタデータの誤りは先に答え、登録数の上限（429）より先にこの誤りを答える。
  - `true` で登録したクライアントは、登録したメタデータ（`registrationMetadata`）にこの値を持つので、トークンエンドポイントは、そのクライアントの `DPoP` ヘッダーの無いトークンリクエストを 400 の `invalid_dpop_proof` で拒否する。これまで、動的クライアント登録はこの値を理解しないメタデータとして捨てていた。
  - ソフトウェアステートメントの値は、平文の値より優先する。動的クライアント登録の設定の `customClientMetadata` に `dpop_bound_access_tokens` の検証関数を置いている場合は、その関数が返した値（`undefined` を返したときはリクエストの値）を検証して登録するので、すべての動的登録クライアントを `true` にする関数などはそのまま使える。その関数が真偽値でない値を返すと、登録は 400 の `invalid_client_metadata` になる。
  - 生成コードには、`features/dpop/steps/validate-dpop-client-metadata.ts`（Next.js は `_oidc-provider/features/dpop/register.ts`）の `registerDpopClientMetadata()` が加わり、登録エンドポイントの `[validate-dpop-client-metadata]` ブロックがこれを呼ぶ。このファイルは、`dynamic-client-registration` を有効にしない OP にも生成されるが、どこからも呼ばれない。
  
  Next.js の生成物では、`(dynamic-client-registration)/register/route.ts` の処理を Hono のパイプラインと同じステップのブロックに分け、隣に `endpoint.ts` を加える（答えは変わらない）。`route.ts` に手を加えている場合は、生成し直したあと、その変更を新しいブロックへ移す。
  
  `dpop` を有効にしない生成物では、登録への答えは変わらない。生成コードは、上の Next.js のブロックの分割のほか、Hono、Express、Fastify の `features/dynamic-client-registration/endpoints/register/pipeline.ts` と Next.js の `route.ts` に `const dpopClient = undefined;` とそれを渡す引数が加わり、コメントとステップのメタデータが変わる。サーバーが発行する nonce（§8 / §9）は後のリリースで加える。
- ad6c730: `--enable dpop` で生成する DPoP の機能に、サーバーが発行する DPoP の nonce（RFC 9449 §8 / §9）を作って確かめる仕組みを加える。このリリースでは、どのエンドポイントも nonce を求めず、`DPoP-Nonce` ヘッダーも返さないので、OP の応答は変わらない。
  
  - `features/dpop/nonce.ts`（Next.js は `_oidc-provider/features/dpop/nonce.ts`）が加わる。nonce はサーバーに状態を持たず、発行した時刻と 12 バイトの乱数に、秘密の鍵での HMAC-SHA256（発行したサーバーの役割と issuer も入れる）を付けたもので、`issueDpopNonce()` が作り、`verifyDpopNonce()` が確かめる。データベースのテーブルやキーは増えない。認可サーバーの nonce は保護されたリソースで受け付けず、保護されたリソースの nonce は認可サーバーで受け付けない。
  - `features/dpop/proof.ts` の `verifyDpopRequestProof()` の `target`（`DpopProofTarget`）に、省略できる `nonceServer`（`'authorization-server'` か `'resource-server'`）が加わる。渡すと、DPoP proof の `nonce` がそのサーバーの最近の nonce であることを、`jti` を消費する前に確かめ（`validateDpopProofNonce()`）、無いか受け付けないときは `use_dpop_nonce` の `DpopError` を投げる。省略すれば、これまでどおり `nonce` は確かめない。DPoP の検査のエラーコード（`DpopErrorCode`）に `use_dpop_nonce` が加わる。
  - 設定 `ProviderConfig.dpopNonceLifetimeSeconds`（nonce を発行から受け付ける秒数）が加わり、dpop の機能が既定の 120 を与える。
  - nonce の秘密は、Hono、Express、Fastify では `createApp()` / `applyOidc()` に渡す `OidcProviderOptions.dpopNonceSecret`（省略できる）で、dpop の機能がリクエストごとにリクエストコンテキストの `dpopNonceSecret` に入れる。Next.js では環境変数 `OIDC_DPOP_NONCE_SECRET` である。どちらも UTF-8 で 32 バイト以上にし、複数のインスタンスで動かすときはすべてに同じ秘密を与える。秘密が無ければ、インスタンスごと（Workers の Hono では isolate ごと、Node.js の Hono、Express、Fastify ではプロセスごと、Next.js では `next start` のプロセスかサーバーレスの関数のインスタンスごと）に乱数の鍵を作るので、その nonce は、発行したインスタンスのほかと、再起動した後のインスタンスでは受け付けられない。
  - 秘密が 32 バイトより短いときと、`dpopNonceLifetimeSeconds` が 0 以上の有限の数でないときは、nonce を確かめるときに `Error` を投げる（設定の誤り）。
  
  nonce を求めるかどうかの設定と、トークンエンドポイント、PAR エンドポイント、UserInfo エンドポイントが nonce を求めて `DPoP-Nonce` ヘッダーで渡すこと（RFC 9449 §8 / §9）は、後のリリースで加える。nonce を使うかどうかはサーバーが選べる（RFC 9449 §8 / §9 の MAY）ので、nonce を求めないことは RFC 9449 に反しない。
  
  `dpop` を有効にしない生成物は変わらない。
- 61f10c2: `--enable dpop` で生成する OP の認可サーバー（トークンエンドポイントと PAR エンドポイント）が、設定すれば DPoP proof にサーバーの nonce を求めるようにする（RFC 9449 §8）。
  
  - 設定 `ProviderConfig.dpopNonceRequiredAtAuthorizationServer` が加わる（既定は `false`）。Next.js では環境変数 `OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER` を `1` にすると `true` になる。
  - `true` のとき、トークンエンドポイントと PAR エンドポイントは、`DPoP` ヘッダーのあるリクエストには、リクエストを解析した後のどのレスポンス（200・201 もエラーも）にも、次の DPoP proof に入れる nonce を `DPoP-Nonce` ヘッダーで一つ付ける（解析が先に答える 400 の `invalid_request` と、`DPoP` ヘッダーが二つあるか値が空か空白を含むときの 400 の `invalid_dpop_proof` には付けない）。DPoP proof に `nonce` が無いか、認可サーバーが `dpopNonceLifetimeSeconds` 秒（既定は 120）の間に発行した nonce でなければ、400 の `use_dpop_nonce` で拒否する（`error_description` は、無いときは `Authorization server requires nonce in DPoP proof`）。保護されたリソースの nonce は受け付けない。二つのエンドポイントは同じ認可サーバーなので、どちらで渡した nonce もどちらでも使える。
  - nonce は、クライアントの認証の前のブロック（`[require-dpop-nonce]`、PAR では `[require-pushed-dpop-nonce]`）が、DPoP proof を署名を確かめずに分解し、そのクレームを読んで確かめる。そのため、nonce で拒否したリクエストの `private_key_jwt` のクライアントアサーションは消費されず、クライアントは同じクライアントアサーションでやり直せる。DPoP proof の署名とほかのクレームは、これまでどおりクライアントの認証の後で確かめ、そこでも nonce を署名と一緒に確かめ直す。
  - `true` のときに変わるエラーの順: `DPoP` ヘッダーが一つの DPoP proof の形でないリクエスト（二つある、値が空か空白を含む、JWS のコンパクト形式でない、JOSE ヘッダーの `typ` が `dpop+jwt` でない、`alg` か `jwk` が無い、`crit` がある）は 400 の `invalid_dpop_proof` で、nonce の無い DPoP proof を送ったリクエストは 400 の `use_dpop_nonce` で、クライアントの認証の検査より前に答える。クライアントの認証に失敗するリクエストにも、401 の `invalid_client` ではなくこれらで答える。PAR エンドポイントでは、`request_uri` か `request` をプッシュしたリクエストにも、400 の `invalid_request` ではなくこれらで答える（この拒否はクライアントの認証のブロックにあるため）。
  - PAR エンドポイントは、クライアントの認証の後の DPoP proof の検査が `use_dpop_nonce` を投げたときも 400 で答える（PAR のエラーと同じ形で `no-cache, no-store`）。
  - `false` のとき（既定）は、`DPoP-Nonce` を返さず、DPoP proof の `nonce` クレームも確かめないので、トークンと PAR の応答は、下に書く CORS の `Access-Control-Expose-Headers` のほかはこれまでと同じである。`DPoP` ヘッダーの無いリクエストには、設定によらず nonce を渡さず、求めもしない。
  - 秘密は、Hono、Express、Fastify では `createApp()` / `applyOidc()` の `dpopNonceSecret`、Next.js では環境変数 `OIDC_DPOP_NONCE_SECRET` で与え、複数のインスタンスで動かすときはすべてに同じ秘密（32 バイト以上）を与える。秘密が無いと、インスタンスごと（Workers の Hono では isolate ごと、Node.js の Hono、Express、Fastify ではプロセスごと、Next.js では `next start` のプロセスかサーバーレスの関数のインスタンスごと）の鍵で nonce を作るので、ほかのインスタンスに届いたやり直しは、また `use_dpop_nonce` で拒否される。`true` で秘密が 32 バイトより短いときは、`DPoP` ヘッダーのあるリクエストに 500 の `server_error` で答える。
  
  生成コードの変更:
  
  - dpop の機能を有効にすると、クライアントが直接呼ぶエンドポイント（トークン、UserInfo、PAR など）の CORS の `Access-Control-Expose-Headers` が `WWW-Authenticate,DPoP-Nonce` になる（これまでは `WWW-Authenticate`）。設定によらず、DPoP を使わないリクエストへのレスポンスでも変わる。
  - `features/dpop/server-nonce.ts`（`requireDpopNonce()`、`authorizationServerNonceOf()`）、`features/dpop/steps/require-dpop-nonce.ts`（`requireTokenDpopNonce()`）、`features/dpop/steps/require-pushed-dpop-nonce.ts`（`requirePushedDpopNonce()`）が加わる。Next.js では `_oidc-provider/features/dpop/server-nonce.ts` が加わり、`token.ts` に `requireTokenDpopNonce()`、`par.ts` に `requirePushedDpopNonce()` が加わる。`error-responses.ts` に、PAR エンドポイントの DPoP の失敗を 400 の JSON にする `parEndpointRejectionOf()` が加わり、`bindPushedDpopKey()` もそれを使う。PAR のファイルは、par の機能が無くても生成されるが、どこからも呼ばれない。
  - Next.js の `_oidc-provider/http.ts` に、ブロックがレスポンスに付けるヘッダーを預ける `setResponseHeader()` が加わり、`withCors()` が、同じリクエストへのレスポンスにそれを付ける。dpop を有効にしない生成物にも入るが、何も預けなければレスポンスは変わらない。`http.ts` を書き換えて使っている OP は、新しく生成した dpop の機能のファイルを使う前に、`setResponseHeader()` と、`withCors()` でそれを付ける行を写す（無いと `server-nonce.ts` がコンパイルできない）。
  - トークンエンドポイントと PAR エンドポイントの先頭のコメント、`endpoint.ts` の JSDoc（Next.js はルートの JSDoc も）に、nonce のブロックの説明が加わる。dpop を有効にしない生成物では、変わるのはこのコメントと `http.ts` だけである。
  - 生成したトークンエンドポイント（Hono 系の `endpoints/token/pipeline.ts`、Next.js の `token/route.ts` と `token/endpoint.ts`）や PAR エンドポイントを書き換えて使っていて、nonce のブロックを足さずに `dpopNonceRequiredAtAuthorizationServer` を `true` にすると、nonce を渡さないまま DPoP proof の検査が nonce を求め、DPoP のリクエストがすべて `use_dpop_nonce` で拒否される。設定を `true` にする前に、新しく生成したエンドポイントからブロックを写す。
  
  保護されたリソース（UserInfo エンドポイント）は、まだ nonce を求めない（RFC 9449 §9）。nonce を使うかどうかはサーバーが選べる（RFC 9449 §8 / §9 の MAY）ので、これは RFC 9449 に反しない。
- e8d5c47: `--enable dpop` で生成する OP の保護されたリソース（UserInfo エンドポイント）が、設定すれば DPoP proof にサーバーの nonce を求めるようにする（RFC 9449 §9）。
  
  - 設定 `ProviderConfig.dpopNonceRequiredAtResourceServer` が加わる（既定は `false`）。Next.js では環境変数 `OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER` を `1` にすると `true` になる。
  - `true` のとき、UserInfo エンドポイントは、`Authorization: DPoP` でアクセストークンを提示したリクエストには、そのスキームを読んだ後のどのレスポンス（200 もエラーも）にも、次の DPoP proof に入れる nonce を `DPoP-Nonce` ヘッダーで一つ付ける（`Authorization` に Bearer と DPoP を並べたリクエストへの 400、Next.js で署名鍵を読み込めないときの 503、秘密が 32 バイトより短いときの 500 には付けない）。`DPoP` ヘッダーの無い DPoP スキームのリクエストへの 401 の `invalid_dpop_proof` にも付ける。
  - DPoP proof に `nonce` が無いか、保護されたリソースが `dpopNonceLifetimeSeconds` 秒（既定は 120）の間に発行した nonce でなければ、401 の `use_dpop_nonce` で拒否し、エラーは `DPoP` のチャレンジが伝える（`nonce` が無いときは `WWW-Authenticate: Bearer realm="UserInfo", DPoP algs="…", error="use_dpop_nonce", error_description="Resource server requires nonce in DPoP proof"`）。nonce は、DPoP proof の検査が署名と `htm`・`htu`・`iat` を確かめた後、`ath` の前に確かめ、nonce で拒否した DPoP proof の `jti` は覚えない。
  - 保護されたリソースの nonce と認可サーバー（トークンエンドポイントと PAR エンドポイント）の nonce は別のもので、UserInfo エンドポイントは認可サーバーの nonce を、認可サーバーは UserInfo エンドポイントの nonce を受け付けない。
  - Bearer で提示したリクエストとトークンの無いリクエストには、設定によらず nonce を渡さず、求めもしない。
  - `false` のとき（既定）は、`DPoP-Nonce` を返さず、DPoP proof の `nonce` クレームも確かめないので、UserInfo の応答はこれまでと同じである。
  - 秘密は認可サーバーの nonce と同じもの（Hono、Express、Fastify では `createApp()` / `applyOidc()` の `dpopNonceSecret`、Next.js では環境変数 `OIDC_DPOP_NONCE_SECRET`）を使う。複数のインスタンスで動かすときはすべてに同じ秘密（32 バイト以上）を与える。秘密が無いと、インスタンスごと（Workers の Hono では isolate ごと、Node.js の Hono、Express、Fastify ではプロセスごと、Next.js では `next start` のプロセスかサーバーレスの関数のインスタンスごと）の鍵で nonce を作るので、ほかのインスタンスに届いたやり直しは、また `use_dpop_nonce` で拒否される。
  
  生成コードの変更:
  
  - `features/dpop/server-nonce.ts`（Next.js は `_oidc-provider/features/dpop/server-nonce.ts`）に、nonce をレスポンスに付ける `provideDpopNonce()` と、設定が保護されたリソースに nonce を求めるときにその役割を返す `resourceServerNonceOf()` が加わり、UserInfo エンドポイントの dpop の処理（`readDpopUserInfoRequest()`）がそれを使う。Next.js では `_oidc-provider/features/dpop/userinfo.ts` が `server-nonce.ts` を読むようになる。
  - nonce の処理は dpop の機能のファイルの中にあるので、生成した UserInfo エンドポイントを書き換えて使っていても、`[read-dpop-access-token]` のブロックが残っていれば、ブロックを写さずに設定を `true` にできる。
  - UserInfo エンドポイントのコメント（Hono 系はパイプラインの先頭のコメントと `endpoint.ts` の JSDoc、Next.js は `route.ts` の先頭のコメントと JSDoc と `endpoint.ts` の JSDoc）に nonce の説明が加わり、`[read-dpop-access-token]` のブロックの見出しに RFC 9449 §9 が加わる。dpop を有効にしない生成物で変わるのは、このコメントだけである。
- d06bedd: 生成する OP で、ステップとその下の関数が、フレームワークのコンテキスト（`c`）と Web 標準の `Request` / `Response` を受け取らない形にした。
  フレームワークに触れるのは「縁」（ルーティング、ハンドラー、リクエストの値の取り出し、レスポンスの組み立て、画面の描画、依存の組み立て）だけになり、ステップはフレームワークなしで呼べる。
  Hono、Express、Fastify、Next.js のどの生成物でも、ステップとその下のファイルは同じ内容になる。
  Next.js 向けの生成物は、ファイルの配置が大きく変わる（下の「Next.js の生成物」）。
  
  エンドポイントの応答は変わらない。変わるのは次の点である。
  
  - **セッションのリゾルバ（`sessionResolver`）が受け取る値**。`resolve()` の引数が、`Request` から `SessionRequestInput`（`session.ts`。既定は `{ cookie: string | null }`）に変わる。独自のリゾルバを渡している場合は、`request.headers.get('Cookie')` の代わりに `input.cookie` を読む。Cookie 以外の値でセッションを探すときは、`declare module` で `SessionRequestInput` に項目を足し、その値を `Request` から取り出す関数を渡す。Hono、Express、Fastify では `createApp()` / `applyOidc()` の `customSessionRequestInputOf` オプションで、項目を足すと型の上で必須になる。Next.js では `_oidc-provider/provider.ts` の `customSessionRequestInputOf()` で、既定は空のオブジェクトを返し、項目を足すとその `return` が型検査で落ちる。`@maronn-openid-connect/core` は、型引数（`SessionResolver<TInput>`）を持つ版が要る。
  - **機能の `context` フック**。リクエストコンテキスト（`c`）の代わりに、そこまでに組み立てた依存（`ProviderDependencies`）を受け取る。
  - **本文を読む位置**。本文は `Request` から直接 1 回だけ読み、`Content-Type` で拒否するリクエストでも先に本文を読む（応答は変わらない）。Hono の `c.req.text()` のキャッシュを通らないので、OP の前段に本文を読むミドルウェアを置く構成では本文を読めなくなる。そのときは、縁のマッパー（`request.ts`）を `c.req` 経由のものに差し替える。
  - **`POST /register`（`dynamic-client-registration`）のステップ**。ヘッダーで確かめる `[check-request-headers]`（メディアタイプと `Content-Length` の上限、RFC 7591 §3.1）が `[parse-request]` の前に加わる。本文を読む前に拒否する順序と応答は変わらない。`graph` の出力にステップが 1 つ増える。
  - **Express と Fastify の `WebContext`**（`web/web-router.ts`）。縁が使わない Hono 互換のメソッド（`c.req.text()`、`c.req.parseBody()`、`c.text()`、`c.html()`、`c.redirect()`）が無くなる。残るのは `c.req.raw` / `method` / `url` / `header()` / `query()`、`c.json()`、`c.body()`、`c.header()`、`c.set()`、`c.get()` である。
  
  生成コードの形（Hono、Express、Fastify）:
  
  - `dependencies.ts` の `ProviderDependencies` が、設定、署名鍵、ストア、リゾルバなどの依存の型である。ステップは使う分だけを `Pick` で受け取り、`app.ts` の `setRequestContext()` が 1 つのオブジェクトに組み立てて、リクエストコンテキストの `provider` に置く。`c.get('config')` のような個別のキーは無くなる。ハンドラーは `endpoints/handler.ts` の `dependenciesOf(c)` で取り出す。
  - リクエストの値は、縁のマッパー（pipeline の隣の `request.ts`、機能は `features/<id>/request.ts`）が `Request` から取り出し、ステップは取り出し済みの値の型（たとえば `TokenRequestInput`）を受け取る。
  - ステップは `Response` を作らず、レスポンスの記述（`endpoints/response.ts` の `EndpointResponse`）を返す。`endpoints/handler.ts` の `sendResponse()` が、フレームワークのレスポンスにする。`DPoP-Nonce` は、ハンドラーが持つ `responseHeaders` にステップが書き、成功、失敗、途中で返す応答のどれにも付く。
  - 縁だけが使う値（`customSessionRequestInputOf`）は `edge.ts` の `ProviderEdge` で、authorize のハンドラーだけが `edgeOf(c)` で取り出す。`storage` オプションに渡せる関数の型 `ProviderStoresFactory` は、`store.ts` から `edge.ts` に移る。
  - step id と marker は、`[check-request-headers]` が加わるほかは変わらない。機能を外す・並べ替える（`--flow`）ときに、外したブロックだけが読んでいた引数（`request`、`responseHeaders`、`edge`）は、ブロックを持つ関数とその呼び出しから消える。
  
  Next.js の生成物:
  
  - **配置**。`_oidc-provider/endpoints/` と `_oidc-provider/features/<id>/` に、Hono の生成物と同じ内容のステップ（`steps/`）、マッパー（`request.ts`）、レスポンスの記述を置く。Route Handler（`route.ts`）は、同じファイルのブロックを持つ関数でステップを順に呼び、その隣の `endpoint.ts` がステップの並びを持つ。ログインと同意は、ページと Route Handler の両方が呼ぶ `login/pipeline.ts` と `consent/pipeline.ts` がステップを呼ぶ。Route Handler にブロックとして書いていた処理と、`features/<id>/authorize.ts`、`token.ts`、`grant.ts` などの Next.js だけのヘルパーは無くなる。
  - **動いたファイル**。有効な機能の一覧は `_oidc-provider/features.ts` から `_oidc-provider/features/enabled.ts` へ、機能のフックの型は `_oidc-provider/feature.ts` から `_oidc-provider/features/feature.ts` へ、画面の HTML は `_oidc-provider/html.ts` から `_oidc-provider/pages/html.ts` へ移る。`_oidc-provider/app.ts`（オプションの型と依存の組み立て）、`dependencies.ts`、`session.ts`、`edge.ts`、`pages/` が加わり、`_oidc-provider/endpoint.ts`、`transaction.ts`、`authorize/response-mode.ts`、`userinfo/response.ts`、`login/session.ts`、`login/login-method.ts` は無くなる。`_oidc-provider/store.ts` からは、使っていなかった型 `ProviderStoresFactory` が消える。
  - **`provider.ts`**。オプション（`options: OidcProviderOptions`）と実行環境の値（署名鍵、ストア、クライアント）を持ち、`dependencies()` がリクエストごとの依存（`ProviderDependencies`）を返す。Route Handler とページはそれをステップへ渡し、`_oidc-provider/` の下のステップは `provider.ts` を import しない。`provider.ts` を書き換えていた場合は、新しい `provider.ts` に設定を移す。
  - **レスポンス**。ステップが返したレスポンスの記述を、`http.ts` の `toResponse()` が `Response` にする。`DPoP-Nonce` は、Route Handler が持つ `responseHeaders` にステップが書く（`setResponseHeader()` は無くなる）。CORS は今までどおり `withCors()` が付ける。
  - **署名鍵を読み込めないとき**。どのエンドポイントも、ステップを呼ぶ前に止まる。Route Handler は 503 の `server_error` で応答し、ログインと同意のページはエラー画面を描く。これまでは、署名鍵を使うエンドポイントだけが止まっていた。`POST /register` は、メディアタイプと長さを確かめる前に 503 を返す。
  - **エラー画面の文言とフォームの値**。ログイン、同意、トランザクションのエラーで `/oidc-error` へ移すときの `error_description` は、共有のステップが返すもの（Hono の生成物と同じ）になる。フォームの隠しフィールドの `transaction_id` が繰り返されたときは、最後の値を読む。
  - **環境変数**。`OIDC_DPOP_NONCE_SECRET` は `_oidc-provider/features/dpop/feature.ts` が、Google ログインの設定（`readGoogleLoginConfig()`）は `_oidc-provider/features/google-login/feature.ts` が読む。変数の名前と意味は変わらない。
  - **`--flow`**。`maronn-oidc generate nextjs --flow <file>` が、ステップの並べ替えと取り外しを生成コードに反映する。これまでは、Next.js でステップを変えたフロー文書を拒否していた。
  - **`graph` と `explain`**。`maronn-oidc graph nextjs --format json` は、ステップの `module` にステップのファイル（`_oidc-provider/endpoints/token/steps/parse-request.ts` など）を、`functionId` にそのステップの関数を出す。ログインと同意のエンドポイントの `module` は `login/pipeline.ts` と `consent/pipeline.ts` になる。`explain nextjs` も、ステップの関数を Next.js のツリーのパスで示す。
- a70805f: `refresh-token` 機能の生成コードに、リフレッシュトークンをローテーションするかを決める設定 `refreshTokenRotationEnabled` を加える。既定は `true` で、生成物の振る舞いはこれまでと変わらない。
  
  - `true`（既定）: これまでどおり、`refresh_token` グラントのたびに新しいリフレッシュトークンを発行し、提示されたものを使用済みにする。使用済みのものが再び提示されたら、同じグラントのトークンを失効させて `invalid_grant` で拒否する（OAuth 2.1 §4.3.1 / RFC 9700 §4.14.2）。
  - `false`: `refresh_token` グラントでは新しいリフレッシュトークンを発行せず、トークンレスポンスに `refresh_token` を入れない。提示されたリフレッシュトークンを使用済みにしないので、クライアントは同じものを使い続ける（RFC 6749 §6）。認可コードなど、ほかのグラントでの発行は変わらない。有効期限（`refreshTokenAbsoluteLifetime`）と、online refresh token のログインセッションへの束縛も変わらない。
  - `false` にしても、送信者制約の無いパブリッククライアントへの発行は止めない（RFC 9700 §4.14.2 は、パブリッククライアントのリフレッシュトークンを、送信者制約かローテーションのどちらかで守ることを求めている）。どちらにするかは、生成した OP を使うプロジェクトが決める。
  - 設定は、Hono（Express、Fastify を含む）は `createApp()` / `applyOidc()` に渡す `config` で、Next.js は `_oidc-provider/provider.ts` の `createProviderConfig()` に渡す値で変える。生成コードには、宣言を置く `features/refresh-token/config.ts`（Next.js は `_oidc-provider/features/refresh-token/config.ts`）が加わる。`[decide-refresh-token-issuance]` と `[revoke-rotated-refresh-token]` のステップ（Next.js は `decideRefreshTokenIssuance()` と `revokeRotatedRefreshToken()`）がこの設定を読む。
  
  `refresh-token` を有効にしない生成物は変わらない。

### Patch Changes

- 4d7239f: `generate` が、外した機能のブロック（`--flow` で外したステップを含む）を消した後に残すコードを、テンプレートリテラルの `${…}` の中で読む名前まで数えて決めるようにする。これまではテンプレートリテラルを丸ごと読み飛ばしていたので、`${…}` の中でだけ読む import や値を使われていないとみなして消し、生成物がコンパイルできなくなるおそれがあった。テンプレートリテラルや文字列リテラルの中の `//`（`https://${host}` や `'https://example.com'` など）をコメントとみなして、その行の残りを読み飛ばすこともなくなる。今のテンプレートから生成するコードは、どの機能の組み合わせでも変わらない。
- de95538: `generate nextjs` が出力する discovery の Route Handler（`.well-known/openid-configuration/route.ts`）から、`_oidc-provider/scopes.ts` に無い `SUPPORTED_SCOPES` の import を消す。値はどこでも読んでいなかったので、応答は変わらない。TypeScript の `**` はドットで始まるディレクトリに入らないので、`tsconfig.json` の `include` が `src/**/*.ts` だけだと `.well-known` の Route Handler は型検査されず、この誤りは `tsc` のエラーにならないまま残っていた。生成した Next.js のプロジェクトで `.well-known` も型検査する `include` の書き方を、README の「Next.js の生成物」に足した。
- 3a4892b: Next.js の生成コードの UserInfo の Route Handler（`userinfo/route.ts`）を、目印（`// [step-id] …`）の付いたステップのブロックに分ける。署名鍵を読み込む `[load-signing-keys]` はほかの Next.js の Route Handler と共通のブロックで、`[parse-access-token]`、`[resolve-access-token]`、`[resolve-claims]`、`[build-response]`、`[respond]`、`[respond-error]` は Hono の UserInfo のパイプラインと同じステップである。あわせて、ステップを並べた `userinfo/endpoint.ts` と、応答の型（`UserInfoEndpointResponse`、`UserInfoEndpointError`）を置く `userinfo/response.ts` を生成する。
  
  署名付きの UserInfo を作っていた `signedUserInfo()` は、JSON か署名付き JWT かを決める `buildUserInfoResponse()` に入る。トークンの読み取りは `parseBearerAccessToken()`、応答は `respondUserInfo()` と `respondUserInfoError()` が受け持つ。
  `userinfo/route.ts` に手を加えている場合は、生成し直したあと、その変更を新しいブロックへ移す。
  
  UserInfo エンドポイントの応答（ステータス、ボディ、`WWW-Authenticate`、キャッシュのヘッダー）は変わらない。
- 2cdcbc8: 生成コードの UserInfo エンドポイントが、失敗の `WWW-Authenticate` を、受け付ける認証スキームごとのチャレンジを並べて組み立てるようにする。Hono（Express、Fastify を含む）と Next.js の両方が同じ形になる。
  
  - `userinfo/response.ts` に、チャレンジの型（`UserInfoChallenge`、`UserInfoChallenges`、`UserInfoChallengeError`）、`Bearer realm="UserInfo"` の `BEARER_CHALLENGE`、値を組み立てる `userInfoChallengeHeader()` を足す。
  - パイプライン（Next.js では `userinfo()`）は、最初のステップの前でチャレンジの一覧 `challenges` を宣言し、`respondUserInfoError()` に渡す。自分のスキームを受け付ける処理は、この一覧にチャレンジを足せる。
  - エラーの情報は、トークンを提示したスキームのチャレンジだけが伝える。トークンがないときはどのチャレンジも伝えず、どのスキームで提示したのか決められないとき（`everyScheme`）はどのチャレンジも伝える（RFC 9449 §7.2）。ヘッダーとフォームのボディの両方でトークンを送ったときは、どちらも Bearer の方法なので、`Bearer` のチャレンジが伝える。
  - `UserInfoEndpointError` は、`WWW-Authenticate` の文字列の代わりに、チャレンジにどう載せるか（`'without-error'` か、エラーの情報）を二つ目の引数で受け取る。`respondUserInfoError()` は三つ目（Next.js では二つ目）の引数に `challenges` を取る。
  - ステップ `respond-error` の名前（Hono のステップの説明と Next.js の目印）は「受け付ける認証スキームのチャレンジで応答する」になる。
  
  受け付けるのは今は `Bearer` だけなので、UserInfo エンドポイントの応答（ステータス、ボディ、`WWW-Authenticate`、キャッシュのヘッダー）は変わらない。
  二つ目の引数を渡さない `UserInfoEndpointError` は、これまでどおりレスポンスのヘッダーのまま応答するので、`WWW-Authenticate` を直接書いた独自のエラーはそのまま動く。受け付けるスキームのチャレンジを並べたいときは、二つ目の引数に移す。その値は引用符の中にそのまま入るので、RFC 6749 §5.2 で使える文字（`"` と `\` を含まない）だけにする。
- 57abb4a: Next.js の生成コードの PAR の Route Handler（`--enable par` のときの `(par)/par/route.ts`）を、目印（`// [step-id] …`）の付いたステップのブロックに分ける。ブロックは Hono の PAR のパイプラインと同じステップ（`[parse-request]`、`[authenticate-client]`、`[validate-request]`、`[store-request]`、`[respond]`、`[respond-error]`）で、ステップを並べた `(par)/par/endpoint.ts` もあわせて生成する。`[respond]` のブロックが読む値の名前は `response` から `parResponse` に変わる。
  `(par)/par/route.ts` に手を加えている場合は、生成し直したあと、その変更を新しいブロックへ移す。
  
  PAR エンドポイントの応答（ステータス、ボディ、`WWW-Authenticate`、キャッシュのヘッダー）と保存するパラメータは変わらない。
- 67ae8ea: 生成コードに、トークンを鍵に束縛するための本体のモジュール `token-binding.ts`（Hono では `oidc-provider/token-binding.ts`、Next.js では `app/_oidc-provider/token-binding.ts`）を足す。後の段で加える DPoP（RFC 9449）の機能が、トークンを DPoP proof の鍵に束縛するときに使う。
  
  - `TokenBinding`（アクセストークンの確認 `cnf`、`tokenType`、パブリッククライアントのリフレッシュトークンの `refreshTokenCnf`）と、そこから値を決める `tokenTypeOf()`、`accessTokenClaimsOf()`、`accessTokenRecordOf()`、`refreshTokenRecordOf()` を足す。束縛が無ければ `Bearer` と空のオブジェクトを返す。
  - Hono（Express、Fastify を含む）のトークンエンドポイントのステップ `issueAccessToken()`、`persistAccessToken()`、`buildTokenResponse()` と、リフレッシュトークンの `issueRefreshToken()`（Next.js の `features/refresh-token/token.ts` も）は、省略できる入力 `binding` を受け取る。渡すと、アクセストークンに `cnf` が入り、保存するアクセストークンのレコードに `cnf` と `tokenType` が、リフレッシュトークンのレコードに `refreshTokenCnf` が `cnf` として残り、トークンレスポンスの `token_type` が束縛の `tokenType` になる。ステップの説明の入力には、省略できる `tokenBinding` が加わる。
  
  今はどのパイプラインも Route Handler も `binding` を渡さないので、トークンエンドポイントの応答、発行するアクセストークン、保存するレコードは変わらない。
  `buildTokenResponse()` の戻り値の型（`TokenEndpointResponse`）も変わらない。
- aa2c3d5: 生成コードの、機能が答えるグラントの dispatch が、トークンを鍵に束縛する省略できる入力 `binding`（`token-binding.ts` の `TokenBinding`）を受け取るようにする。後の段で加える DPoP（RFC 9449）の機能が、`client_credentials`、デバイス認可、CIBA、トークン交換、ID-JAG の引き換えで発行するトークンを、DPoP proof の鍵に束縛するときに使う（RFC 9449 §5 は、グラントの種類によらずアクセストークンを束縛するとしている）。
  
  - Hono（Express、Fastify を含む）のステップ `issueClientCredentialsToken()`、`redeemDeviceCode()`、`redeemCibaRequest()`、`exchangeToken()`、`redeemIdJag()` は、最後の引数に `binding` を受け取る。ステップの説明の入力には、省略できる `tokenBinding` が加わる。
  - Next.js の `dispatchClientCredentials()`、`dispatchDeviceCode()`、`redeemDeviceCode()`、`dispatchCiba()`、`redeemCibaRequest()`、`dispatchTokenExchange()`、`exchangeToken()`、`dispatchIdJagRedemption()`、`redeemIdJag()` も、最後の引数に `binding` を受け取る。
  - `binding` を渡すと、アクセストークンに `cnf` が入り、保存するアクセストークンのレコードに `cnf` と `tokenType` が残り、レスポンスの `token_type` が束縛の `tokenType` になる。デバイス認可と CIBA は、束縛が `refreshTokenCnf` を持つときだけ、リフレッシュトークンのレコードにもそれを `cnf` として残す。
  
  今はどのパイプラインも Route Handler も `binding` を渡さないので、これらのグラントの応答、発行するアクセストークン、保存するレコードは変わらない。
  `client_credentials` とトークン交換のレスポンスは、core が組み立てたレスポンスの `token_type` を上書きする形にしたので、レスポンスのメンバーとその順番も変わらない。
- 1d36a5b: 生成コードのイントロスペクションエンドポイントが、鍵に束縛したアクセストークンを、保存したレコードの確認（`cnf`）と `token_type` を付けて報告するようにする（RFC 9449 §6.2）。後の段で加える DPoP（RFC 9449）の機能が束縛したトークンを、不透明な文字列のトークンを受け取るリソースサーバーがイントロスペクションで確かめられるようにするためである。
  
  - 本体のモジュール `token-binding.ts` に、レコードの `cnf` を読む `confirmationOf()` と、有効なアクセストークンのイントロスペクションのレスポンスに `cnf` と `token_type` を加える `withTokenBinding()`、トークンの種類の値 `DPOP_TOKEN_TYPE`（`DPoP`）を足す。
  - `cnf` が DPoP の確認のメソッド `jkt` を持てば、`token_type` はレコードの `tokenType` によらず `DPoP` にする。ほかの確認のメソッドでは、レコードの `tokenType` が文字列ならそれを、そうでなければ前と同じ `token_type` を返す。
  - Hono（Express、Fastify を含む）の `describeIntrospectedToken()` と、Next.js の `(introspection)/introspect/route.ts` の `[build-response]` のブロックが、有効なアクセストークンのレスポンスを `withTokenBinding()` に通す。`jwt-introspection-response` 機能の署名付きの応答にも、同じ `cnf` と `token_type` が入る。リフレッシュトークンのレスポンスは変えない。
  
  今はどのパイプラインも Route Handler もトークンを束縛しないので、`cnf` の無いレコードのイントロスペクションの答え（メンバーとその順番）は変わらない。
  独自のコードでアクセストークンのレコードに `cnf` を保存している場合は、そのトークンのイントロスペクションの答えに `cnf` が加わる。
- 019a813: 生成コードが、認可リクエストを鍵に束縛したとき、その確認（`cnf`）を認可トランザクションから、そこから発行する認可コードのレコードへ引き継ぐようにする（RFC 9449 §10）。後の段で加える DPoP（RFC 9449）の機能が、認可リクエストの `dpop_jkt` の鍵をトランザクションに入れ、トークンエンドポイントで認可コードの鍵と DPoP proof の鍵を照らし合わせられるようにするためである。
  
  - 本体のモジュール `token-binding.ts` に、レコードの `cnf` を別のレコードへ展開できる形で返す `confirmationRecordOf()` を足す。`cnf` が無いか JSON のオブジェクトでなければ、空のオブジェクトを返す。
  - Hono（Express、Fastify を含む）の認可エンドポイントのステップ `createAuthorizationTransaction()` は、省略できる 4 つ目の入力 `codeConfirmation` を受け取り、渡されたときはそれを `cnf` としてトランザクションに入れる。ステップの説明の入力には、省略できる `codeConfirmation` が加わる。
  - 認可コードを発行するところ（Hono の `issueAuthorizationCodeResponse()` と `issueConsentedAuthorizationCode()`、Next.js の `authorize/route.ts` と `consent/decision/route.ts`、両方の `hybrid-flow` 機能）は、トランザクションの `cnf` を認可コードのレコードに入れる。`hybrid-flow` 機能の `issueHybridTokens()` は、そのための省略できる入力 `codeConfirmation` を受け取る。
  
  今はどのブロックもトランザクションに `cnf` を入れないので、トランザクションと認可コードのレコード、認可レスポンスは変わらない。
  独自のコードでトランザクションに `cnf` を保存している場合は、そのトランザクションから発行する認可コードのレコードにも `cnf` が入る。トークンエンドポイントはまだ認可コードの `cnf` を確かめないので、そうした認可コードも今までどおり DPoP proof なしで交換できる。
- 393e63f: CLI の README の拡張機能 `dpop` の説明に、生成する `features/dpop/`（Next.js は `_oidc-provider/features/dpop/`）のファイルの一覧と、設定で変えられない方針（受け付ける alg と鍵の形、`htu` の比べ方、束縛の規則、nonce の形、エラーの応答など）を直す場所と、DPoP（拡張）のガイドへの案内を足した。
  
  `--db sql` の `client_assertion_jtis` テーブルと、`--db kv` の `client_assertion_jti:<hash>` のキーの説明に、`dpop` を有効にすると、受け付けた DPoP proof（鍵と `jti` から作ったハッシュ）もその DPoP proof を受け付ける最後の秒まで入ることを書いた。これまでの生成物も同じ動きで、説明が足りなかった。
  
  生成されるコードと、生成した OP の動きは変わらない。
- 9456456: `--flow` で読むフロー文書の検査が、生成したパイプラインで実行されなくなる並びと、DPoP（RFC 9449）の検査を飛ばす並びを拒否するようになった。どちらも、ステップの並びを変えた文書の話である。`generate` でその並びに従うのは Hono、Express、Fastify の生成物だが、検査は文書を読むときに行うので、`maronn-oidc graph --flow` も、フレームワークを指定しないときや `nextjs` を指定したときを含めて、同じ文書をエラーで拒否し、図を描かない。
  
  - 応答するステップ（`kind` が `respond` のステップ。`respond` や `/authorize` の `continue-to-login`）より後にステップを置いた文書を、`endpoint "<エンドポイント>": step "<ステップ>" must come before step "<応答するステップ>", which answers the request` のエラーで拒否し、何も書き込まない。これまで `generate` は受け付け、そのステップのブロックをパイプラインの `return` の後に置いたため、そのステップは実行されなかった。たとえば `/revoke` の `revoke-token` を `respond` の後に置いた文書から生成した OP は、トークンを失効させずに 200 で応答するものになっていた。失敗の応答を返すステップ（`respond-error`）と、ほかのステップが呼ぶステップ（`/authorize` の `issue-authorization-code`）は、どこに置いても実行されるかどうかが変わらないので、この検査の対象にしない。
  - `dpop` を有効にした文書では、UserInfo エンドポイントの `verify-dpop-access-token` を `resolve-claims` より前に、トークンエンドポイントの `verify-dpop-proof` を `dispatch-id-jag-issuance`（`id-jag`）より前に置くことを求める。これまでは、`verify-dpop-access-token` を `respond` の後に置いた文書を受け付け、そこから生成した OP は、DPoP の鍵に束縛したアクセストークンを Bearer として提示されても、別の鍵の DPoP proof と一緒に提示されても受け付けるものになっていた（RFC 9449 §7.1 / §7.2 の MUST に反する）。`dispatch-id-jag-issuance` を `verify-dpop-proof` より前に置いた文書も受け付け、そこから生成した OP は、ID-JAG を求めるトークン交換の `DPoP` ヘッダーを検査せず、`dpop_bound_access_tokens` を登録したクライアントが `DPoP` ヘッダーを付けずに求めても ID-JAG を発行するものになっていた（RFC 9449 §5 / §5.2 の MUST に反する）。ほかの機能のグラントのステップは、`verify-dpop-proof` が決める束縛（`tokenBinding`）を読むので、これまでもその後に置くことを求めていた。
  - 出力が変わるのは `dpop` を有効にしたときだけで、変わるのは二つのステップの `before` である。Hono、Express、Fastify の生成物では、`features/dpop/steps/verify-dpop-access-token.ts` の `meta` に `before: ['resolve-claims']` が、`features/dpop/steps/verify-dpop-proof.ts` の `meta` の `before` に `'dispatch-id-jag-issuance'` が加わる。`maronn-oidc graph --format json` が書く文書でも、どのフレームワーク（`nextjs` を含む）でも、この二つのステップの `before` が同じように変わる。`'dispatch-id-jag-issuance'` は `id-jag` を有効にしないときも加わり、そのときは文書に無いステップの名前として検査で無視される（`dispatch-id-jag-issuance` の `before` の `'dispatch-token-exchange'` と同じ扱い）。生成した OP の動きは変わらない。Next.js の生成コードには、この変更は入らない。
  - `maronn-oidc --help` と CLI の README のフロー文書の説明に、応答するステップより後にステップを置けないことを足した。
  
  `dpop` を有効にしないときは、`maronn-oidc graph --format json` が書く文書も、その文書をそのまま使って生成するときと、コマンドラインの機能フラグだけで生成するときの出力も、これまでと同じである。`dpop` を有効にしたときも、変わるのは上の二つの `before` だけである。応答するステップより後にステップを置いた文書を使っていた場合は、そのステップを応答するステップより前に移す。Next.js の生成物は、ステップの並びを変えた文書をもともと受け付けないので、生成できる文書は変わらない。
- bf98d30: `--enable dpop` で生成する OP で、認可サーバーが DPoP の nonce を求めるとき（`dpopNonceRequiredAtAuthorizationServer: true`。Next.js は環境変数 `OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1`）、トークンエンドポイントと PAR エンドポイントが、クライアントの認証の前に受け付けた nonce を、認証の後で古いとして拒否しないようにした（RFC 9449 §8）。
  
  - nonce は、クライアントの認証の前のブロック（`[require-dpop-nonce]`、PAR では `[require-pushed-dpop-nonce]`）と、認証の後の DPoP proof の検査（`[verify-dpop-proof]`、PAR では `[bind-pushed-dpop-key]`）の二か所で確かめる。これまでは二つの検査がそれぞれ今の時刻を読んだので、受け付ける期間（`dpopNonceLifetimeSeconds`）の最後の秒にある nonce は、認証の前の検査を通り、認証が秒をまたぐと（`jwks_uri` から鍵を取るなど）認証の後の検査で 400 の `use_dpop_nonce` になった。そのときには `private_key_jwt` のクライアントアサーションの `jti` を使っているので、同じクライアントアサーションでやり直すと 401 の `invalid_client` になった。
  - この版から、認証の後の検査は、認証の前の検査が nonce を受け付けた時刻で nonce を確かめる。そのようなリクエストは、nonce では拒否されず、後の検査の答えを受け取る（ほかに誤りが無ければトークンレスポンス、PAR エンドポイントは 201）。生成したパイプラインでは nonce で拒否するのは認証の前の検査だけになり、nonce で拒否したリクエストのクライアントアサーションは使用済みにならない（DPoP のガイドと CLI の README が言うとおり、同じクライアントアサーションでやり直せる）。
  - 応答が変わるのは、設定が `true` で、認証の前の検査を通った nonce が認証の間に期間を過ぎたリクエストだけである。設定が `false`（既定）のとき、`DPoP` ヘッダーの無いリクエスト、UserInfo エンドポイントの応答は変わらない。DPoP proof の `iat` は、これまでどおり認証の後の時刻で確かめる。
  
  生成コードの変更（`dpop` を有効にしたときだけ。有効にしない生成物は変わらない）:
  
  - `features/dpop/server-nonce.ts`（Next.js は `_oidc-provider/features/dpop/server-nonce.ts`）の `requireDpopNonce()` が、nonce を受け付けた時刻を覚えるようになり、それを返す `dpopNonceCheckedAtOf()` が加わる。時刻は、Hono、Express、Fastify ではリクエストコンテキストの `dpopNonceCheckedAt` に、Next.js ではリクエストのオブジェクトをキーにした `WeakMap` に置く。
  - `features/dpop/proof.ts` の `DpopProofTarget` に、nonce を確かめる時刻 `nonceCheckedAt?: number` が加わる。渡さなければ、これまでどおり今の時刻で確かめる。トークンエンドポイントの `verifyDpopTokenRequest()` と PAR エンドポイントの `bindPushedDpopKey()` が、`dpopNonceCheckedAtOf()` の時刻を渡す。
  - パイプライン、Route Handler、ステップの meta（id と並び。`graph` の出力）は変わらない。ステップのファイルで変わるのは、`features/dpop/steps/verify-dpop-proof.ts` と `features/dpop/steps/bind-pushed-dpop-key.ts` の関数と、`steps/require-dpop-nonce.ts` と `steps/require-pushed-dpop-nonce.ts` の JSDoc である（Next.js では、同じ関数と JSDoc が `_oidc-provider/features/dpop/token.ts` と `par.ts` にある）。認証の前のブロックを除いて書き換えたパイプラインでは、認証の後の検査がこれまでどおり今の時刻で nonce を確かめる。
- 9a4d8e3: DPoP の nonce と、自前のストアが保つレコードの項目についての説明を、生成コードの動きに合わせて正確にしました。
  生成コードの動きは変わりません。変わるのは、生成するファイルのコメントと JSDoc、`--help` と `generate` / `setup` の後に出す `dpop` の案内、README です。
  
  - `dpopNonceRequiredAtAuthorizationServer: true` のトークンエンドポイントと PAR エンドポイントについて、`DPoP-Nonce` を付けないレスポンスを書きました。`DPoP` ヘッダーの値が二つあるか、空か、空白を含むリクエストへの 400 の `invalid_dpop_proof` と、nonce の秘密が 32 バイトより短いときの 500 です。これまでの説明は、`DPoP` ヘッダーのあるリクエストへのどのレスポンスにも nonce が付くと読めました。UserInfo エンドポイント（`dpopNonceRequiredAtResourceServer: true`）の説明にも、秘密が短いときの 500 には nonce が付かないことを足しました。
  - `store.ts` のストアの契約、`db/stores.ts` の先頭のコメント、README の「stores.ts を書き換えるときに保つ動き」に、トランザクション、認可コード、アクセストークン、リフレッシュトークンのストアは、受け取ったレコードの項目を、型に無いものも含めて保存して返すことを書きました（認可コードとアクセストークンの `transactionId` は、トランザクションの状態の記録に使う値なので返さなくてよい）。型に無い項目の一つが鍵への束縛の確認 `cnf` で、これを落とすストアでは、`dpop` で鍵に束縛した認可コードとリフレッシュトークンが DPoP proof 無しで使え、束縛したアクセストークンが Bearer トークンとして通ります。自前の `ProviderStores` を使っている場合や `stores.ts` を書き直した場合は、これらのレコードの `cnf` を保存して返しているかを確かめてください。
- 7afe149: リクエストオブジェクト（`request`、`request_uri`）の中の `response_mode` で認可レスポンスを返すようにする。OIDC Core 1.0 §6.3.3 は、リクエストオブジェクトとクエリの両方にあるパラメータにはリクエストオブジェクトの値を使うと定めているが、`mergeRequestObjectParams()` が上書きするパラメータに `response_mode` が無く、クエリの値しか使っていなかった。0.14.0 の `form-post-response-mode` の変更履歴は「`response_mode` は Request Object の中にあっても読む」と書いていたが、そのとおりには動いていなかった。
  
  - 検証できたリクエストオブジェクトに `response_mode` があれば、クエリの値より優先して使う。`form_post`、フラグメント（`implicit-flow`）、JARM の `query.jwt` と `jwt`（`--enable jarm`）のどれも同じである。
  - リクエストオブジェクトを検証した後に見つけたエラー（`prompt=none` の `login_required`、`response_type` か `client_id` がクエリと違うときの `invalid_request` など）も、そのモードで返る。
  - 検証できないリクエストオブジェクトのエラー（`invalid_request_object` など）は、これまでどおりリダイレクトせずに OP のエラー画面か JSON で返し、どのレスポンスモードも使わない。
  - 生成コードは、レスポンスモードを決める関数（Hono、Express、Fastify の `resolveFormPostResponseContext()`、`resolveJarmResponseContext()`、`resolveFragmentResponseContext()`、Next.js の同じ名前の関数）の JSDoc だけが変わる。振る舞いは、生成物が使う `@maronn-openid-connect/core` を新しい版にすると変わる。
  
  `response_mode` をリクエストオブジェクトに置かないクライアントへの応答は変わらない。リクエストオブジェクトに `response_mode` を置くクライアントへの応答は、クエリの値か response type の既定のモードから、リクエストオブジェクトの値のモードに変わる。

## 0.17.0

### Minor Changes

- 7931cbf: 生成する OP が、client_credentials グラントと、`openid` スコープを伴わない OAuth 2.0 の認可リクエストに応答する
  
  - 機能 `client-credentials` を追加する（既定で有効。`--disable client-credentials` で外す）。トークンエンドポイントが `grant_type=client_credentials`（RFC 6749 §4.4 / OAuth 2.1 §4.2）に応答し、`grant_types` に `client_credentials` を登録したコンフィデンシャルクライアントへ、クライアント自身のアクセストークン（`sub` は `client_id`、RFC 9068 §2.2）を発行する。スコープはクライアントが登録した `scope` の範囲に限り、`openid` / `offline_access`、リフレッシュトークン、ID Token は発行しない。`aud` は issuer で、`audience` パラメータで指定できるリソースは `ProviderConfig.clientCredentialsAllowedAudiences`（既定は空）に挙げたものだけ（外れれば `invalid_target`）。discovery の `grant_types_supported` に `client_credentials` を広告する。Next.js は `OIDC_CLIENT_CREDENTIALS_ALLOWED_AUDIENCES`（カンマ区切り）で許可するリソースを設定する
  - **挙動の変化**: `ProviderConfig.requireOpenIdScope`（既定 `false`）を追加し、`scope` に `openid` のない認可リクエストを、OAuth 2.0 の認可リクエストとして受け付ける（OIDC Core 1.0 §3.1.2.2）。これまでは `invalid_scope` で拒否していた。認可コードを交換するとアクセストークンだけが返り、ID Token は発行しない。そのアクセストークンを UserInfo エンドポイントは `insufficient_scope` で拒否する。`code` 以外の `response_type`（Implicit Flow と Hybrid Flow）は、設定によらず `openid` を求める。これまでどおり OpenID Connect のリクエストだけを受け付けるには `requireOpenIdScope: true` を渡す（Next.js は `OIDC_REQUIRE_OPENID_SCOPE=1`）
  - **挙動の変化**: `scope` のない認可リクエストのエラーが、既定の設定では `invalid_request`（`Missing required parameter: scope`）から `invalid_scope`（`Missing scope: this authorization server defines no default scope`）に変わる（RFC 6749 §3.3）。`requireOpenIdScope: true` では `invalid_request` のまま
  - `--enable par` の PAR エンドポイントと、`--enable device-authorization-grant` のデバイス認可エンドポイントも `requireOpenIdScope` に従う。デバイス認可の `device_code` の引き換えは、`scope` に `openid` があるときだけ ID Token を返す。CIBA は仕様どおり常に `openid` を求める（CIBA Core 1.0 §7.1）
  - 生成コードの変更: デバイス認可エンドポイントの `validateDeviceAuthorizationRequest()` が、設定を読むために第 1 引数でリクエストコンテキスト `c` を受け取る（Hono / Express / Fastify）

## 0.16.0

### Minor Changes

- 677ee40: 生成する OP が、クライアントの `jwks_uri`（RFC 7591 §2）と `request_object_signing_alg`（OpenID Connect Dynamic Client Registration 1.0 §2）を扱えるようにする
  
  - `registerClient()` に `jwksUri` と `requestObjectSigningAlg` を登録できる。`jwksUri` と `keys` を両方持つクライアントと、http(s) の絶対 URL でない `jwksUri` は、何も書き込まずに Error で拒否する。`--db sql` は `clients` の `jwks_uri` と `request_object_signing_alg` 列に、`--db kv` はクライアントのレコードの `jwks_uri` と `request_object_signing_alg` に保存する
  - 既定の `ClientKeyResolver`（新しい base のファイル `client-jwks-uri.ts`）が、`jwksUri` を持つクライアントの `clientJwksUriPurposes` の用途の鍵を `jwks_uri` から取得して返す。取得は鍵が必要になったときだけで、https の公開ホストに限り、リダイレクトに従わず、タイムアウトと本文・鍵の数の上限を持つ。鍵は `Cache-Control: max-age` を 30 〜 300 秒に丸めた期間キャッシュし、見慣れない kid では取り直す（OIDC Core 1.0 §10.1.1。既定で 30 秒に 1 回まで）。設定は `ProviderConfig` の平たいフィールド（`allowInsecureClientJwksUri`、`clientJwksUriCacheTtlSeconds`、`clientJwksUriCacheMinTtlSeconds`、`clientJwksUriCacheMaxTtlSeconds`、`clientJwksUriRefetchIntervalSeconds`、`clientJwksUriTimeoutMs`、`clientJwksUriMaxBytes`、`clientJwksUriMaxKeys`、`clientJwksUriCacheMaxEntries`、`clientJwksUriPurposes`）で、1 項目ずつ上書きできる。Hono / Express / Fastify は `applyOidc` の `outboundFetch` で取得に使う fetch を差し替えられ、`clientKeyResolver` に渡した resolver も同じく包む（`jwksUri` を持つクライアントの対象の用途は `jwks_uri` の鍵を返し、それ以外は渡した resolver が答える）
  - request-object 機能は、受け付ける alg を `requestObjectSigningAlgValuesSupported`（既定は RS256、RS384、RS512、ES256、ES384、ES512）で決め、discovery の `request_object_signing_alg_values_supported` に広告する。クライアントが `requestObjectSigningAlg` を登録していれば、その alg の Request Object だけを受け付ける（OIDC Core 1.0 §6.3.2）。鍵は JOSE ヘッダーの検査を通った後でだけ、`kid` を手がかりに読む
  - `--enable dynamic-client-registration` の登録エンドポイントは、`jwks_uri` を登録して 201 応答に返す（設定 `acceptJwksUri`、既定 `true`。登録時には取得しない）。`request_object_signing_alg` は discovery が広告する alg の値だけを受理し、`jwks` も登録するときはその alg で使える鍵を要求する。request-object 機能の無い OP では `request_object_signing_alg` を無視する
  - 取得できない `jwks_uri` のクライアントの Request Object は、理由を含まない固定文言（`the client jwks_uri could not be retrieved`）の `invalid_request_object` で拒否し、理由は `console.warn` に出す
- 7bd9215: `--enable dynamic-client-registration` が生成する登録エンドポイントで、受理するメタデータを広げ、登録の判定を差し替えられるようにする（RFC 7591 / OpenID Connect Dynamic Client Registration 1.0）
  
  - `response_types` に、この OP が答える response_type（implicit-flow / hybrid-flow を生成していれば `id_token`、`id_token token`、`code id_token`、`code token`、`code id_token token`）を登録できる。`grant_types` と `response_types` の対応（RFC 7591 §2.1。`code` は `authorization_code`、`token` と `id_token` は `implicit`）が崩れた登録は `invalid_client_metadata` で拒否する
  - 登録できる `token_endpoint_auth_method` と `grant_types` を `features/dynamic-client-registration/config.ts` の `tokenEndpointAuthMethods` / `grantTypes`（Next.js は `_oidc-provider/features/dynamic-client-registration/config.ts`）で広げられる。`grantTypes` は OP が答える grant に絞られ、既定は `authorization_code`、`refresh_token`、`implicit`。`client_secret` 系以外の方式（`private_key_jwt` など）を登録したクライアントには `client_secret` を発行しない
  - `scope`（登録したクライアントの許可 scope 一覧になる。`--scope` を宣言した OP では標準スコープと宣言したスコープだけ）、`client_uri`、`logo_uri`、`tos_uri`、`policy_uri`、`contacts`、`software_id`、`software_version`、`application_type`（既定 `web`。OIDC Registration 1.0 §2 の `redirect_uris` の制約を、省略時も `web` として適用する）、`default_max_age`、`id_token_signed_response_alg` / `userinfo_signed_response_alg`（署名鍵の alg に限る。`id_token_signed_response_alg` は既定 `RS256` を登録する）、`jwks`（RSA / EC の公開鍵。`ClientKeyResolver` の用途 `jwksPurposes` に登録し、署名付き Request Object の検証に使える）を受理し、201 応答に返す。`jwks` と `jwks_uri` の併記は拒否し、`jwks_uri` 単独は理解しないメタデータとして無視する
  - `software_statement`（RFC 7591 §2.3）を受け付けられるようにする。設定 `verifySoftwareStatement` に渡した関数が検証して返したメタデータを平文の値に優先して適用し、statement をそのまま応答に返す（§3.1.1 / §3.2.1）。関数を設定した OP はすべての登録に `software_statement` を要求し（無ければ `invalid_client_metadata`）、関数は `invalid_software_statement` / `unapproved_software_statement` で拒否する（§3.2.2）。関数を渡さない既定では、これまでどおり statement を無視する。生成コードは statement を自分では検証しない
  - initial access token の判定を設定 `verifyInitialAccessToken` に渡した関数に委ねる。関数を設定した OP は Bearer トークンの無い登録を 401 で断り、トークンの可否は関数が決める。生成コードはトークンを自分では検証せず、固定文字列の設定 `initialAccessToken` と環境変数 `OIDC_DCR_INITIAL_ACCESS_TOKEN` は無くなる。標準外のメタデータの検証関数の表 `customClientMetadata`（返した値を登録して応答に返す）も同じ `config.ts` にあり、どれも Hono / Express / Fastify では `applyOidc` の `dynamicClientRegistration` オプション、Next.js では `config.ts` の `extendDynamicClientRegistrationConfig()` から渡せる
  - オプションで渡した一覧（`tokenEndpointAuthMethods`、`grantTypes`、`jwksPurposes`）とカスタムメタデータの表は、生成コードの既定に追加される（`extendDynamicClientRegistrationConfig`）。数値の設定と判定関数は置き換わる
  - 登録レコードは `RegisteredClient.registrationMetadata` に登録した全メタデータ（カスタムメタデータを含む）を持ち、`jwks` の鍵は `clientKeyResolver` から用途ごとに引ける。Next.js の `ProviderContext`（`_oidc-provider/feature.ts`）に `clientKeyResolver` が加わり、`provider.ts` の `clientKeyResolver` は機能の context フックを通る
  - OP が適用した既定値（`token_endpoint_auth_method`、`grant_types`、`response_types`、`application_type`、`id_token_signed_response_alg`）をすべて登録メタデータとして 201 応答に返す（OIDC Registration 1.0 §3.2）。`application_type` を省略して `implicit` を登録するクライアントは、https かつ `localhost` 以外の `redirect_uris` が要る
  - 検証エラーの文言を一部変える。`response_types` の拒否は「この OP が答える response_type の一覧」を、`grant_types` の拒否は「登録できる grant の一覧」を示す
- db21c31: 生成する OP が、private_key_jwt のクライアント認証、`request_uri`、ログイン画面と同意画面のクライアントの表示を扱えるようにする（OpenID Certification の Dynamic OP プロファイルに合わせる）
  
  - private_key_jwt（OIDC Core 1.0 §9）: トークン、イントロスペクション、リボケーション、PAR、Device Authorization、CIBA のエンドポイントが、クライアントアサーションを core の部品で検証する（base の新しいファイル `client-auth.ts`）。`aud` はそのエンドポイントの URL か issuer。鍵は `private_key_jwt` の用途の鍵か `jwks_uri` の鍵で、`jti` の再送は期限まで拒否する（`stores.ts` の `clientAssertionJtiStore`。`--db sql` は新しいテーブル `client_assertion_jtis`、`--db kv` は `client_assertion_jti:<hash>` のキー、`--db` 無しはメモリ）。`registerClient()` に `tokenEndpointAuthMethods: ['private_key_jwt']` と `tokenEndpointAuthSigningAlg` を登録でき、`--db sql` は `client_auths` の `private_key_jwt` の行と `clients.token_endpoint_auth_signing_alg`、`--db kv` はクライアントのレコードの `client_auths` の `private_key_jwt` の要素と `token_endpoint_auth_signing_alg` に保存する。discovery は `token_endpoint_auth_methods_supported` に `private_key_jwt` を、`token_endpoint_auth_signing_alg_values_supported` に `ProviderConfig.tokenEndpointAuthSigningAlgValuesSupported`（既定は RS256、RS384、RS512、ES256、ES384、ES512。private_key_jwt を広告するので空にはできず、空なら discovery が例外になる。RFC 8414 §2）を広告し、イントロスペクションとリボケーションの `*_endpoint_auth_methods_supported` と `*_endpoint_auth_signing_alg_values_supported` も同じにする
  - `request_uri`（OIDC Core 1.0 §6.2）: request-object 機能の新しいステップ `fetch-request-uri` が、認可エンドポイントの `[resolve-client]` の後、`[resolve-request-object]` の前に、URL の `request_uri` から Request Object を取得し、`request` と同じく検証する。設定は `requestUriParameterSupported`（既定 `true`）、`requireRequestUriRegistration`（既定 `false`）、`allowInsecureRequestUri`、`requestUriTimeoutMs`、`requestUriMaxBytes`、`requestUriMaxLength`（既定 512）。discovery は `request_uri_parameter_supported: true` と `require_request_uri_registration` を広告する（機能を外した OP は `false` を広告し、`request_uri_not_supported` で拒否する）。取得には `outboundFetch`（Hono / Express / Fastify は `createApp` / `applyOidc` のオプション、Next.js は `_oidc-provider/provider.ts`）を使い、`jwks_uri` の取得と共有する。取得の失敗はリダイレクトせずに固定文言の `invalid_request_uri` で拒否し、理由は `console.warn` に出す。`registerClient()` に `requestUris` を登録でき、`--db sql` は新しいテーブル `client_request_uris`、`--db kv` はクライアントのレコードの `request_uris` に保存する
  - クライアントの表示（OIDC Dynamic Client Registration 1.0 §2）: ログイン画面と同意画面が、クライアントの `clientName`（無ければ client_id）、`logoUri` の画像、`policyUri`、`tosUri`、`clientUri` のリンクを表示する（Hono / Express / Fastify は `views.tsx` の `ClientSummary`、Next.js は `_oidc-provider/client-summary.tsx`）。URL は https のものだけを画面に入れ、`ProviderConfig.allowInsecureClientDisplayUris`（開発用）で http も入れる。`requireClientDisplayUriHostMatch` では、`logoUri` と `policyUri` のホストが `redirectUris` のホストと同じときだけ入れる（同 §9.1）。`registerClient()` に登録でき、`--db sql` は `clients` の `name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` 列、`--db kv` はクライアントのレコードの同名の項目に保存する
  - **破壊的変更**: Hono / Express / Fastify の `views` の `loginPage` と `consentPage` は `client`（`ClientDisplay`。`clientId` を含む）を必ず受け取り、`ConsentPageParams` の `clientId` は消した。同意画面のビューは client_id を `params.client.clientId` で読む
  - `--enable dynamic-client-registration`: `tokenEndpointAuthMethods` の既定に `private_key_jwt` を足す。private_key_jwt の登録は `jwks` か `jwks_uri` を要し、`token_endpoint_auth_signing_alg` と、request-object 機能のある OP では `request_uris` を登録できる。登録した `client_name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` は、ログイン画面と同意画面に表示する
  - **破壊的変更**: `--db sql` のクライアントのテーブルを変えた（`client_auths.client_auth_type` に `private_key_jwt` を足し、`jwks_uri`、`request_object_signing_alg`、`token_endpoint_auth_signing_alg`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` を `clients` の列にした）。`--db kv` のクライアントのレコードは、どの項目も必ず持つ（`client_auths` に `private_key_jwt` の要素を置き、値の無い項目は `null` か空の配列）。前の CLI で作ったデータベースとクライアントのレコードは作り直す（`schema.sql` を実行し直しても、既存の `clients` と `client_auths` は変わらない）
  - **破壊的変更**: `registerClient()` は `ClientRegistration` だけを受け取り（`name` は受け取らない）、`clientName` を `clients.name`（`--db kv` はレコードの `name`）に書く
- b53ab97: `maronn-oidc explain` を足し、生成される OP を CLI のコマンドから core の関数までたどれるようにする
  
  - `explain` は、エンドポイントの一覧、1 つのエンドポイントのステップ、ステップの関数が呼ぶ関数（`--depth` 段、core まで）とそれぞれの役割・仕様の節・投げるエラー、関数 1 つの呼び先と `--callers` で呼び元（それを使うステップ、エンドポイント、`--enable` の機能）を表示する。`--format json` は UI 向けの地図を書く。Next.js は `route.ts` のブロックが呼ぶ関数を表示する
  - 関数カタログ: CLI のビルドが core / experimental / google-login と apps の関数宣言を読み、JSDoc の 1 行目、`@spec`、`@throws`、本体が呼ぶ関数、呼び元を `templates/functions.catalog.json` に焼く
  - フロー文書は version 2 になる。ステップの `calls` は関数カタログの id（手書きの名前ではなく、ステップの関数のソースから読む）、`functionId` はステップの関数、`dynamicCalls` はソースに現れない呼び出し（resolver のメソッドなど）。version 1 の文書も `--flow` に渡せる
  - 生成コードのステップの `meta` から手書きの `calls` を外す。残るのは `'consentResolver.recordConsent'` のような、ソースに呼び出しとして現れないものだけ
  - 生成コードの関数の JSDoc から「ステップ N:」の番号を外し、仕様だけの行を `@spec` タグに移す。JSDoc の無かった補助関数（`createStoreResolvers`、`applyOidc`、db の `createProviderStores` など）に 1 行目を書く
  - `explain --format json` は、リポジトリの地図ページ（`apps/map`。Cloudflare Workers に置く）の入力になる
- d58838a: 生成コードの説明と、`graph` と `explain` が表示する名前を日本語にする
  
  - 生成コードの関数の JSDoc と関数の中のコメント、resolver と store のインターフェースのメンバーの JSDoc、各 `endpoint.ts` の説明を、振る舞いから書く日本語に書き直す。元の説明がコードと食い違っていた箇所はコードに合わせた。生成コードの挙動は変わらない
  - ステップ、エンドポイント、エンドポイントのグループ、矢印の名前（`meta` と `defineEndpoint()` の `label`）と、パイプラインとルートハンドラのブロックの目印（`// [step-id] 名前 — 仕様`）の名前を日本語にする。`graph` の図、`explain` の一覧、`--format json` の `label` がこの名前になる。ステップ ID と矢印の値（`authorization_code`、`GET` など）は変わらない
  - 機能の一覧の説明（`explain` と地図に出る `summary`）を日本語にする
  - 関数カタログは、JSDoc とコメントの行を、日本語どうしのあいだでは空白を入れずにつなぐ。これまでは一文を折り返すと、`explain` と地図の説明文の文中に空白が入っていた。説明文の箇条書きの行は改行を保つ
- b1a675c: 関数カタログが関数の本体から処理の流れを読み、生成コードのすべての関数とエンドポイントに振る舞いの説明を付ける
  
  - 関数カタログは、関数の本体から呼ぶ関数を実行順に並べた処理の流れ（分岐の条件、`return` と `throw`）を読む。resolver や store のメソッドの呼び出し（`consentResolver.recordConsent()` など）は、そのインターフェースのメンバーの JSDoc で説明する。リポジトリの地図（`apps/map`）の関数のページが、これをエンドポイントのステップと同じ形の図にする
  - カタログが関数の範囲と呼び出しを読むときに、正規表現リテラルとテンプレートリテラルを文字列やコメントと同じく見分ける。これまで `/"/g` のような正規表現の後ろを読み違え、`htmlResponse` などの関数と 28 の呼び出しを `explain` に出していなかった
  - JSDoc と関数宣言のあいだに `// eslint-disable-next-line` の行があっても、その JSDoc を関数の説明として読む（`applyOidc`）
  - `graph --format json` のエンドポイントに、そのエンドポイントの振る舞いを書いた `summary` を足す。生成コードの各 `endpoint.ts` の JSDoc の 1 段落目から読む
  - 生成コードの関数で JSDoc の無かったもの（export しない関数、Next.js の Route Handler、React コンポーネント）と、resolver や store のインターフェースのメンバーに、振る舞いを書いた JSDoc を足す。各 `endpoint.ts` の JSDoc はエンドポイントの振る舞いを書いた文にする。生成コードの挙動は変わらない
- 4aa963a: クライアントシークレットをハッシュで登録できるようにし、クライアントごとに要求できる scope を制限できるようにする
  
  クライアントの登録内容に、任意の項目を 2 つ追加する。
  どちらも登録しなければ、これまでと同じ挙動になる。
  
  - **core: `TokenClientInfo.clientSecretHash` を追加した**。`hashClientSecret(clientSecret)` の戻り値（`sha256:` に続けて、SHA-256 ダイジェストを base64url で表したもの）を登録すると、`verifyClientSecret()` は提示された client_secret のハッシュを登録値と定数時間で比較する（RFC 6819 §5.1.4.1.3）。`clientSecret` と両方を登録した場合は `clientSecretHash` だけを照合に使う。部品関数として `hashClientSecret()` と `verifyClientSecretHash()` を公開した
  - **core: `ClientInfo.allowedScopes` と `validateClientScope()` を追加した**。`validateClientScope(scope, allowedScopes, redirectUri, state)` は、登録された一覧に無い scope を `invalid_scope` で拒否する（RFC 7591 §2 のクライアントメタデータ `scope`）。`allowedScopes` が `undefined` のクライアントは制限しない
  - **cli: 生成される認可エンドポイントが `validateClientScope()` を呼ぶ**。`applyOfflineAccessPolicy()` の後に置いているため、許可条件を満たさず無視された `offline_access` は `invalid_scope` にならない。`config.ts` の `RegisteredClient` の説明に 2 つの項目を追記し、契約テストに `clientSecretHash` と `allowedScopes` のケースを追加した
  
  クライアント認証を行う生成コードと experimental のエンドポイントはすべて `verifyClientSecret()` を呼んでいるため、`clientSecretHash` で登録したクライアントはどのエンドポイントでも認証できる。
  `allowedScopes` を検査するのは認可エンドポイントだけで、device authorization grant と CIBA のリクエストエンドポイントは検査しない。
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

### Patch Changes

- edc541a: Require the random authorization transaction ID to match in the browser cookie,
  screen and submission URLs, and the hidden `transaction_id` field before checking
  the stored CSRF token or advancing login and consent. Reject missing, mismatched
  or repeated URL references. Preserve the ID through retries, SSO and the consent
  redirect after Google login.
  
  Generated Next.js password forms now submit to `POST /login/submit` so the handler
  can verify the actual request URL. Custom login and consent forms must retain the
  transaction query, hidden `transaction_id`, and hidden `csrf_token`.
  
  When regenerating an existing Next.js output directory, remove the obsolete
  `login/actions.ts` Server Action file.
- 0c66c52: 関数フローで if の条件と成立・不成立を明示し、早期 return 後の到達不能な処理を省く。
  短絡評価と三項演算子の呼び出しを分岐させ、catch への矢印を例外が発生する呼び出し・throw から出す。
  条件に添えられたコメントを条件ノードに保持し、地図で具体的な判定内容を表示できるようにする。
- e3d0267: 生成される UserInfo エンドポイントが、`Authorization: Bearer` の後ろに空白が 2 つ以上あってもアクセストークンを読む（RFC 6750 §2.1 の `"Bearer" 1*SP b64token`）。これまでは最初の空白より後ろをそのままトークンとしていたため、先頭に空白の残った値で照合し、invalid_token で拒否していた。
- 71627ac: Give the Request Object and client jwks_uri callback options named public contracts, and generate providers whose endpoints explicitly select registered-client keys. Default user authentication and ID Token verification-key loading now run beneath their endpoint handlers, so the provider map can follow them to core. These changes retain the core API's existing runtime behavior.

## 0.15.1

### Patch Changes

- 39ebc59: 生成 OP の画面を既定で `Cache-Control: no-store` で返し、ブラウザや中間キャッシュに保存させないようにする（RFC 9111 §5.2.2.5）
  
  ログイン画面と同意画面の URL は、どの認可リクエストでも同じ `/login`、`/consent` であり、トランザクションは Cookie だけで識別する。保存された画面が再利用されると、別のトランザクションや別のブラウザの `csrf_token`、`login_hint`、クライアントが表示される。
  
  - Hono / Express / Fastify：`views.tsx` の `renderView()` が、すべての画面（ログイン、同意、エラー、デバイス認可、CIBA、ログアウト）に `Cache-Control: no-store` を付ける。`RenderViewInit` に `headers` を加え、`renderView(view, { headers: { 'Cache-Control': '...' } })` で既定のヘッダーを上書きできる。`form_post` の応答は、この `headers` で従来どおり `Cache-Control: no-cache, no-store` と `Pragma: no-cache` を返す
  - Next.js：Route Handler が返す画面（デバイス認可、CIBA、ログアウト、エラー）を組み立てる `_oidc-provider/html.ts` の `htmlResponse()` が `Cache-Control: no-store` を付ける。`headers` を渡せば上書きできる
  - Next.js のログイン、同意、`oidc-error` の各ページは、ページからレスポンスヘッダーを設定できない。生成物のままでも、動的レンダリングのページには Next.js が `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` を付ける。ほかの画面と同じ `no-store` を明示するには、プロジェクトの `next.config.mjs` の `headers()` で指定する（設定例は README の Next.js の節を参照）
  
  `renderLoginPage()` や `renderConsentPage()` を差し替えて独自の Response を返す場合も、`Cache-Control: no-store` を付ける。

## 0.15.0

### Minor Changes

- 9b8d022: Hybrid Flow（OIDC Core 1.0 §3.3）の `response_type=code id_token`、`code token`、`code id_token token` に答える安定機能 `hybrid-flow` を追加する
  
  既定で生成され、`--disable hybrid-flow` で外せる。`implicit-flow` のフラグメント応答とトークン発行を使うので、`implicit-flow` を必要とする。
  
  - 使えるのは、登録の `responseTypes` にこれらの値を持つクライアントだけである。ほかのクライアントには `unauthorized_client` を返す
  - 認可エンドポイントは、認可コードと一緒に ID Token（`code id_token`）、Access Token（`code token`）、または両方（`code id_token token`）を、リダイレクト URI のフラグメントで返す（OAuth 2.0 Multiple Response Type Encoding Practices §5）。`prompt=none` と同意済みの SSO の要求には認可エンドポイントが、同意画面を経た要求には同意の判断が返す。`response_mode=form_post` を指定した要求には、フォームの POST で返す
  - 認可コードは Authorization Code Flow と同じくトークンエンドポイントで交換する。PKCE は検証し、`offline_access` の扱いも Authorization Code Flow と同じである。認可コードと認可エンドポイントが返した Access Token は一つの grant に属するので、認可コードの再利用や同意の取り消しは両方を失効させる
  - 認可エンドポイントが返す ID Token は `nonce`、`auth_time`、認可コードのハッシュ `c_hash` を含み、Access Token も返すときは `at_hash` も含む（OIDC Core 1.0 §3.3.2.11）。`nonce` は `code id_token` と `code id_token token` で必須で、`code token` では任意である。scope の標準クレームは UserInfo エンドポイントが返し（§5.4）、`claims` パラメータの `id_token` で要求されたクレームは認可エンドポイントの ID Token にも入る（§5.5）
  - `response_mode=query` と JARM の `.jwt` 系は `invalid_request` になる。エラーもフラグメントで返す
  - discovery の `response_types_supported` に `code id_token`、`code token`、`code id_token token` が、`claims_supported` に `c_hash` が加わる
  
  E2E テスト（`tests/e2e/specs/hybrid-flow.spec.ts`）と、OpenID Foundation Conformance Suite の Hybrid OP プラン（`pnpm run conformance:hybrid-op`）の実行環境を追加する。
  
  ## 破壊的変更
  
  - **既定の挙動と discovery**：`hybrid-flow` は既定で生成されるので、discovery の `response_types_supported` と `claims_supported` が変わる。これまでどおり `code` と Implicit Flow だけに答える OP にするには、`--disable hybrid-flow` で生成する
  - **`--disable implicit-flow`**：`hybrid-flow` は `implicit-flow` を必要とするので、`--disable implicit-flow` だけを指定するとエラーになる。`--disable implicit-flow,hybrid-flow` のように両方を外す

### Patch Changes

- 83da456: `--enable dynamic-client-registration` が生成する登録エンドポイントを堅牢化する
  
  - 発行した `client_secret` をストアにはハッシュ（core の `hashClientSecret`）で保存する。201 応答は従来どおり平文を一度だけ返し、トークンエンドポイントの認証は静的クライアントと同じハッシュ照合（timing-safe）になる
  - 総数上限（`maxRegisteredClients`）を保存後に再検査し、並行リクエストが同時に検査を通過しても上限を超えない。ストア契約に `delete(clientId)` が加わるため、永続実装へ差し替えている場合は実装を足す
  - 上限超過を宣言する `Content-Length` はボディを読む前に 400 で拒否する（本検査は従来どおりボディの UTF-8 バイト数）
  - Next.js の生成ルートで、転送中断時にも固定の `server_error` JSON と `Cache-Control: no-store` が返るよう、ボディ読み取りを try の中へ移す
  - `redirect_uris` の固定エラー文言を実際の検査規則（カスタムスキームは通る）に合わせ、`client_name` では C1 制御文字、bidi 制御文字、ゼロ幅文字も拒否する

## 0.14.0

### Minor Changes

- da0de14: 生成する OP で、クライアントの公開鍵を用途ごとに置き、1 つのクライアントに複数のクライアント認証方式を登録できるようにする
  
  - クライアントの公開鍵は、鍵を使う処理が用途ごとに `ClientKeyResolver`（core）から引く。生成 OP は、署名付き Request Object の検証に `request_object` の用途の鍵を読む。用途は文字列なので、private_key_jwt（`private_key_jwt`）や DPoP（`dpop`）などの用途の鍵も、スキーマを変えずに登録できる。生成 OP は private_key_jwt によるクライアント認証も DPoP も実装しておらず、`request_object` 以外の用途の鍵を読む処理を持たない
  - `--db sql` に、クライアントの公開鍵を 1 行に用途（`purpose`）1 つと JWK 1 つで持つ `client_jwks` を加えた。`purpose` には CHECK を付けていない。`--db kv` には、用途ごとの鍵を JWK Set で持つ `client_jwks:<client_id>:<purpose>` のキーを加えた
  - `config.ts` に、`RegisteredClient` と用途ごとの公開鍵（`keys`）を持つ `ClientRegistration` を加えた。`db/` の `registerClient()` は `ClientRegistration` を受け取る。クライアントの resolver は鍵を含まないクライアントを返し、鍵は `ClientKeyResolver` だけが返す
  - `createApp` / `applyOidc` に `clientKeyResolver` オプションを加えた。既定は、`--db` の有無にかかわらず `db/index.ts` の `createClientKeyResolver()` である。Next.js は `_oidc-provider/provider.ts` の `clientKeyResolver` を書き換える
  - 鍵はリクエストのたびに DB から読むので、DB に足した公開鍵も消した公開鍵も、OP を再起動せずに次のリクエストから効く。OP は鍵を発行せず、公開鍵を登録するエンドポイントも持たないので、運用者が `registerClient()` か DB への書き込みで登録する
  - `--db sql` と `--db kv` の `registerClient()` は、渡したクライアントの `keys` の鍵をそれぞれの用途で DB に足すが、DB にある鍵を消さない。起動のたびに登録し直しても、運用中に DB へ足した鍵は残る。`--db` 無しの `registerClient()` は、同じ `client_id` の登録を鍵ごと置き換える
  - 1 つのクライアントに、client_secret_basic と client_secret_post の両方を登録できる（core の `tokenEndpointAuthMethods`）。`--db sql` は `client_auths` に方式ごとの行を、`--db kv` はクライアントのレコードの `client_auths` に方式ごとの要素を持ち、どれも同じシークレットのハッシュを持つ。シークレットの異なる行（要素）を持つクライアントは、設定の誤りとして例外にする
  - これまで `--db` 付きの生成物は署名付き Request Object を検証できずに拒否していたが、`request_object` の用途の鍵を登録したクライアントの Request Object は検証して受け付ける
  
  ## 破壊的変更
  
  - **CLI 生成コード: クライアントの `tokenEndpointAuthMethod` を、一覧の `tokenEndpointAuthMethods` に置き換えた**（core の `TokenClientInfo` の変更による）。`registerClient()` に渡すクライアントは、`tokenEndpointAuthMethods: ['client_secret_post']` のように書く
  - **CLI 生成コード: クライアントの `jwks` を、用途ごとの `keys`（`ClientRegistration.keys`）に置き換えた**。署名付き Request Object を検証する鍵は、`registerClient()` に渡すクライアントの `keys.request_object` に書く。`clientResolver` を渡し、鍵をクライアントの `jwks` で返していた場合は、その鍵を返す `clientKeyResolver` も渡す（クライアントの `jwks` は読まれない）
  - **`--db kv`: クライアントのレコードの `client_auth` を、認証方式の一覧 `client_auths` に置き換えた**。以前の CLI で書いたクライアントのレコードは、`registerClient()` で書き直す
- c466e1e: hono、express、fastify の生成コードを、文字列のテンプレートから組み立てるのをやめ、動くアプリ `apps/hono` から抽出するようにする
  
  生成コードのファイル構成と、生成コードが export する名前が変わるので、0.x の semver に従って minor で上げる。CLI のコマンドとオプション（`generate`、`setup`、`graph`、`--enable`、`--disable`、`--scope`、`--db`、`--flow`、`--output`、`--force`、`--dry-run`）の名前と意味は変えていない。
  
  - 生成コードは `apps/hono/src/oidc-provider`（express と fastify は `apps/hono/src/web` の `apply.ts`、`web-router.ts`、`node-adapter.ts` も）を `packages/cli/extract.json` に従って抽出したもので、npm のパッケージは build 時に集めた写し（`templates/`）を同梱する。生成コードを直すときは `apps/hono` の実コードと隣のテストを直す
  - エンドポイントは `endpoints/<endpoint>/pipeline.ts`（機能のエンドポイントは `features/<feature-id>/endpoints/<endpoint>/pipeline.ts`）がステップを `// [step-id] ラベル — 仕様` の印付きで呼ぶ構成になり、ステップはエンドポイントの `steps/<step>.ts` に 1 つずつ置かれる（機能が base のエンドポイントに足すステップは `features/<feature-id>/steps/`）。device、ciba、logout の画面は `pipeline.ts` を持たず、`page.tsx` が `steps/` のステップを呼ぶ。`routes/*.ts` は無くなり、`pages/` に残るのは `pages/errors.tsx` と `pages/respond.ts` だけになった
  - 機能は `features/<feature-id>/` のディレクトリになり、`features/enabled.ts` が有効な機能を並べる。機能は `features/feature.ts` のフック（routes、discovery、context、config、token の grants、authorize の responseModes、loginMethods）か、パイプラインの `(feature: <feature-id>)` のブロックで base に入る。無効にした機能はディレクトリごと出力されず、そのブロックと import も消える
  - DB は `--db` の有無にかかわらず `db/` に置かれ、`db/index.ts` がどの種類でも `createDatabase`、`createProviderStores`、`createClientResolver`、`createClientKeyResolver`、`registerClient`、`registerUser` を export する。`--db` 無しはプロセスのメモリ（`db/database.ts` の Map）に置く。`db/instance.ts` は今まで通り利用者のファイルで上書きされず、`createDatabase()` はリクエストの文脈を受け取っても受け取らなくてもよい
  - `maronn-oidc graph` と `--flow` は、アプリのステップとエンドポイントが自分を記述する `meta`（build 時に `catalog.json` へ焼く）から図と検証を作る。箱と矢印は前と同じで、token の図は refresh_token の検証を authorization_code の検証より前に描く。`--flow` の並べ替えはパイプラインのブロックの並べ替えになる
  - express と fastify の画面も hono/jsx で描くので、`hono` のインストールと `tsconfig.json` の JSX 設定（`"jsx": "react-jsx"`, `"jsxImportSource": "hono/jsx"`）が要る。インストールの案内にも `hono` が加わった
  - `config.ts` の `RegisteredClient` は、機能が自分のディレクトリから項目を足す interface になった（`ProviderConfig` と同じ）。ciba は `features/ciba/config.ts` で `backchannelTokenDeliveryMode` を足す
  - `--enable id-jag` を付け、token-exchange を有効にしていない出力は、以前の生成コードと同じく、ID-JAG 以外の `requested_token_type` の Token Exchange に、ID-JAG だけを受け付けると述べる `invalid_request` を返す
  
  ## 破壊的変更
  
  - **生成コードのファイル構成**：`routes/` と、`pages/` の `errors` と `respond` 以外のファイル（hono の `pages/authorize.ts`、`pages/login.tsx`、`pages/consent.tsx` など）は無くなった。express と fastify の `views.ts` と `pages/errors.ts` は、hono/jsx の `views.tsx` と `pages/errors.tsx` になった。機能の設定は `features/<feature-id>/config.ts`（例：`idJagConfig` は `features/id-jag/config.ts`、`rpInitiatedLogoutConfig` は `features/rp-initiated-logout/config.ts`）に移った
  - **無くなった export**：`store.ts` のインメモリストアと機能のストア、自前の保存先から `ProviderStores` を作る `JsonStoreBackend` と `createJsonProviderStores()`、`resolvers.ts` の既定の resolver（`clientResolver`、`accessTokenResolver` など）と `revokeConsentAndTokens()`、`config.ts` の `defaultProviderConfig` とクライアント一覧（`defaultRegisteredClients`、`createInMemoryClientResolver()`）は無くなった。`resolvers.ts` には `createStoreResolvers()` が残る。`store.ts` にあった Cookie の関数（`buildSessionCookie()`、`isSameOriginFormPost()` など）は `cookies.ts` に移った
  - **hono の export 名**：`app.ts` の `CreateAppOptions` は、express と fastify と同じ `OidcProviderOptions` に改名された。`apply.ts` は `CorsOrigins` と `validateSigningKeySet()` を export しなくなったので、`app.ts` から import する
  - **`storage` に渡す `ProviderStores`**：`store.ts` の `ProviderStores` に `upstreamLoginStore`（`UpstreamLoginStorage`）が、`UserStorage` に `linkFederatedIdentity()` が加わり、google-login を有効にしなくても必須になった。google-login のときに要った `googleLoginNonceStore` と `linkGoogleAccount()` は、この 2 つに置き換わった。`createApp()` / `applyOidc()` の `storage` に自前のストアを渡している場合（Next.js では `_oidc-provider/provider.ts` の `stores` を書き換えている場合）は、この 2 つを実装する
  - **db の名前**：`createSqlProviderStores()` / `createKvProviderStores()` などの種類ごとの名前は、`db/index.ts` の共通の名前に置き換わった
  - **開発用ユーザー**：`UserStore` が持っていた開発用ユーザー（testuser / otheruser）は `development.ts` の `developmentUsers` と `registerDevelopmentUsers()` に移り、メモリの DB にも自動では入らない
  - **既定のクライアント**：`--db` 無しの生成コードが最初から受け付けていたクライアント `example-client`（`config.ts` の `defaultRegisteredClients`）は無くなり、生成した直後の OP にはクライアントが 1 つも登録されていない。OP がリクエストを受ける前に、`db/index.ts` の `registerClient()` でクライアントを登録する（`clientResolver` を渡す場合は要らない）
  - **Google でログインしたユーザーの subject**：`--db` 無しの生成コードが JIT 登録するユーザーの subject は、`google:<Google の sub>` から、初めてのログインで作るランダムな ID に変わった（`--db sql` / `--db kv` と同じ）。Google の sub はメモリの DB に Federated_identity として記録し、同じ人かの判断に使う。メモリの DB はプロセスの再起動で消えるので、再起動の後は同じ Google アカウントにも新しい subject が付く
  - **`--db sql` のテーブル**：`schema.sql` は、`--enable google-login` を付けなくても Sign in with Google のテーブル（`federated_identities`、`upstream_auth_requests`）を作り、クライアントの公開鍵の `client_jwks` も作る。パスワードでのログインも `auth_users.auth_type` を決めるために `federated_identities` を読み、Request Object を含む認可リクエストは `client_jwks` を読むので、以前の CLI で作った DB には、google-login の有無にかかわらず、再生成した `schema.sql` を適用してから新しい生成コードを動かす（`CREATE TABLE IF NOT EXISTS` なので、既存のテーブルとデータはそのまま残る）。`--db kv` の `keys.ts` にも Sign in with Google の記録のキーが載るが、OP がそれを書くのは google-login を有効にしたときだけである
  - **express / fastify**：`hono` が必要になった。fastify の `applyOidc()` は、OP のルートを専用のプラグインに登録して生のボディを OP へ渡すようになり、インスタンスへ form のパーサーを足さなくなった
  - **express / fastify の `createDatabase()`**：`--db` 付きの生成コードは、`db/instance.ts` の `createDatabase()` を `applyOidc()` で 1 回だけ呼ぶのをやめ、Hono と同じく OP のパスへのリクエストごとに呼ぶ（`storage`、`clientResolver`、`clientKeyResolver` を渡さなければ 1 リクエストで 3 回）。未実装の `createDatabase()` は起動を止めず、OP のパスへのリクエストがすべて 500 になる。`instance.ts` は再生成しても上書きされないので、`createDatabase()` の中で接続を開いている実装（以前の `instance.ts` にあった node:sqlite の例もそう書いていた）は、接続をモジュールの変数に移してから再生成する
  - **以前の CLI のフロー文書**：token のステップの順番が変わったので、以前の CLI の `graph --format json` が書いたフロー文書は、refresh-token を有効にしたままだと、`--flow` で `step "validate-authorization-code-grant" reads "refreshTokenRequest", which no earlier step produces` のエラーになる。新しい CLI の `graph --format json` で書き出し直すか、token の `validate-refresh-token-grant` を `validate-authorization-code-grant` の前に移す
  - **以前の出力への上書き**：以前の CLI の出力先に `--force` で生成し直しても、無くなったファイル（`routes/`、`pages/` の `errors` と `respond` 以外のファイル、express と fastify の `views.ts` と `pages/errors.ts`）は消えずに残る。残ったファイルは無くなった名前（`resolvers.ts` の `tokenClientResolver` など）を import するので、型検査が通らない。express と fastify では、新しいコードの `views.js` と `pages/errors.js` の import も、新しい `.tsx` ではなく残った `.ts` に解決される。以前の CLI が書いたファイルを、`db/instance.ts` を残して消してから生成し直す
- c466e1e: Next.js の生成コードを、文字列のテンプレートから組み立てるのをやめ、動くアプリ `apps/nextjs` から抽出するようにする
  
  Next.js の生成コードのファイル構成と、`--db` 無しのときのデータの置き場所が変わるので、0.x の semver に従って minor で上げる。CLI のコマンドとオプションの名前と意味は変えていない。テンプレートの生成器（`src/frameworks/`）と旧来の図の定義（`src/flow/catalog.ts`）はこれで無くなり、すべてのフレームワークが `apps/` から抽出される。
  
  - 生成コードは `apps/nextjs/src/app` を抽出したもので、App Router の作法のまま書いてある。機能のルートはその機能の route group `(<feature-id>)/` の下に、ルート以外の機能のコード（設定、ストア、base のルートから呼ぶ処理）は `_oidc-provider/features/<feature-id>/` に置かれ、`_oidc-provider/features.ts` が有効な機能を並べる
  - `authorize`、`token`、`introspect`、`.well-known/openid-configuration` の `route.ts` はステップに `// [step-id] ラベル — 仕様` の印を持ち、機能は `(feature: <feature-id>)` のブロックで入る。隣の `endpoint.ts` はステップと各ステップの読み書きする値の一覧で、CLI は無効にした機能のブロックを消すとき、残ったコードが読む値をこの一覧に従って `const <name> = undefined;` で残す。`--flow` でステップを消したり並べ替えたりした文書は、今まで通り Next.js では受け付けない
  - DB は hono と同じ `_oidc-provider/db/` の構成になり、`db/index.ts` がどの種類でも同じ名前を export する。`--db kv` の `instance.ts` は、`UPSTASH_REDIS_REST_URL` と `UPSTASH_REDIS_REST_TOKEN` があれば Upstash Redis に、無ければ node:sqlite（`OIDC_SQLITE_PATH`、既定は `.data/oidc.sqlite`）に置く実装として生成され、そのまま動く
  - 機能の設定は `shared()` で Next.js のモジュールの層（Route Handler、Server Action、instrumentation.ts）をまたいで 1 つになり、`instrumentation.ts` で設定した値がリクエストに届く
  
  ## 破壊的変更
  
  - **Next.js の生成コードのファイル構成**：機能のルートが route group の下に移った（例：`login/google/route.ts` は `(google-login)/login/google/route.ts`）。`token/` の横にあった機能のモジュール（`token-exchange.ts`、`id-jag.ts`、`device-code.ts`、`ciba.ts`）、`_oidc-provider/jarm.ts`、ルートの横にあった機能の設定（`par/config.ts`、`register/config.ts`、`device_authorization/config.ts`、`backchannel_authentication/config.ts`、`logout/config.ts`）は `_oidc-provider/features/<feature-id>/` に移り、設定は `shared()` の値になった。`_oidc-provider/store.ts` のストアの実装は `_oidc-provider/db/` と各機能のディレクトリに移った
  - **`--db` 無しの Next.js**：データの置き場所が、node:sqlite か Upstash Redis の JSON ストア（`_oidc-provider/storage-backend.ts`）から、プロセスのメモリ（`_oidc-provider/db/database.ts` が globalThis に置く Map）に変わった。Vercel では `--db kv` で生成する。Google でログインしたユーザーの subject も、`google:<Google の sub>` から、初めてのログインで作るランダムな ID に変わった
  - **`--db sql` のテーブル**：`_oidc-provider/db/schema.sql` は、hono と同じく `--enable google-login` を付けなくても Sign in with Google のテーブル（`federated_identities`、`upstream_auth_requests`）を作り、`client_jwks` も作る。パスワードでのログインも `federated_identities` を、Request Object を含む認可リクエストは `client_jwks` を読むので、以前の CLI で作った DB には、google-login の有無にかかわらず、再生成した `schema.sql` を適用してから新しい生成コードを動かす
  - **クライアントの登録**：`--db` 無しの Next.js の生成コードは、`OIDC_CLIENTS_JSON`、`OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` / `OIDC_CLIENT_REDIRECT_URI`（別名の `CLIENT_ID` / `CLIENT_SECRET` / `CLIENT_REDIRECT_URI`）、`OIDC_RESOURCE_SERVER_CLIENT_ID` / `OIDC_RESOURCE_SERVER_CLIENT_SECRET` / `OIDC_RESOURCE_SERVER_REDIRECT_URI`（別名の `RESOURCE_SERVER_*`）を読まなくなった。環境変数が無いときに登録していた `example-client` は無くなり、ログインで受け付けていた testuser / otheruser も自動では登録されなくなった（`development.ts` の `registerDevelopmentUsers()` で登録できる）。クライアントとユーザーは `_oidc-provider/db` の `registerClient()` と `registerUser()` で登録する。起動時に 1 回だけ動く `instrumentation.ts` の `register()` から呼ぶとよい
  - **以前の出力への上書き**：以前の CLI の出力先に `--force` で生成し直しても、route group の外にあった機能のルートとその横のファイル（`introspect/route.ts`、`revoke/route.ts`、`login/google/route.ts`、`par/route.ts`、`par/config.ts` など）、`token/` の横の機能のモジュール（`token/token-exchange.ts` など）、`_oidc-provider/jarm.ts`、`_oidc-provider/storage-backend.ts` は消えずに残る。既定の機能だけの出力でも `introspect/route.ts` と `revoke/route.ts` が残る。残った `route.ts` は route group の下の新しい `route.ts` と同じパスになり、Turbopack の `next build` は `Conflicting routes` のエラーで止まる（`--webpack` ではエラーにならず、残った古い `route.ts` が応答する）。以前の CLI が書いたファイルを、`_oidc-provider/db/instance.ts` を残して消してから生成し直す
- f078f6c: `response_mode=form_post`（OAuth 2.0 Form Post Response Mode）に対応する安定機能 `form-post-response-mode` を追加する
  
  既定で生成され、`--disable form-post-response-mode` で外せる。
  
  - `response_mode=form_post` の認可リクエストには、認可エンドポイントと同意画面が、リダイレクト URI を `action` とする HTML フォームで認可レスポンスを返し、ブラウザがそれを POST する（Form Post Response Mode §2）。認可コードの応答も、リダイレクト可能なエラー（`access_denied`、`login_required` など）も同じ形で返し、`iss`（RFC 9207 §2）もフィールドに含める。応答には `Cache-Control: no-cache, no-store` と `Pragma: no-cache` を付ける
  - `response_mode` は Request Object の中にあっても読む。`form_post` 以外の値は今まで通り無視し、クエリで返す（JARM の `query.jwt` / `jwt` は JARM が受け持つ）
  - discovery の `response_modes_supported` は `["query", "form_post"]` になる（JARM を有効にすると `["query", "form_post", "query.jwt", "jwt"]`）
  - フォームの画面は hono / express / fastify では `views.tsx` の `formPostPage`（`views` オプションで差し替えられる）、Next.js では `_oidc-provider/html.ts` の `formPostPage()` が描く
  
  ## 破壊的変更
  
  - **既定の挙動**：`response_mode=form_post` を送るクライアントへの応答が、クエリ付きのリダイレクトから、フォームの POST に変わる。以前の挙動のままにするには `--disable form-post-response-mode` で生成する
  - **認可レスポンスの型**：`endpoints/authorize/response-mode.ts`（Next.js は `authorize/response-mode.ts`）の `AuthorizationResponseMode` は、リダイレクト URL を返す `redirect()` の代わりに、リダイレクトかフォームの POST かを表す `AuthorizationResponse` を返す `respond()` を持つ。認可エンドポイントの結果（`AuthorizationOutcome`）と同意の結果（`ConsentOutcome`）の `authorization_response` は、`location` の代わりに `response` を持つ。`outcome.ts` の `buildErrorRedirect()` / `buildSuccessRedirect()` は `buildErrorResponse()` / `buildSuccessResponse()` になり、Next.js の `authorizationResponseUrl()` は `authorizationResponseOf()` になった。自前の応答モードを書いている場合は、`respond()` から `{ method: 'redirect', location }` を返すように直す
  - **`Views`**：`views.tsx` の `Views` に `formPostPage` が加わった。`views` オプションは既定の画面と合わせて使うので、渡しているオブジェクトはそのままでよい
  - **Next.js の同意の判断**：`consent/actions.ts`（Server Action）は無くなり、同意画面のフォームは Route Handler の `consent/decision/route.ts`（`POST /consent/decision`）へ送る。`form_post` の認可レスポンスは HTML のページで、Server Action はリダイレクトしか返せないためである。トランザクションが見つからない同意の POST は、`not-found.tsx` の 404 ではなく、`oidc-error` のページへの 303 で終わる。以前の出力に `--force` で生成し直しても `consent/actions.ts` は残るので、消してから生成し直す
  - **`--db sql` の `authentication_requests`**：OpenID Connect Core 1.0 の認可リクエストのパラメータが、それぞれ専用の列になった（`response_mode`、`prompt`、`max_age`、`ui_locales`、`claims_locales`、`id_token_hint`、`login_hint`、`acr_values`、`claims`）。これまでは `payload` 列の JSON に入っていた。`payload` に残るのは、`redirect_uri` を明示したかどうか、`audience`、機能が足す値だけである。`response_mode` 列には OP が答える応答モードの名前（`form_post`、JARM の `query.jwt`）が入り、クエリ応答のときは NULL になる。以前の CLI で作った DB は `CREATE TABLE IF NOT EXISTS` では列が増えないので、テーブルを作り直すか列を足してから新しい生成コードを動かす。`--db kv` のトランザクションの記録も、同じパラメータを `authentication_request` の同名のフィールドに持つ
- eb08dd6: Implicit Flow（OIDC Core 1.0 §3.2）の `response_type=id_token token` と `id_token` に答える安定機能 `implicit-flow` を追加する
  
  既定で生成され、`--disable implicit-flow` で外せる。
  
  - 使えるのは、登録の `responseTypes` に `id_token token` や `id_token` を持つクライアントだけである。登録の無いクライアントはこれまでどおり `code` だけを使え、ほかの値には `unauthorized_client` を返す
  - 認可エンドポイントは、認可コードの代わりに ID Token（`id_token token` では Access Token と `at_hash` も）を、リダイレクト URI のフラグメントで返す（OAuth 2.0 Multiple Response Type Encoding Practices §3 / §5）。`prompt=none` と同意済みの SSO の要求には認可エンドポイントが、同意画面を経た要求には同意の判断が返す。`response_mode=form_post` を指定した要求には、フォームの POST で返す。トークンエンドポイントもリフレッシュトークンも使わない
  - `nonce` は必須で（OIDC Core 1.0 §3.2.2.1）、`response_mode=query` と JARM の `.jwt` 系は `invalid_request` になる。エラーもフラグメントで返す。redirect_uri は https か、public client のループバックの http に限る。PKCE は検証せず、`offline_access` は無視する（OIDC Core 1.0 §11）
  - `response_type=id_token` の ID Token には、許可された scope の標準クレームを入れる（OIDC Core 1.0 §5.4）
  - 発行した Access Token は、認可コードの交換で出たものと同じく保存し、UserInfo、Introspection、Revocation で使える。同意を取り消すと失効する
  - discovery の `response_types_supported` は `["code", "id_token", "id_token token"]` になり、`response_modes_supported` には `fragment` が、`grant_types_supported` には `implicit` が加わる
  
  ## 破壊的変更
  
  - **既定の挙動と discovery**：`implicit-flow` は既定で生成されるので、discovery の `response_types_supported`、`response_modes_supported`、`grant_types_supported` が変わる。`code` だけを広告する OP のままにするには、`--disable implicit-flow` で生成する
  - **`response_mode=fragment`**：`response_type=code` の要求の `response_mode=fragment` は、これまで無視してクエリで返していた。今後は認可コードをフラグメントで返す
  - **JARM**：`--enable jarm` の OP は、トークンを返す response type の要求の `.jwt` 系の `response_mode` を JARM で解釈しない（JARM §2.3.1 / §2.3.4）。Implicit Flow の要求では、フラグメントで `invalid_request` を返す
  - **`--db sql` と `--db kv` のクライアント**：`--db sql` にクライアントの response type を持つ `client_response_types` テーブルが加わり、`--db kv` のクライアントのレコードは `response_types` を持つ。これまで両者は登録の `responseTypes` を保存せず、どのクライアントも `code` だけを使えた。以前の CLI で作った SQL のデータベースには、`schema.sql` を実行し直せばテーブルが作られる
  - **トランザクションの状態**：Implicit Flow でトークンを返したトランザクションは、`authenticated` から `token_issued` に進む。`--db sql` の `access_tokens.transaction_id`（`--db kv` は `access_token:<hash>` の `transaction_id`）には、認可コードを経ずに発行したトークンでもトランザクションの ID が入る
  - **生成コードの構造（hono / express / fastify）**：`features/feature.ts` のフックに `authorize.responseTypes` が加わり、`endpoints/authorize/response-type.ts` が増えた。`issue-authorization-code` のステップは、機能が答える response type の要求を、認可コードを発行せずに機能へ渡す。`validate-request` は、PKCE を `code` を含む response type の要求だけで検証する。`endpoints/consent/steps/record-consent.ts` の `recordConsentDecision()` は、認可コードの代わりに `grantId` を持つ値を受け取る
  - **生成コードの構造（Next.js）**：`authorize/route.ts` で `prompt=none` と SSO が別々に発行していた認可コードは、`issueAuthorizationResponse()` が発行する。`consent/decision/route.ts` にはステップのマーカーが付き、それを並べる `endpoint.ts` が隣に増えた。`_oidc-provider/feature.ts` のフックに `authorize.responseTypes`（`code` のほかに答える `response_type` の名前）が加わった
  - **`store.ts`**：`ProviderStores.transactionStore` の型は、任意の `recordTokenIssued()` を足した `TransactionStorage` になった。自前のストアは、このメソッドを持たなくてもよい

### Patch Changes

- 61248a4: `implicit-flow` が発行する ID Token に、`claims` パラメータの `id_token` メンバーで個別に要求されたクレームを含める（OIDC Core 1.0 §5.5）
  
  - `response_type=id_token` と `id_token token` のどちらでも、`claims={"id_token":{"name":{"essential":true}}}` のように要求されたクレームを、End-User のクレームから ID Token に加える。`response_type=id_token` では、許可された scope の標準クレーム（§5.4）に加えて含める
  - OpenID Foundation の Implicit OP 認定プラン（`oidcc-implicit-certification-test-plan`）の `oidcc-claims-essential` は、`response_type=id_token` でこの要求を送り、ID Token に `name` が無いと WARNING にする

## 0.13.0

### Minor Changes

- fed3d48: 生成する OP で `acr_values` を検証し、決めた acr を ID Token とアクセストークンに載せて、アクセストークンの保存レコードにも残す
  
  - `/authorize` は core の `validateAcrValuesParameter()` で `acr_values` を検証する。省略してよい。空白区切りの各値に `"`、`\`、制御文字、非 ASCII 文字が含まれると、`invalid_request` をクライアントへ返す
  - `/token` に、トークンの acr / amr を決めるステップ `resolve-acr-amr`（Hono / Express / Fastify では `routes/token.ts` の `resolveTokenAcrAmr()`）を `issue-access-token` の前に加えた。`acrResolver` を渡していればその戻り値を使い、渡していなければ要求された値のうち最も優先する値を acr にする。要求が無ければ acr を載せない。リフレッシュでは最初に決めた acr / amr を引き継ぐ。これまで `issueIdToken()` の中で決めていた acr / amr は、このステップの結果を受け取る形にした
  - 決めた acr は、ID Token の `acr`、JWT アクセストークンの `acr`（RFC 9068 §2.2.1）、アクセストークンの保存レコードに入り、イントロスペクションのレスポンスにも `acr`（RFC 9470 §6.2）として現れる
  - Next.js の生成物は、`_oidc-provider/provider.ts` の `acrResolver` で acr / amr を決め、アクセストークンにも同じ acr を載せる。`acrResolver` は core の `selectPreferredAcr()` を使う形にした
  - `--db sql` の `access_tokens` に `acr` 列（`VARCHAR(5000)`）を、`--db kv` の `AccessTokenRecord` に `acr` を加えた
  - `resolve-acr-amr` は `removable: true` で、`--flow` で外すとトークンに acr を載せない OP になる。`issue-access-token` より後ろには置けない。`resolve-subject` のラベルは、解決する値に合わせて「Resolve the subject, auth_time and nonce」に変えた
  
  `schema.sql` は `CREATE TABLE IF NOT EXISTS` なので、以前の CLI で作った `--db sql` のデータベースに実行し直しても `acr` 列は増えない。新しい生成コードでトークンを発行する前に、次の文で列を足す。
  
  ```sql
  ALTER TABLE access_tokens ADD COLUMN acr VARCHAR(5000);
  ```
  
  `--db kv` は移行が要らない。`acr` の無い既存のレコードは acr の無いトークンとして読まれ、アクセストークンの期限が来ると消える。
  
  `acrResolver` を渡していない Hono / Express / Fastify の OP は、これまで `acr_values` を要求されても ID Token に acr を載せなかったが、今後は最も優先する要求値を載せる。要求された値をそのまま acr にした場合、その acr は OP が実際に行った認証を表すとは限らないので、ログインの方式に合った acr を返すときは `acrResolver` を渡す。
- cfc0a6f: 生成される OP を箱と矢印の図にする `graph` コマンドと、その図の元になるフロー文書から生成する `--flow` を追加し、生成コードの各エンドポイントを図の箱 1 つ = export 関数 1 つの形に分ける
  
  `maronn-oidc graph [framework]` は、`generate` と同じ `--enable` / `--disable` / `--scope` / `--db` から、生成される OP を Mermaid の flowchart（既定）か JSON のフロー文書（`--format json`）として標準出力（`-o` でファイル）に書く。何も生成しない。
  
  - 既定（`--detail endpoints`）は箱がエンドポイント、矢印はエンドポイントの間でコードやトークンが渡る向き。`--detail steps` は各エンドポイントの中を生成コードの export 関数 1 つにつき箱 1 つで描き、箱にはステップの ID、関数名、根拠の仕様節を載せる。`--endpoint <ids>` で描くエンドポイントを絞り、`--no-error-edges` でエラー応答への破線を省く
  - フロー文書には、エンドポイントとステップの一覧、各ステップが読む値と作る値（`consumes` / `produces`）、消せるかどうか（`removable`）、描いたときの `features` / `scopes` / `db` が入る。framework を付けると、各エンドポイントの生成先ファイル（`module`）も入る
  
  `generate` / `setup` / `graph` の `--flow <file>` は、このフロー文書（編集済みでもよい）を機能フラグの代わりに読む。`--enable` / `--disable` / `--scope` / `--db` との併用はエラーになる。
  
  - 文書で変えられるのは、`removable: true` のステップを消す、値のやり取りが無いステップを並べ替える、エンドポイントを並べ替える、`features` / `scopes` / `db` を変える、の 4 つ。消したステップが作っていた値を後のステップが読むときは、生成コードが既定値（ID Token なら `undefined`）で補う
  - `removable: false` のステップや `feature` 付きのステップを消す、値を作るステップより前にそれを読むステップを置く、`after` / `before` の制約に反する、画面のエンドポイント（`login` / `login-google` / `consent` / `device` / `ciba` / `logout`）のステップ列を変える、必須のエンドポイントを外す、といった文書は、何も書き込まずにエラーで止まる
  - 並べ替えたステップは Hono / Express / Fastify の生成コードに反映する。Next.js は Route Handler に処理を直接書く構成のため、`steps` を変えた文書はエラーにし、エンドポイントと機能の変更だけを受け付ける
  - `.maronn-openid-connect.json` に `steps`（並べ替えたエンドポイントごとのステップ ID の列）と `endpointOrder`（エンドポイントの順番）を追加した。並べ替えていなければ `null`。エンドポイントの順番は記録だけで、生成コードのマウント順は変えない
  
  生成コードの `routes/*.ts` は、図の箱と 1 対 1 で対応する export 関数（`routes/token.ts` なら `parseTokenRequest()` → `authenticateTokenClient()` → … → `respondToken()`）に分け、ハンドラーはそれらをステップ ID のコメント（`// [parse-request] …`）を添えて順に呼ぶ形にした。対象は Hono / Express / Fastify の `authorize` / `token` / `userinfo` / `introspection` / `revocation` / `discovery` / `jwks`、experimental の `par` / `register` / `device-authorization` / `backchannel-authentication`、画面の `login` / `consent`（`prepareLogin()` / `submitLogin()` / `completeGoogleLogin()` / `prepareConsent()` / `submitConsent()` が箱ごとの関数を決まった順で呼ぶ）。`pages/` が呼ぶ入口（`tokenApp`、`processAuthorizationRequest()`、`prepareLogin()` など）と outcome の型は変えていないので、画面を差し替えている生成コードはそのまま動く。`device` / `ciba` / `logout` の生成コードと Next.js の生成物は変わらない（Next.js はマニフェストの 2 項目だけが増える）。

## 0.12.0

### Minor Changes

- 7ebde04: `generate` / `setup` に `--db sql` と `--db kv` を追加し、生成 OP のデータを SQL のテーブルかキー・バリューストアに保存できるようにする。あわせて、クライアントに登録した scope の検証を生成コードに加える
  
  `--db sql` か `--db kv` を付けると、出力先に `db/` を生成する（Next.js は `_oidc-provider/db/`）。
  `--db` の後に種類が無いときや、`sql` と `kv` 以外のときは、何も書き込まずにエラーで終わる。
  生成アプリは `storage` と `clientResolver` を渡さなければ、クライアント、ユーザー、認可トランザクション、認可コード、トークン、セッション、同意を `db/` で扱う。
  
  どちらの種類でも、`db/` には次のファイルがある。
  
  - `db/instance.ts`：DB インスタンスを返す `createDatabase()`。利用者が書くファイルなので、CLI は無いときだけ作り、`--force` を付けても上書きしない。末尾に DB ごとの例を載せる
  - `db/database.ts`：`createDatabase()` が返す型
  - `db/stores.ts`：`ProviderStores` の実装。認可コードとリフレッシュトークンの `consume` は、使用済みにする操作を不可分な 1 回の操作で行い、同時に来た 2 つ目のリクエストを `invalid_grant` で止める。認可トランザクションは消さずに、`requested` から `token_issued` まで、またはコードを出さずに終わった `failed` で進み具合を記録し、認可コードとアクセストークンから参照する。ログインフォームはユーザーのパスワードのハッシュと照合する
  - `db/clients.ts`：登録クライアントを読む `ClientResolver` と、クライアントを登録する `registerClient()`。client_secret は `hashClientSecret()`（core）のハッシュだけを保存し、`clientSecretHash` で照合する。同じ値で呼び直しても中身は変わらないので、複数のインスタンスが起動時に同時に登録してよい
  - `db/users.ts`：ユーザーを登録する `registerUser()` と、パスワードを PBKDF2（HMAC-SHA256、100,000 回）でハッシュにする `hashPassword()` / `verifyPassword()`。パスワードは NULL にでき、パスワードの無いユーザー（Sign in with Google で作ったユーザーなど）はログインフォームでは認証できない
  
  `--db sql` は SQL のテーブルにデータを置く。
  
  - `db/database.ts` の `SqlDatabase` は、SQL を 1 文実行する `all` と `run` の 2 メソッドだけなので、どのドライバーや ORM でも実装できる。`instance.ts` には node:sqlite、Cloudflare D1（Hono のみ）、PostgreSQL（pg）、Prisma、Drizzle、Kysely の例を載せる
  - `db/schema.sql` と `db/schema.ts`：テーブル定義。SQLite、Cloudflare D1、PostgreSQL のどれでもそのまま通る。クライアント（`clients` と、認証方式、シークレット、リダイレクト URI、grant type、スコープの子テーブル）、ユーザー（`users`）、認可トランザクション（`transactions`、`authentication_requests`、`auth_users`）、認可コードとトークン（`codes`、`access_tokens`、`refresh_tokens`）をエンティティごとのテーブルに分ける。Sign in with Google の `federated_identities` と `upstream_auth_requests` は `--enable google-login` のときだけ作る
  
  `--db kv` はキー・バリューストアにデータを置く。
  
  - `db/database.ts` の `KvDatabase` は `get`、`set`（TTL を付けられる）、`setIfAbsent`、`delete` の 4 メソッドだけなので、Redis、Upstash、Valkey、DynamoDB などで実装できる。`setIfAbsent` は不可分である必要がある。`instance.ts` には Upstash Redis の REST API、node-redis、ioredis、メモリ上の Map の例を載せる（Hono は Upstash Redis と Map だけ）
  - `db/keys.ts`：キーの一覧と、各キーに入れる JSON レコードの型。`--db sql` のテーブルと同じ ER モデルのエンティティごとにキーを分け、クライアントのレコードは認証方式、シークレット、リダイレクト URI、grant type、スコープを中に持つ。認可コードとリフレッシュトークンは使用済みの印のキーを `setIfAbsent` で書いて 1 回限りにし、grant 単位の失効は失効の印のキーで行う
  - Cloudflare Workers KV は、書き込みがほかの拠点に届くまで時間がかかり、不可分な書き込みも持たないので、この条件を満たさない。Cloudflare では D1（`--db sql`）か、Durable Objects の上に作ったストアを使う
  
  Sign in with Google のユーザーは、Google の sub で同じ人かを判断し、初めてのログインでランダムな ID のユーザーを作る。
  ID トークン、private_key_jwt、authorization_details は保存しない。
  ID トークンは署名で検証するので保存する必要が無く、残りの 2 つはその機能を実装するときに足す。
  Next.js の `--db` 付き生成では、クライアント用の環境変数（`OIDC_CLIENTS_JSON` など）を読まない。
  
  クライアントに登録した scope（`RegisteredClient.scope`。`--db sql` では `client_scopes`、`--db kv` ではクライアントのレコードの `scopes`）の検証は、`--db` の有無によらず生成コードに加えた。
  `/authorize` と、生成した場合は Device Authorization Grant と CIBA の要求で、登録外の scope を `invalid_scope` で拒否する。
  scope を登録していないクライアントの動きは変わらない。
  
  既存の `db/instance.ts` は、生成ログに `Kept:`、`--dry-run` に `Would keep:` と表示し、上書き保護の対象にも数えない。
  `.maronn-openid-connect.json` には `db`（`sql`、`kv`、`--db` を付けなければ `null`）を記録する。
- de5effb: `generate` / `setup` の `--enable` に experimental 機能 `dynamic-client-registration`（OAuth 2.0 Dynamic Client Registration、RFC 7591）を追加する
  
  有効にすると、生成 OP にクライアント登録エンドポイント `POST /register` が加わり、クライアントは実行時に JSON メタデータを送って `client_id` と（confidential なら）`client_secret` の払い出しを受けられる。発行されたクライアントは、設定済みのクライアント解決（静的 Map、または `--db` のクライアント表・キー）の後に引かれる in-memory ストアに入り、そのまま `/authorize` と `/token` で使える。discovery には有効時のみ `registration_endpoint` を広告する。
  
  - 受理するメタデータは `redirect_uris`（必須。静的クライアントと同じ core の検査規則を適用）、`token_endpoint_auth_method`（`client_secret_basic` / `client_secret_post` / `none`）、`grant_types`（`authorization_code` と `refresh_token` のみ）、`response_types`（`["code"]` のみ）、`client_name` の 5 つで、理解しないメタデータは RFC 7591 §2 のとおり黙って無視する
  - 既定はオープン登録（RFC 7591 §3.1 SHOULD）。生成される `dynamicClientRegistrationConfig` の `initialAccessToken` を設定すると `Authorization: Bearer` の提示を要求し、照合は定数時間比較で行う。`maxRegisteredClients`（既定 100）超過は `429`、ボディは UTF-8 で `maxRegistrationBodyBytes`（既定 16384）バイトまで。Hono / Express / Fastify では `applyOidc` のオプション `dynamicClientRegistration` からも上書きできる
  - 動的登録クライアントは in-memory ストアにだけ入り、プロセス再起動で消える（PAR / Device / CIBA の experimental ストアと同じ割り切り）。登録後の参照・更新・削除（RFC 7592）は実装しない
  - 未指定時の生成物は従来とバイト同一で、install コマンドの案内も変わらない

## 0.11.0

### Minor Changes

- cb33342: 生成物から契約テスト `conformance.test.ts` をなくす
  
  `generate` と `setup` は、選択した機能構成に合わせた契約テスト `conformance.test.ts`（Next.js は `_oidc-provider/conformance.test.ts`）を生成コードと一緒に出力していた。
  生成コードのテストは書かない方針に改めたので、今後は出力しない。
  生成 OP の挙動は、このリポジトリの E2E テスト（`tests/e2e`）と OpenID Conformance Suite（`tests/conformance`）で確認する。
  
  ## 破壊的変更
  
  - **cli: 生成物に `conformance.test.ts` が含まれなくなった**。`--force` で再生成しても、既存の `conformance.test.ts` は削除も更新もされない。残ったファイルは以後の生成コードに追随しないので、手で削除する
- 15c4e23: ログイン・同意画面の認可トランザクションを、URL のクエリではなく Cookie と HTML の csrf_token で引き継ぐ
  
  これまで生成コードは、`/authorize` から `/login`・`/consent` へ認可トランザクションの ID を `?transaction_id=` として URL に載せ、フォームにも hidden の `transaction_id` を埋め込んでいた。URL に載った ID はブラウザ履歴・アクセスログ・画面共有から漏れ、漏れた ID があれば第三者が同意画面を開いて `csrf_token` を読み、フローを完了できる。攻撃者が自分のクライアントで始めたトランザクションへ被害者を誘導し、被害者の認可コードを攻撃者のクライアントへ届かせることもできる。これを防ぐ Cookie による束縛は、opt-in の `--enable transaction-binding` でしか生成していなかった。
  
  生成コードは常に次の形で認可トランザクションを引き継ぐ。
  
  - `/authorize` はトランザクションの ID を HttpOnly Cookie `__Host-oidc_txn`（`Secure; SameSite=Lax; Path=/; Max-Age=600`）だけでブラウザに渡し、クエリの無い `/login`（SSO で同意だけが残っている場合は `/consent`）へリダイレクトする。`__Host-` プレフィックスにより、同じサイトのサブドメインからこの Cookie を設定すること（Cookie tossing）をブラウザが拒否する
  - `/login`・`/consent` は Cookie からトランザクションを引き、フォームには `csrf_token`（Cookie とは別の乱数）だけを埋め込む
  - `POST /login`・`POST /consent` は、まずブラウザが付ける `Sec-Fetch-Site` / `Origin` で OP 自身の画面から送られたかを確かめ（生成される `store.ts` の `isSameOriginFormPost()`。`Sec-Fetch-Site` は `same-origin` と `none` だけを通し、無ければ `Origin` を issuer のオリジンと比べ、どちらも無いリクエストは通す）、次に Cookie が指すトランザクションに対して `csrf_token` を照合する。送信元チェックの失敗と `csrf_token` の不一致は 403、Cookie が無い・トランザクションが無い場合は 400（Next.js はそれぞれ `oidc-error` と `not-found.tsx` の 404）を OP 自身の画面で返し、クライアントへはリダイレクトしない。Google から POST される `/login/google` は送信元チェックの対象外
  - 同意の結果をクライアントへ返すときに Cookie を消す
  
  Cookie は同意の結果を返すまで残るので、URL にトランザクションを示すものがなくても、ログイン・同意画面をリロードすれば同じトランザクションのフォームがもう一度表示される。Cookie はブラウザに 1 つなので、同じブラウザの別タブで新しい認可リクエストを始めると、先のタブのフォームは `csrf_token` が一致せず拒否される。
  
  google-login の README は、生成コードのトランザクション Cookie と `/login/google` の関係の説明に更新した。
  
  ## 破壊的変更
  
  - **cli: `--enable transaction-binding` を削除した**。トランザクションの ID が Cookie にしか載らなくなり、Cookie 自体が User-Agent への束縛になったため。指定すると未知の機能としてエラーになる。Optional 機能のカテゴリもあわせて削除し、生成マニフェスト（`.maronn-openid-connect.json`）の `features` から `transactionBinding` がなくなった
  - **cli: `/login`・`/consent` の URL とフォームから `transaction_id` を削除した**。ログイン・同意画面を差し替えている場合は hidden の `transaction_id` を外し、`csrf_token` だけを送る。`LoginPageParams` / `ConsentPageParams`、`LoginScreen` / `ConsentScreen`、`LoginSubmission` / `ConsentSubmission` から `transactionId` を、`prepareLogin()` / `prepareConsent()` から `transactionId` 引数を、`AuthorizationOutcome` の `login` / `consent` と `LoginOutcome` / `GoogleLoginOutcome` の `authenticated` から `transactionId` を削除した。Next.js の `requireTransaction()` は引数を取らず、Cookie から `{ transactionId, transaction }` を返す
  - **cli: curl などで手動でフローを進めるときは Cookie を持ち回る必要がある**（`curl -c jar.txt -b jar.txt`）

## 0.10.0

### Minor Changes

- a9dffec: 後方互換のために残していた実装を削除する
  
  core はステップ関数を導入したとき、既存の呼び出し元を壊さないよう、ステップ関数を順に呼ぶだけの合成関数を「後方互換の合成 API」として残していた。
  CLI 生成コードはステップ関数の導入と同時に各ステップを直接呼び出す形へ移っており、合成関数を必要としていたのは導入前からの呼び出し元だけである。
  一般展開を予定していないため、合成関数とそのほかの互換用の分岐を削除する。
  
  ## 破壊的変更
  
  - **core: 合成関数を削除した**。`validateAuthorizationRequest` / `validateTokenRequest` / `validateAuthorizationCodeGrant` / `validateRefreshTokenGrant` / `authenticateClient` / `checkPromptNone` / `generateTokenResponse` / `handleUserInfoRequest` / `handleIntrospectionRequest` / `handleRevocationRequest` と、それらだけが使っていた型（`ValidateAuthorizationRequestOptions` / `TokenRequestContext` / `PromptNoneOptions` / `TokenResponseOptions` / `TokenResponse` / `GenerateTokenResponseResult` / `UserInfoRequestContext` / `IntrospectionRequestContext` / `RevocationRequestContext`）を削除した。`ClientAuthContext` からは `clientResolver` を外した。代わりに各ステップ関数を CLI 生成コードと同じ順に呼び出す
  - **core: `createAuthTransaction()` の第 3 引数はオプションオブジェクト（`{ ttlMs?, bindingHash? }`）だけを受け取る**。TTL を数値で渡すシグネチャを削除した
  - **core: `validateTransactionBinding()` は `bindingHash` を持たないトランザクションを `invalid_transaction_binding` で拒否する**。束縛の導入前に発行されたトランザクションを検証せずに通す分岐を削除した
  - **cli: 生成コードの `ProviderConfig.authorizationErrorRedirectPath` を削除した**。以前の Next.js 出力が自前のエラー画面へ 303 するために使っていたフックで、現在の生成物はどれも使っていない。非リダイレクトの認可エラーの見せ方は `pages/errors.ts` の `renderAuthorizationErrorPage()` で変える
  - **cli: Hono の再生成時に、以前の CLI が出力した `.ts` の画面ファイルを一覧して警告する処理を削除した**
  - **experimental: `validatePushedAuthorizationParams()` は core のステップ関数を直接呼び、戻り値は `void` になった**。オプションの型は `PushedAuthorizationValidationOptions`（`allowNonPkceAuthorizationCodeFlow` / `maxClaimsParameterLength`）で、`PushedAuthorizationRequestContext.validationOptions` もこの型になる。PAR は Request Object と併用しないため、`request` パラメータはパースせず `invalid_request` で拒否する
  
  google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.9.0

### Minor Changes

- e7ffeb5: 署名鍵を鍵の配列だけで扱い、配列の先頭の鍵で署名する
  
  これまで `SigningKeyProvider` は、新しい署名に使う鍵を返す `getSigningKey()` と、JWKS で公開する鍵セットを返す任意の `getSigningKeys()` の 2 つを持っていた。`getSigningKeys()` は鍵ローテーションと複数アルゴリズム（RS256 + ES256）に対応するために後から足した任意メソッドで、実装しないプロバイダは `getRegisteredSigningKeys()` が `[await getSigningKey()]` にフォールバックしていた。生成コードもこれに合わせて単一鍵のコンテキスト（`privateKey` / `idTokenPrivateKey` / `userinfoPrivateKey` など）と鍵配列（`signingKeys` / `idTokenSigningKeys` / `userinfoSigningKeys`）を両方持ち、各ルートに「鍵配列が空なら単一鍵を使う」分岐があった。同じ鍵を 2 つの経路で表すため読みにくく、デバイスコードグラントや JARM が鍵配列ではなく単一鍵で署名してしまう不具合の原因にもなっていた。
  
  鍵は配列だけで表し、役割は配列の順序で決める。
  
  - 配列の先頭の鍵で新しいトークン（アクセストークンなど、alg を指定されない署名）に署名する
  - 2 本目以降はローテーション済みの鍵や別アルゴリズムの鍵として JWKS で公開する。ID Token / UserInfo / JARM など alg が決まっている署名は、従来どおり `selectSigningKeyByAlg()` で鍵セットから alg に合う鍵を選ぶ
  - ローテーションでは新しい鍵を先頭に置き、古い鍵はそれで署名したトークンが失効するまで後ろに残す
  
  ## 破壊的変更
  
  - **core: `SigningKeyProvider` は `getSigningKeys(): Promise<SigningKey[]>` だけになった**。`getSigningKey()` は削除した
  - **core: `getRegisteredSigningKeys()` を削除した**。`provider.getSigningKeys()` を直接呼ぶ
  - **core: 鍵配列の並びを「古い → 新しい」から「新しい（署名に使う鍵）→ 古い」に変えた**。`selectSigningKeyByAlg()` は同じ alg の鍵が複数あるとき、末尾ではなく先頭に近い鍵を選ぶ
  - **core: `createCachedSigningKeyProvider()` は `getSigningKeys()` だけをキャッシュする**
  - **CLI 生成コード: リクエストコンテキストの単一鍵の変数を削除した**（`privateKey` / `publicJwk` / `keyId` / `idTokenPrivateKey` / `idTokenPublicJwk` / `idTokenKeyId` / `userinfoPrivateKey` / `userinfoPublicJwk` / `userinfoKeyId`）。鍵は `signingKeys` / `idTokenSigningKeys` / `userinfoSigningKeys` から読む
  - **CLI 生成コード: 空の鍵配列を返すプロバイダを拒否する**。鍵の読み込み時に `validateSigningKeySet()` が例外にし、エンドポイントは 503（`Failed to load signing key`）を返す
  - **CLI 生成コード（Next.js）: `SigningKeySet` を `{ active, registered }` から、先頭の鍵で署名する配列 `[SigningKey, ...SigningKey[]]` に変えた**。`keys.general.active` は `keys.general[0]` に、`keys.general.registered` は `keys.general` になる
  - **CLI 生成コード: JWKS で kid の無い鍵を 1 本だけ公開するとき、末尾ではなく先頭（最新）の鍵を選ぶ**
  
  ## 移行方法
  
  `getSigningKey()` を実装しているプロバイダは、署名に使う鍵を先頭にした配列を返す `getSigningKeys()` に置き換える。
  
  ```ts
  // 変更前
  const provider: SigningKeyProvider = {
    async getSigningKey() {
      return currentKey;
    },
    async getSigningKeys() {
      return [previousKey, currentKey];
    },
  };
  
  // 変更後
  const provider: SigningKeyProvider = {
    async getSigningKeys() {
      return [currentKey, previousKey];
    },
  };
  ```
  
  CLI で生成したコードは再生成する。
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.8.0

### Minor Changes

- 9212767: Hono の生成物を TSX 前提にし、画面を hono/jsx で描画する
  
  `generate hono` / `setup hono` は、ログイン・同意・エラー（と device / CIBA / logout）の画面を JSX で生成する。
  
  - 既定の画面は HTML 文字列の `views.ts` ではなく、hono/jsx のコンポーネントを並べた `views.tsx` に出力する。JSX が埋め込んだ値をすべてエスケープするため、生成コードから `escapeHtml` がなくなる
  - 画面を描く `pages/errors` / `pages/login` / `pages/consent`（機能有効時は `pages/device` / `pages/ciba` / `pages/logout`）も `.tsx` になり、`renderView(<views.loginPage {...params} />)` のように JSX でビューを描画する。HTML を返さない `pages/authorize.ts` と `pages/respond.ts` は `.ts` のまま
  - Hono の `ViewResult` は JSX 要素（`JSX.Element`）になり、ビューは JSX 要素を返すコンポーネントとして書く。別の手段で組み立てた HTML は `hono/html` の `html` タグか `raw()` で返し、Response そのもの（ステータスやヘッダー）を変えるときは `pages/*.tsx` の `render*Page()` を書き換える。`renderView()` は async コンポーネントを含む要素を解決後にストリームで返す
  - ビューのパラメーター型と `Views` インターフェースのメソッド構成は他のフレームワークと共通のまま。契約テストは JSX ビューの描画（`renderView()` のシリアライズ・ステータス・非同期描画）と、`createApp` の `views` で注入したビュー（`html` タグで組み立てたもの）の描画を固定する
  
  移行: `tsconfig.json` に `"jsx": "react-jsx"` と `"jsxImportSource": "hono/jsx"` を追加する。HTML 文字列や `Response` を返していたカスタムビューは、JSX コンポーネント（または `html` / `raw()`）に書き換えるか、Response を組み立てる処理を `pages/*.tsx` の `render*Page()` へ移す。以前の CLI で生成した出力を `--force` で再生成すると古い `views.ts` や `pages/login.ts` などが残り、同名の `.tsx` より優先して解決されるので、カスタマイズを `.tsx` へ移してから古い `.ts` を削除する（CLI は残っているファイルを一覧して警告する）。Express / Fastify / Next.js の生成物は変わらない。
- 899d2e1: Next.js 向けの生成コードを、App Router の機能をそのまま使う構成に作り直す。これまでは Hono 風の共通ルーター（`_oidc-provider/web-router.ts` / `app.ts` / `next.ts` / `runtime.ts`）の上で他フレームワークと同じ `pages/` / `routes/` を動かし、各 `route.ts` はそこへ委譲するだけだったため、1 つのエンドポイントの処理を追うのに何層も読む必要があった。
  
  - エンドポイントごとの Route Handler（`authorize/route.ts`・`token/route.ts`・`userinfo/route.ts`・`introspect/route.ts`・`revoke/route.ts`・`.well-known/*/route.ts`、機能有効時の `par/route.ts`・`device_authorization/route.ts`・`backchannel_authentication/route.ts`・`logout/route.ts` など）が自分で `GET` / `POST` / `OPTIONS` を export し、検証パイプラインをそのファイルに上から順に書く
  - 全エンドポイントが共有する部品は `_oidc-provider/` にまとめる。`provider.ts` は設定・クライアント・署名鍵・ストアを組み立てる場所で、環境変数 `OIDC_ISSUER` / `OIDC_CLIENTS_JSON` / `OIDC_SIGNING_KEY_ID` などを読む。`http.ts` は CORS・キャッシュ禁止の JSON 応答・パラメータ重複の検出・エラーページへのリダイレクト、`html.ts` は device / CIBA / RP-Initiated Logout の画面を HTML で返す Route Handler 用の部品
  - ログイン・同意画面は従来どおりページと Server Action（`login/page.tsx` + `login/actions.ts` + `login/session.ts`、`consent/page.tsx` + `consent/actions.ts`）
  - OP がブラウザを止める場面を Next.js の機能で表す。`transaction_id` に対応する認可リクエストが無ければページと Server Action が `notFound()` を呼び、`login/not-found.tsx` / `consent/not-found.tsx` を HTTP 404 で表示する。クライアントへ返してはいけないエラー（未登録の `redirect_uri`、CSRF トークンの不一致、ログイン試行回数の上限、transaction-binding の不一致、判断を含まない同意の POST、Google ログインのコールバックの失敗など）は `redirect()` で `oidc-error/page.tsx` へ送る。想定外の例外は `login/error.tsx` / `consent/error.tsx`（error boundary）が表示し、本番ではエラーメッセージを出さずサーバーログと突き合わせられる `digest` だけを出す。これらの画面は `_oidc-provider/error-view.tsx` の共通レイアウトで描く（`oidc-error/error.tsx` は廃止）。従来は、トランザクションが見つからないときや CSRF トークンが一致しないときに例外がそのまま投げられ、Next.js の既定のエラー画面（500）になっていた
  - device / CIBA / RP-Initiated Logout の画面は、表示と同時に Cookie を発行し 403 や 429 などのステータスを返す必要があるため、HTML を返す Route Handler（各ディレクトリの `screens.ts`）として生成する。実験的機能の設定は、それを使うコードの隣に置く（例: `par/config.ts`、`token/token-exchange.ts` の `tokenExchangeConfig`）
  - 署名鍵プロバイダを `globalThis` で共有し、同意の Server Action でも JWKS が公開する鍵で署名できるようにした。これにより `--enable jarm` では、ログイン・同意画面を経由する応答も JARM になる（従来は平文クエリに戻る制限があった）
  - `--enable rp-initiated-logout` の `/logout` と `/logout/approve` を Next.js でも生成する（従来はロジックだけが生成され、Route Handler が無かった）
  - 同意の Server Action が grant を記録するようにし、同意を撤回（`consentResolver.revokeConsent()`）すると、同意画面を経て発行したトークンも失効するようにした。ログインフォームは `login_hint` を初期値に使う
  - 契約テスト `_oidc-provider/conformance.test.ts` を Next.js 用に書き直した。Route Handler・ページ・Server Action を Next.js と同じ形で直接呼び出し（`next/headers` の `cookies()` と `next/navigation` の `redirect()` / `notFound()` だけを差し替える）、サーバーを起動せずに `vitest run` で実行できる
  
  hono / express / fastify の生成物は変わらない。生成済みの Next.js コードを `--force` で再生成すると、`_oidc-provider/` 配下の共通ルーター関連ファイル（`app.ts` / `web-router.ts` / `next.ts` / `runtime.ts` / `views.ts` / `pages/` / `routes/`）と `oidc-error/error.tsx` は生成されなくなるので削除する。`runtime.ts` で行っていた設定・クライアント・署名鍵の差し替えは `_oidc-provider/provider.ts` へ移す。

## 0.7.1

### Patch Changes

- ed8c5a5: 空文字列の `client_secret` を「未提示」として扱う（RFC 6749 §3.2）
  
  `extractClientCredentials` が値なしのフォームフィールド（`client_secret=`）を client_secret_post の資格情報として数えていたため、public client が `client_id=x&client_secret=` を送ると方式不一致で拒否され、`Authorization: Basic` と空の `client_secret` フィールドの併存が多重認証方式として拒否されていた。RFC 6749 §3.2 の「値なしで送られたパラメータは省略として扱う（MUST）」に従い、抽出時に空文字列を未提示へ正規化する。confidential client が空の `client_secret` だけを送った場合は、従来どおり invalid_client で拒否される（拒否理由が「方式不一致」から「認証必須」になる）。CLI 生成の conformance テストにこの挙動を固定する契約テストを追加。

## 0.7.0

### Minor Changes

- f406de0: 生成コードのルーティングを「画面用（`pages/`）」と「API（`routes/`）」の 2 種類に分け、UI のカスタマイズを `pages/`（と `views.ts`）だけで完結できるようにする。ブラウザに返すもの（画面の描画・リダイレクト・Cookie の付与）はすべて `pages/` が担当し、`routes/` はロジックだけを持って Response を一切作らない。
  
  - `pages/authorize.ts` / `pages/login.ts` / `pages/consent.ts` / `pages/errors.ts` / `pages/respond.ts` を新たに生成する。ブラウザ向けのルートは GET も POST もここにあり（`GET|POST /authorize`・`GET|POST /login`・`GET|POST /consent`）、リクエストを読んで `routes/` の関数を呼び、返ってきた結果（outcome）を画面かリダイレクトに変換する。`pages/respond.ts` は Cookie を付けて Response / リダイレクトを返すヘルパ（`withCookies()` / `redirectWithCookies()`）。`--enable device-authorization-grant` / `ciba` / `rp-initiated-logout` では `pages/device.ts` / `pages/ciba.ts` / `pages/logout.ts` も生成し、各機能のブラウザ向けルートをすべて持つ
  - `routes/authorize.ts` / `routes/login.ts` / `routes/consent.ts`（機能有効時: `routes/device.ts` / `routes/ciba-verification.ts` / `routes/logout.ts`）はルーターではなく関数を export するロジックモジュールになる（`processAuthorizationRequest()` / `prepareLogin()` / `submitLogin()` / `prepareConsent()` / `submitConsent()` / `submitDevice*()` / `prepareCibaDevice()` / `submitCiba*()` / `processEndSessionRequest()` / `approveLogout()`）。結果は `kind` 付きの outcome（リダイレクト先 `location`、付与する `cookies`、画面データ、またはエラー）で返し、`c.redirect()` / `c.json()` / `Set-Cookie` / `renderView()` を行わない。`views.ts` も `pages/` も import しない。transaction-binding の `rejectUnboundTransaction()` と google-login の `buildGoogleSignIn()` / `completeGoogleLogin()` もここに置く
  - `token` / `userinfo` / `introspection` / `revocation` / `par` / `device_authorization` / `backchannel_authentication` / `jwks` / `discovery` の JSON エンドポイントは従来どおり `routes/` のルーターのまま
  - `app.ts` / `apply.ts` はブラウザ向けパス（`/authorize` `/login` `/consent` `/device` `/ciba` `/logout`）に `pages/` のルーターだけをマウントする
  - Next.js 向け生成物の契約テストで、壊れた Request Object の非リダイレクトエラーが `authorizationErrorRedirectPath` の 303 になることを期待するよう修正した（従来は HTML 400 を期待しており、生成直後から失敗していた）
  
  HTTP 上の挙動（ステータスコード・Cookie・リダイレクト先・画面の HTML）は変わらない。生成済みコードを `--force` で再生成すると `pages/` が追加され、`routes/authorize.ts` `routes/login.ts` `routes/consent.ts` などは Response を返す handler から outcome を返す関数に置き換わる。これらを直接編集していた場合は、描画・リダイレクトに関する変更を `pages/` へ移す。
- 3c4b423: `--enable rp-initiated-logout` で OpenID Connect RP-Initiated Logout 1.0 の end_session_endpoint を生成できるようにする。生成 OP に `GET|POST /logout` と確認画面の承認先 `POST /logout/approve` が追加され、discovery が `end_session_endpoint` を公表する。有効な `id_token_hint` が現在のセッションの End-User を指す場合は即時ログアウトし、それ以外は確認画面を挟む（RP-Initiated Logout 1.0 §2）。リダイレクトは `rpInitiatedLogoutConfig.postLogoutRedirectUris` に登録した URI との完全一致時のみ行い、`state` をそのまま返す（§3）。experimental には subpath export `@maronn-openid-connect/experimental/rp-initiated-logout`（end_session リクエストの正規化・ヒント audience 抽出・ログアウト分岐判定・リダイレクト解決の純関数群）が加わる。未指定時の生成コードは変更されない。
- 9df8d94: introspection エンドポイントで public client の client_id 単独提示を拒否する
  
  これまで生成 OP の introspection ルートは token エンドポイントと同じクライアント認証パイプラインを使っており、`token_endpoint_auth_method: 'none'` で登録されたクライアントは「資格情報を提示していないこと」の確認だけで通過していた。public client の client_id は公開情報なので、これを認証済み呼び出し元として扱うと誰でもトークンを走査できる（RFC 7662 §2.1 は呼び出し元の認可を要求し、RFC 9701 §5 は未認証リクエストの拒否を MUST とする）。
  
  - core に導入ステップ関数 `requireConfidentialIntrospectionCaller` を追加した。登録方式が `'none'` のクライアントを `invalid_client`（401 + `WWW-Authenticate: Basic realm="Client Authentication"`）で拒否し、それ以外（既定の `client_secret_basic` を含む）は通す
  - CLI が生成する introspection ルートは、クライアント認証パイプラインの直後・トークン解決の前にこのステップを呼ぶ。`--enable jwt-introspection-response` の JWT 経路もこの拒否より後にあるため、Accept ヘッダーで迂回できない
  - revocation ルートは変更していない（RFC 7009 §2.1 は public client が自分のトークンを失効させることを正当に許す）
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.6.0

### Minor Changes

- 70171eb: 拡張機能カテゴリ（Extension features）を追加し、`--enable google-login` で Sign in with Google（Google Identity Services の redirect mode）を生成コードのログイン手段に足せるようにする。既定では無効で、無効時の生成物は従来と 1 バイトも変わらない。
  
  有効時は `@maronn-openid-connect/google-login` を import する次の生成物が加わる。
  
  - `config.ts`: `ProviderConfig.googleLogin?: GoogleLoginConfig`（`clientId` / 任意の `hostedDomain` / `requireVerifiedEmail`）。未設定ならボタンは描画されず `/login/google` は 404
  - `views.ts`: `LoginPageParams.googleSignIn`（`g_id_onload` の属性）。既定のログイン画面はパスワードフォームの下に GIS の 3 要素（スクリプト / `g_id_onload` / `g_id_signin`）を書き出す（UI は生成コード側にあり、パッケージは属性だけを返す）
  - `routes/login.ts`: GET `/login` で認証トランザクションに束縛した nonce を発行してボタンを描画し、`POST /login/google`（`login_uri`）で `g_csrf_token` の Double Submit Cookie 検証 → `google-auth-library` による ID トークン検証 → nonce の単回消費 → パスワードログインと同じセッション確立 → `/consent` へ進む
  - `store.ts`: `googleLoginNonceStore`（インメモリ / `JsonStoreBackend` 両対応）と、Google アカウントを `google:<sub>` の subject で JIT 登録する `userStore.linkGoogleAccount()`
  - `app.ts`: `googleIdTokenVerifier` / `googleAccountResolver` を差し替えるオプション（契約テストは偽の verifier を注入する）
  - Hono のメソッドガードと Fastify アダプタに `POST /login/google` を登録。Next.js は `login/google/route.ts`（Node.js ランタイム）を生成し、`login/page.tsx` でボタンを描画、`runtime.ts` が `GOOGLE_CLIENT_ID` / `GOOGLE_HOSTED_DOMAIN` を読む
  - `conformance.test.ts`: ボタン描画・nonce の発行と単回消費・CSRF・検証失敗・hosted domain・JIT 登録からトークン発行と UserInfo までを固定する契約テスト
  
  `--help` と未知の機能名のエラーメッセージに「Extension features (disabled by default): google-login」を追加し、`setup` の次のステップ案内に `@maronn-openid-connect/google-login` のインストールを加える。`google-auth-library` の要件により、この機能を有効にした生成コードは Node.js 22 以上限定になる。
- b8f4a14: generate / setup に上書きガードを追加する。出力先に既存の生成対象ファイルがある場合は何も書き込まずに一覧を表示して非ゼロ終了し、`--force` 指定時のみ上書きする（ログは `Created:` / `Overwritten:` で区別）。`--dry-run` で出力予定の一覧だけを確認できる。また、生成物に `.maronn-openid-connect.json` マニフェストを追加し、生成元の CLI バージョン・framework・機能構成・カスタムスコープを記録する。

## 0.5.0

### Minor Changes

- 6f9d886: `--enable ciba` で OpenID Connect Client-Initiated Backchannel Authentication（CIBA Core 1.0、Poll モード）を生成できるようにする。バックチャネル認証エンドポイント（`POST /backchannel_authentication`）、OP がホストする認証デバイス UI（`GET /ciba` / `POST /ciba/login` / `POST /ciba/approve`）、トークンエンドポイントの `urn:openid:params:grant-type:ciba` grant 分岐、discovery の `backchannel_token_delivery_modes_supported: ["poll"]` と `backchannel_authentication_endpoint` を追加する。experimental には subpath export `@maronn-openid-connect/experimental/ciba`（リクエスト処理・認証デバイス UI のステップ関数・ポーリング状態機械・ストア契約）が加わる。未選択時の生成出力は、conformance.test.ts の default-off 契約テストを除き従来と同一。
- 8c043d0: `--scope` で、生成 OP が受け付けるカスタムスコープを生成時に宣言できるようにする。宣言すると `scopes.ts`（スコープポリシー）が生成され、discovery の `scopes_supported` に宣言したスコープが載り、認可エンドポイント（`--enable device-authorization-grant` / `--enable ciba` を併用した場合はデバイス認可・バックチャネル認証エンドポイントも）は宣言していないスコープ値を `invalid_scope` で拒否するようになる。このチェックは `applyOfflineAccessPolicy` の後に置き、付与条件を満たさない `offline_access` を「無視する」挙動（OIDC Core 1.0 §11）を壊さない。
  
  「誰にどのスコープを許すか」は CLI のオプションにせず、生成コード側に置いた。`scopes.ts` の `resolveGrantableScopes()`（async。手早く絞るための `RESTRICTED_SCOPE_SUBJECTS` 付き）が絞り込みの入口で、同意画面の表示と承認、SSO fast path と `prompt=none`、device / CIBA の承認からすでに `await` された状態で生成される。SSO と `prompt=none` では保存済み同意を引く前に適用するため、そのユーザーが持てないスコープをキーに同意を探し続けることがない。落としたスコープはリクエストを失敗させず付与スコープを狭める（RFC 6749 §3.3。トークンレスポンスの `scope` に実際の付与内容が載る）。宣言が 1 つも無い場合は何も生成せず、生成出力は従来とバイト同一。
- 2eea313: `--enable jwt-introspection-response` で JWT Response for OAuth Token Introspection（RFC 9701）を生成できるようにする。イントロスペクションエンドポイントは、`Accept: application/token-introspection+jwt` を明示したリクエストに対してのみ、RFC 7662 の応答を `token_introspection` クレームへ封入し `typ: token-introspection+jwt`・RS256 で署名した JWT で返す。JWT 応答の経路には RFC 9701 §3 の呼び出し元 audience 制限（発行先本人または `aud` 記載先以外には `{"active": false}`）を適用し、discovery に `introspection_signing_alg_values_supported: ["RS256"]` を広告する。`Accept` を明示しないリクエストへの JSON 応答と、未選択時の生成出力は従来とバイト同一。`--disable introspection` との併用は生成時にエラーとして拒否する。experimental には subpath export `@maronn-openid-connect/experimental/jwt-introspection-response`（Accept 判定・audience 制限・応答 JWT 生成）が加わる。

### Patch Changes

- c1911c7: Request Object の検証失敗を `invalid_request_object`（OIDC Core 1.0 §6.3）で返す
  
  これまで `request` パラメータの Request Object がパース・署名検証に失敗すると、汎用の `invalid_request` に潰して返していた。OIDC Core 1.0 §6.3 が定義するとおり `invalid_request_object` を返すよう変更し、`request_not_supported`（Request Object の使用をやめるべき）と `invalid_request_object`（Request Object の生成処理を直すべき）をクライアントが区別できるようにした。
  
  - `AuthorizationErrorCode` に `InvalidRequestObject`（`invalid_request_object`）と `InvalidRequestUri`（`invalid_request_uri`）を追加した。既存の enum メンバーとシリアライズ値は変えていない
  - `resolveRequestObjectParams` が `RequestObjectError` を `invalid_request_object` へ変換するようになった。壊れた Request Object 内の redirect_uri を信用しない非リダイレクト挙動（OP 上でのエラー表示、state 非 echo）は従来どおり
  - CLI 生成の `conformance.test.ts` に、壊れた Request Object が非リダイレクトの `invalid_request_object` エラーページになる契約テストを追加した
  
  `invalid_request` の受信を前提にしていたクライアントは、Request Object 起因の失敗で `invalid_request_object` を受け取るようになる。

## 0.4.0

### Minor Changes

- 189f030: `--enable id-jag` を追加し、生成 OP で Cross-App Access（ID-JAG）を再現できるようにした

  Identity Assertion Authorization Grant（draft-ietf-oauth-identity-assertion-authz-grant-04）の experimental 実装を CLI から有効化できる。生成 OP は 2 つの役割を同時に持つ。

  - **発行側（IdP）**: Token Exchange grant（RFC 8693）で `requested_token_type=urn:ietf:params:oauth:token-type:id-jag` を受け、自 OP 発行の ID トークンを検証して、別トラストドメインのリソース認可サーバー宛ての ID-JAG（`typ: oauth-id-jag+jwt`、RS256 署名）を発行する
  - **受領側（リソースアプリの AS）**: `urn:ietf:params:oauth:grant-type:jwt-bearer` grant（RFC 7523）で、信頼設定済みの外部 IdP が署名した ID-JAG を検証し、自 OP のアクセストークンを発行する

  subject_token は ID トークンに加え、`idJagConfig.allowRefreshTokenSubjects`（既定 true）で自 OP 発行の refresh token も受けられる（draft §4.3 MAY。検証は通常の refresh grant と同一で、rotation 再利用は token family を失効させる。RT は消費しない）。`idJagConfig.allowActorTokens`（既定 false の opt-in）で actor_token を受けて `act` claim を発行でき、受領側は act を発行アクセストークンへ引き継ぐ。`actor_token_type` は RFC 8693 §3 / RFC 7519 §9 が定義する 6 種（access_token / refresh_token / id_token / jwt / saml1 / saml2）を種別で区別せず受理し、内容検証はすべて `idJagConfig.actorTokenResolver`（デプロイ側の検証フック）が担う。リクエスト構造とリゾルバ戻り値の構造はライブラリが検証し、トークン内容の検証はリゾルバの責務。生成コードは自 OP 発行 ID トークンを検証する既定リゾルバを配線しており、差し替え・拡張で受理範囲を決められる。

  生成コードは `routes/token.ts` の 2 分岐と `idJagConfig`（許可 audience、信頼 IdP、ID-JAG 有効期間、refresh subject と actor の受理設定、actor リゾルバのフック。信頼系はいずれも fail-safe な空デフォルト）、discovery のメタデータ（`grant_types_supported` への両 URN、`identity_chaining_requested_token_types_supported`、`authorization_grant_profiles_supported`）、XAA の契約テストで構成される。既存の `--enable token-exchange` と併用でき、`--enable id-jag` を付けない生成出力は従来とバイト単位で同一。

- 6e2e8a4: online refresh token を追加し、Refresh Token の可否判定を標準の `grant_types` に一本化した

  OIDC Core 1.0 §11 は `offline_access` を「End-User が居ない（not logged in）ときにも使える Refresh Token を要求する scope」と定義したうえで、Refresh Token の利用がその用途に限られないことを明示している（"The Authorization Server MAY grant Refresh Tokens in other contexts that are beyond the scope of this specification."）。この「other contexts」を **online refresh token** として実装した。

  Refresh Token は次の 2 種類になる。

  - **online refresh token**: `offline_access` を伴わない付与で発行する。発行元のログインセッションに束縛され、セッションが終わると `invalid_grant` になる
  - **offline refresh token**: `offline_access` が付与された場合に発行する（付与には `prompt=consent` が必要）。セッションから独立しており、ログアウト後も使える

  どちらを発行するかにかかわらず、クライアント登録メタデータ `grant_types`（RFC 7591 §2 / OIDC Dynamic Client Registration 1.0 §2、既定は `["authorization_code"]`）に `refresh_token` が無ければ Refresh Token を発行しない。発行しても `unauthorized_client` で拒否されるだけの長期資格情報を渡さないためである。

  ## 破壊的変更

  - **生成コードの `RegisteredClient.offlineAccessAllowed` を削除した**。Refresh Token の可否は `grantTypes` だけで決まる。CLI で生成したコードを使っている場合、クライアント登録から `offlineAccessAllowed` を消し、`grantTypes` に `refresh_token` が入っていることを確認すること。`grantTypes` を書いていないクライアント（既定 `["authorization_code"]`）には `offline_access` が付与されなくなり、Refresh Token も発行されない
  - **`applyOfflineAccessPolicy` の引数が変わった**。`(scope, effectiveParams, promptValues, client, isOfflineAccessGranted?)` となり、`client` が第 4 引数に入る
  - **`OfflineAccessGrantedCallback` の context に `client` が加わった**。既定実装 `defaultIsOfflineAccessGranted` は `prompt=consent` かつ `grant_types` に `refresh_token` を含むことを要求する

  ## 追加

  - `ClientInfo.grantTypes`: 認可エンドポイントもクライアント登録の `grant_types` を参照できるようにした
  - `AuthenticationSessionResolver` / `AuthenticationSessionInfo`: online refresh token の束縛先セッションを `sessionId` から解決する契約
  - `validateRefreshTokenSession`: 束縛先セッションの生存を検証するステップ関数。`TokenRequestContext.authenticationSessionResolver` から `validateRefreshTokenGrant` に組み込まれる
  - `RefreshTokenInfo.sessionId` / `AuthorizationCodeInfo.sessionId` / `SessionInfo.sessionId`: 認可からトークン発行、rotation まで束縛を引き継ぐ
  - `clientAllowsGrantType` / `clientAllowsRefreshTokenGrant` / `DEFAULT_CLIENT_GRANT_TYPES`: `grant_types` の既定値の解釈を 1 箇所に集約した
  - 生成コードの `ProviderConfig.onlineRefreshTokenEnabled`（既定 `true`）: `false` にすると Refresh Token は `offline_access` が付与された grant にだけ発行される

## 0.3.0

### Minor Changes

- 38d6ac5: 同意 POST の承認判定を fail-closed にする（`action` の肯定値を明示検出する）

  **破壊的変更**: 生成される同意ハンドラは、これまで `action === 'deny'` のときだけ拒否し、
  **それ以外のすべての値（未送信・空文字・未知の値）を承認として認可コードを発行していた**。
  承認を「否定の否定」で判定する denylist 方式のため、値の欠落・変更に対して常に危険側
  （承認側）へ倒れていた。

  OIDC Core 1.0 §3.1.2.4 は「Once the End-User is authenticated, the Authorization Server MUST
  obtain an authorization decision before releasing information to the Relying Party.」と定めており、
  decision が取得できたと判定する条件は OP の責務である。「否定語に一致しないこと」で代替すると、
  利用者が生成された view の `value="approve"` を `allow` / `accept` などへ書き換えた時点で
  **拒否ボタンだけが正しく動き、承認は常に成立する**状態になり、画面上は正常に見えるため
  誤りに気づけない。

  cli（hono / express / fastify / nextjs のすべてに適用）:

  - 同意ハンドラを allowlist 判定に変更した。肯定値は `approve`（現行 view と同じ値）に固定し、
    `approve` でも `deny` でもない値は認可コードを発行せず、`recordConsent` も呼ばない
  - 未知値はクライアントへ `access_denied` で戻さず、OP 自身の 400 エラーページで止める。
    `access_denied` は「resource owner が拒否した」意味（OIDC Core 1.0 §3.1.2.6）であり、
    「決定が取得できなかった」とは意味論が異なるため
  - Next.js の Server Action 版（`src/app/consent/actions.ts`）も同じ判定にし、こちらは
    App Router の作法に合わせて OP 自身の `/oidc-error` ページへ送る
  - view（`views.ts` / `consent/page.tsx`）とハンドラが期待する値の対応を、テンプレート内の
    コメントで明示した
  - 生成される `conformance.test.ts` に、`action` の未送信・空文字・未知値が認可コードを
    発行しないことを固定する契約テストを追加した

  **移行**: 生成コードの同意 view を改変し、Approve ボタンの `value` を `approve` 以外へ
  変更している場合、承認が 400 になる。`value="approve"` へ戻すか、ハンドラ側の
  `if (action !== 'approve')` を合わせて変更すること。フォームを再構成して POST している
  自動化テスト・スクリプトも、`action=approve` を明示的に送る必要がある。

- f035419: `--enable token-exchange` で生成される OP が、Token Exchange の **delegation**（RFC 8693 §1.1 / §4.1）に対応しました。これまでは `actor_token` を含むリクエストを `invalid_request` で拒否していました。

  impersonation（`actor_token` なし）は従来どおりで、生成されるトークンにも差分はありません。

  ## 生成コードの変更点

  - `routes/token.ts`: 交換 grant の分岐が `processTokenExchangeRequest` の戻り値に含まれる `actor` を読み、delegation のときだけ `act` claim を **発行 JWT の payload とアクセストークン metadata の両方** に載せます。metadata へ保存するのは、そのトークンを後日 `subject_token` として再交換したときに委譲チェーンを繋げるためです（§4.1 のネスト）。ストア metadata の型は experimental が提供する構造的拡張型 `ExchangedAccessTokenInfo` を使います
  - `conformance.test.ts`: delegation の契約テストを追加しました。`act` に actor が記録されること、impersonation では `act` が付かないこと、委譲済みトークンを再交換すると過去の actor が `act.act` へネストされること、delegation トークンでも UserInfo が subject を返すことを固定します。あわせて `actor_token` / `actor_token_type` の組み合わせ規則（§2.1）と、無効な `actor_token` の固定文言も検証します
    - この契約テストは、subject と actor の `sub` を区別するために 2 人目のシードユーザー `otheruser` で認可コードフローを流します。`authorizeFlow` / `subjectTokenFor` にユーザー名の引数が増えていますが、既定値は `testuser` のままなので既存テストの挙動は変わりません

  `--enable token-exchange` を付けない生成物に差分はありません。

  ## 移行上の注意

  - **`actor_token` を拒否する挙動に依存していた場合は影響があります。** 生成コードを再生成すると、有効な `actor_token` を伴うリクエストが 400 ではなく 200 を返すようになります。委譲を許可したくない場合は、`routes/token.ts` の交換分岐で `params.actor_token` を検証して拒否してください（分岐内のステップ関数は個別に呼べます）
  - 再生成すると `routes/token.ts` と `conformance.test.ts` が更新されます
  - `actor_token` は交換時点で有効なアクセストークンであることだけを確認し、**発行トークンの有効期間は cap しません**。寿命は従来どおり `min(config.accessTokenExpiresIn, subject_token の残存秒数)` で決まります
  - Experimental です。API・設定値・生成コードの構造はマイナーリリースでも破壊的に変更されることがあります

## 0.2.0

### Minor Changes

- 81d28b8: `--enable device-authorization-grant` を追加しました。OAuth 2.0 Device Authorization Grant（RFC 8628）を生成 OP に組み込む Experimental 機能です。

  ブラウザを持たない・文字入力が困難なデバイス（スマート TV / CLI ツール / IoT 機器）が、別デバイスのブラウザでユーザーに承認してもらい、自分はトークンエンドポイントをポーリングしてトークンを受け取るフローを検証できます。

  ## 有効化方法

  ```bash
  maronn-oidc generate hono --enable device-authorization-grant
  pnpm add @maronn-openid-connect/core @maronn-openid-connect/experimental
  ```

  hono / express / fastify / nextjs のすべてで生成できます。ロジックは `@maronn-openid-connect/experimental/device-authorization-grant` が提供します。

  ## 有効時に生成されるもの

  - `routes/device-authorization.ts`: デバイス認可エンドポイント（`POST /device_authorization`）と設定値 `deviceAuthorizationConfig`（`deviceCodeExpiresIn` / `pollInterval` / `maxLoginAttempts`）
  - `routes/device.ts`: 検証 UI（`GET/POST /device` / `POST /device/login` / `POST /device/approve`）
  - `views.ts`: `deviceVerificationPage` / `deviceLoginPage` / `deviceApprovalPage` / `deviceCompletedPage` の 4 ページ（差し替え可能）
  - `store.ts`: `InMemoryDeviceAuthorizationStore` と、ブラウザバインディング Cookie（`oidc_device_<user_code>`）のヘルパー
  - `routes/token.ts`: `grant_type=urn:ietf:params:oauth:grant-type:device_code` の分岐と RFC 8628 §3.5 の状態機械（`authorization_pending` / `slow_down` / `access_denied` / `expired_token`）
  - `routes/discovery.ts`: `device_authorization_endpoint` と `grant_types_supported` への URN 追加（RFC 8628 §4）
  - `conformance.test.ts`: デバイスフローの契約テスト

  ## 移行上の注意

  - **既定は無効です。** `--enable` を付けずに生成した OP の出力と挙動は従来どおりで、変更はありません（`conformance.test.ts` にのみ「機能が無効であること」を固定する契約テストが追加されます）
  - **検証 UI の 3 ステップにはブラウザバインディング Cookie が必須です。** `user_code` はフロー開始者に既知である前提のため、CSRF トークン単独では承認強要もログイン CSRF も防げません。この Cookie は `transaction-binding` feature とは独立に常時有効で、curl で手動実行する場合は cookie jar（`-c` / `-b`）が必要です
  - **`scope` は必須で `openid` を含む必要があります。** RFC 8628 §3.1 では OPTIONAL ですが、本 OP は認可エンドポイントと同じプロファイル制限を課します
  - **`user_code` の総当たりに対するレート制限は実装していません。** RFC 8628 §5.1 の対策のうちエントロピー（20^8）と短い TTL は実装済みですが、レート制限はデプロイ基盤の責務です
  - **Experimental です。** API・設定値・生成コードの構造はマイナーリリースでも破壊的に変更されることがあります

- fe151e8: `--enable jarm` を追加しました。JWT Secured Authorization Response Mode (JARM) の試験実装を生成コードへ組み込みます。

  有効化すると、クライアントが `response_mode=query.jwt`（または省略形 `jwt`）を指定した認可リクエストに対して、生成 OP は認可レスポンスを RS256 署名付き JWT 1 つにまとめ、`redirect_uri?response=<JWT>` で返します。JWT には JARM §2.1 の必須クレーム（`iss` / `aud` / `exp`）と、成功時は `code` / `state`、エラー時は `error` / `error_description` / `state` が入ります。素の `code` / `state` / `iss` クエリパラメータは付きません。discovery は `response_modes_supported: ['query', 'query.jwt', 'jwt']` と `authorization_signing_alg_values_supported: ['RS256']` を広告します（JARM §4）。

  ```bash
  maronn-oidc generate hono --enable jarm
  pnpm add @maronn-openid-connect/core @maronn-openid-connect/experimental
  ```

  実装は `@maronn-openid-connect/experimental/jarm` にあります。**Experimental であり、API・設定・生成コードの構造はマイナーリリースでも破壊的に変更されることがあります。** 利用する場合は `@maronn-openid-connect/experimental` のバージョンを固定してください。

  移行上の注意:

  - `--enable jarm` を付けない生成物は現行とバイト単位で同一です。既存 OP を再生成しても差分は出ません
  - `--enable jarm` を付けても、クライアントが `response_mode` に `.jwt` 系の値を指定しない限り応答は従来どおりの平文クエリです。`form_post` / `fragment` など `.jwt` 以外の値は従来どおり無視します
  - `fragment.jwt` / `form_post.jwt` は非対応で、指定されると平文クエリの `invalid_request` を返します
  - 応答 JWT の暗号化（JWE）とクライアント別 `authorization_signed_response_alg` は非対応です。署名は RS256 固定です
  - JARM モードは auth transaction に記録され、ログイン・同意を挟んで store を往復します。auth transaction store の実装を差し替えている場合は、**未知のフィールドを透過的に保存する**必要があります。落とすと JARM を要求したクライアントへ静かに平文クエリで応答します
  - **Next.js ターゲットでは、ログイン・同意画面を経由する応答は平文クエリのままです。** Next.js は Server Action を Route Handler と別バンドルに分けるため、`consent/actions.ts` から署名すると `jwks_uri` が公開する鍵と一致しない JWT ができ、クライアントの署名検証が必ず失敗します。`prompt=none` と SSO 再利用は Next.js でも JARM 応答になります。Next.js 向けに生成される `routes/consent.ts` と `conformance.test.ts` もこの挙動に揃えてあります。hono / express / fastify / web-standard には、この制限はありません

### Patch Changes

- f939cfd: `--enable device-authorization-grant` で生成した OP が、デバイスコードグラントの ID Token をクライアント登録の `id_token_signed_response_alg` に従って署名するよう修正しました（OIDC Dynamic Client Registration 1.0 §4.2）。

  ## 何が起きていたか

  `routes/token.ts` の `grant_type=urn:ietf:params:oauth:grant-type:device_code` 分岐は、ID Token の署名鍵として登録鍵セットから alg を選ばず、汎用の **ACTIVE** な ID Token 鍵（`idTokenPrivateKey`）をそのまま使っていました。

  同じ生成 OP でも authorization_code / refresh_token グラントは登録鍵セットから `selectSigningKeyByAlg()` でクライアントの登録 alg に合う鍵を選ぶため、`idTokenSignedResponseAlg: 'ES256'` を登録したクライアントに対して、

  - authorization_code グラント → ES256 で署名された ID Token
  - device_code グラント → ACTIVE 鍵（既定 RS256）で署名された ID Token

  という不整合が生じていました。クライアントは登録 alg で検証するため、デバイスフローで受け取った ID Token を拒否します。あわせて `at_hash` も誤ったハッシュ関数（alg 由来）で計算されていました（OIDC Core 1.0 §3.1.3.6）。

  ## 修正内容

  デバイスコードグラント分岐に、標準グラントと同じ鍵選択を入れました。

  - 登録済み ID Token 鍵セットがある場合はクライアントの `idTokenSignedResponseAlg`（未指定は OIDC 既定の `RS256`）に合う鍵を選ぶ
  - 合う鍵が無い場合はサーバー設定エラーとして `server_error` (500) を返す（`Cache-Control: no-store` 付き）
  - 鍵セットが空の場合は従来どおり単一鍵コンテキストへフォールバックする

  `conformance.test.ts` には、RS256 を ACTIVE にしたまま RS256 + ES256 の鍵セットを登録した OP に対してデバイスフローを実行し、`id_token_signed_response_alg: ES256` のクライアントが ES256 署名の ID Token を受け取ることを固定する契約テストを追加しています。

  ## 移行上の注意

  - `id_token_signed_response_alg` を登録していないクライアント（＝既定 RS256）だけを使っている場合、生成される ID Token に変化はありません
  - 生成コードを再生成すると `routes/token.ts` と `conformance.test.ts` が更新されます

- 9daa295: `--enable jarm` で生成される OP が、JARM 応答 JWT を**登録鍵セットの RS256 鍵**で署名するようになりました。

  これまでは汎用 `signingKeyProvider` の active key（`getSigningKey()` の戻り値）をそのまま使っていました。JARM 応答 JWT の JOSE ヘッダは常に `alg: RS256` 固定なので、active key が RS256 でない構成では Web Crypto が署名を拒否し、`response_mode=query.jwt` を要求したクライアントが認可レスポンスをまったく受け取れませんでした。

  `SigningKeyProvider` は `getSigningKey()` が ES256、`getSigningKeys()` が `[RS256, ES256]` を返す実装を正式に許容しており（RS256 必須は**鍵セット**への要求です）、この構成で JARM を有効にすると認可フローが実行時に壊れていました。

  - authorize ルートと consent ルートの両方で、`selectSigningKeyByAlg(signingKeys, 'RS256')` により鍵セットから RS256 鍵を選びます
  - 鍵セットが未設定の生成コード（旧来の単一鍵コンテキストだけを配線した実装）は従来どおり動きます
  - RS256 単一鍵構成では選択結果が active key と一致するため、生成される応答 JWT は変わりません
  - 鍵セットに RS256 鍵が無い場合は、検証不能な JWT を返さず `server_error` として失敗します
  - Discovery の `authorization_signing_alg_values_supported: ['RS256']` が、実際に署名へ使う鍵の alg と一致するようになりました

  `--enable jarm` を付けない生成物に差分はありません。移行作業は不要です。

- ec6f267: 生成される `conformance.test.ts` の 2 つの不具合を修正しました。どちらも契約テストが「生成 OP の実際の挙動」を表していない状態でした。

  **1. express / fastify / nextjs の契約テストが必ず 1 件失敗していた**

  introspection の契約テスト（`should echo the jti of an access token issued by the token endpoint`）は、ストアへレコードを直接注入するのではなく実際の認可フローでトークンを発行するため `conformanceAuthorizationCode()` を呼びます。しかしこのヘルパー定義は hono のテンプレートからしか出力されていなかったため、express / fastify / nextjs の生成物では `ReferenceError: conformanceAuthorizationCode is not defined` になっていました。ヘルパーを web-standard のテンプレートからも出力するようにしています。

  これらのサンプルは `conformance.test.ts` を実行していなかった（`test` が typecheck のみ）ため気付かれていませんでした。生成物を再生成すると `conformance.test.ts` にヘルパー定義が追加されます。

  **2. Next.js + `--enable jarm` の契約テストが、生成 OP が返さない JARM 応答を固定していた**

  Next.js の consent は Server Action（`consent/actions.ts`）として動き、Route Handler とは別バンドルになるため署名鍵プロバイダの別インスタンスを持ちます。ここで署名した応答 JWT は検証できないため、Server Action は平文クエリ応答のままにしてあります（既知の制限）。

  ところがフレームワーク非依存の `routes/consent.ts` には JARM 分岐が入っており、契約テストはそちら経由で `/consent` を叩いていました。その結果、**契約テストは「ログイン・同意を挟むと署名付き JWT が返る」ことを緑で主張する一方、実際に配備される Next.js provider は平文クエリを返す**という食い違いが起きていました。

  Next.js ターゲットでは `routes/consent.ts` からも JARM 分岐を外し、生成される契約テストが平文クエリ応答を固定するようにしました。`prompt=none` と SSO 再利用（authorize ルート内で完結し、Route Handler として動く経路）は従来どおり署名付き JWT を返し、契約テストもそれを固定します。

  移行上の注意:

  - `--enable jarm` を付けない生成物は、`conformance.test.ts` へのヘルパー追加（不具合 1 の修正）を除いて現行と同一です
  - hono / express / fastify / web-standard の JARM 挙動と契約テストは変わりません
  - Next.js で `--enable jarm` を使っている場合、生成される `routes/consent.ts` から JARM 分岐が消えます。これは Server Action 側の実挙動に合わせた修正で、配備される provider の応答は変わりません

## 0.1.1

### Patch Changes

- b5ef236: Update project branding, repository metadata, and generated storage namespaces to maronn-openid-connect while preserving the maronn-oidc CLI command.

## 0.1.0

### Minor Changes

- ddd8a34: 認可トランザクションを User-Agent に Cookie で束縛する opt-in 機能を追加する（`--enable transaction-binding`）

  OIDC Core 1.0 §3.1.2.3 / §3.1.2.4 は「認可リクエストを送ってきた User-Agent の End-User」を
  認証し、その End-User から同意を得ることを前提とするが、同一性の保証手段は実装責務としている。
  これまで生成 OP は `transaction_id`（URL を流れる値）だけで login / consent を進行できたため、
  その値が漏れた場合に第三者が同意画面から CSRF トークンを取得してフローを完了させられた。
  攻撃者が自分のクライアントで開始したトランザクションへ被害者を誘導すれば、被害者 identity の
  認可コードを攻撃者のクライアントへ届かせることもできた（RP 側の `state` 検証では防げない）。

  core:

  - `AuthTransaction.bindingHash`（任意）を追加
  - `computeTransactionBindingHash()` / `validateTransactionBinding()` を追加。比較は
    `timingSafeEqual` を使い、生の秘密値ではなく SHA-256 ハッシュのみを保存する
  - `AuthTransactionErrorCode.InvalidTransactionBinding`（HTTP 400）を追加
  - `createAuthTransaction()` の第 3 引数がオプションオブジェクト
    （`{ ttlMs?, bindingHash? }`）を受け取れるようになった。数値 TTL を渡す既存の呼び出しは
    そのまま動作する

  cli（hono / express / fastify / nextjs のすべてに適用）:

  - **`--enable transaction-binding` で有効化する opt-in 機能**として追加した。stable / 実装は
    core 側だが、`AVAILABLE_FEATURES`（既定 ON）でも `EXPERIMENTAL_FEATURES` でもない第 3 の
    カテゴリ `OPTIONAL_FEATURES` を新設し、そこに置いている。既定を OFF にしたのは、
    この束縛を要求する OIDC Core / OAuth 2.1 の条文が無く、既定生成物は「仕様そのもの」に
    保ちたいため。加えて有効時は Cookie の持ち回りが要るので、curl で `/authorize` →
    `/login` と手で辿る検証フローが 400 で止まってしまう
  - 有効時: 認可エンドポイントが CSPRNG 由来の秘密値を HttpOnly / Secure / SameSite=Lax な
    `oidc_txn_<transaction_id>` Cookie で発行する。Cookie 名をトランザクションごとに分けるため、
    複数タブでの同時フローが壊れない
  - GET / POST の `/login`・`/consent` が、CSRF トークンを HTML に出す前・検証する前に束縛を
    検証する。不一致・欠落時はクライアントへリダイレクトせず OP 自身の 400 エラーページで止める
  - 完了・拒否時に該当トランザクションの Cookie を破棄する
  - 無効時（既定）: 束縛関連のコードは 1 行も生成されない。生成される `conformance.test.ts` は
    「Cookie を一切送らずにフロー全体を完走できる」ことを契約として固定するため、将来これが
    無条件で有効化されると失敗する
  - 有効時: 生成される `conformance.test.ts` に束縛の契約テストを追加した

## 0.2.0

### Minor Changes

- 14ac754: 発行するアクセストークンに `jti` を付与し、同一秒の再発行がバイト同一トークンになる問題を修正した。

  RS256（RSASSA-PKCS1-v1_5, RFC 8017 §8.2）は決定的な署名方式のため、`buildAccessTokenPayload` の
  出力に発行ごとの可変要素が無いと、`(iss, sub, aud, scope, client_id)` が同じ 2 回の発行が同じ
  壁時計秒に落ちたときにアクセストークン文字列がバイト単位で一致していた。生成 OP は
  アクセストークン文字列をキーにしてメタデータを保存するため、後の発行が先のレコードを
  黙って上書きし、次の実害が出ていた。

  - 先の grant に対する `grantId` 単位の失効（認可コード再利用検知・同意撤回・リフレッシュ
    トークンファミリー失効。OAuth 2.1 §4.1.2 / RFC 9700 §4.13）が対象トークンに届かない
  - refresh 経路の `claims: undefined` が authorization_code 経路で保存済みの `claims` を
    上書きし、UserInfo が無言で縮退する
  - rotation 後のアクセストークンが初回と同一値になり、初回トークンの漏洩をリフレッシュで
    断ち切れない

  Opaque 形式（`accessTokenFormat: 'opaque'`）は元から 256bit の乱数なので影響を受けない。

  ### @maronn-openid-connect/core

  - `AccessTokenPayload` に `jti?: string` を追加した（RFC 9068 §2.2 の REQUIRED クレーム）
  - `AccessTokenPayloadInput` に `jti?: string` を追加し、`buildAccessTokenPayload` は未指定なら
    128bit の CSPRNG 値を生成するようにした。既存の識別子を再利用したい場合のみ明示的に渡す
  - `AccessTokenIssuer.issue()` の JSDoc に「戻り値は発行ごとに一意でなければならない」という
    契約を明記した。独自 issuer に差し替える利用者向けの前提提示

  ### @maronn-openid-connect/cli

  - 生成される token route が、core が発行した `jti` をアクセストークンのメタデータとして
    保存するようにした。イントロスペクション（RFC 7662 §2.2）が `jti` を返せるようになる。
    Experimental の token-exchange を有効化した場合の交換後トークンも同様
  - 生成される `conformance.test.ts` に不変条件を追加した: rotation 後のアクセストークンが
    初回と異なること、rotation 後の ID Token が `iss` / `sub` / `aud` / `auth_time` を保持し
    `azp` を増やさないこと、同一秒に発行した 2 つの grant が互いの失効に巻き込まれないこと、
    イントロスペクションが実トークンの `jti` をエコーすること

  ### 移行上の注意

  - 発行される JWT アクセストークンに `jti` クレームが増える。トークンの claim 集合を
    完全一致で固定しているリソースサーバー側のテストは更新が必要
  - `buildAccessTokenPayload` の戻り値を `toEqual` で固定しているテストも同様に更新が必要
  - 既存の API シグネチャに破壊的変更は無い（`jti` は入力・出力とも optional）

## 0.1.0

### Minor Changes

- 45df806: CLI 生成 OpenID Provider の鍵検証、HTTP method/content-type 契約、view 拡張と HTML escaping、public client revocation、同意取り消し時の grant 失効を強化する。Hono の createApp/applyOidc を同等化し、Node adapter の複数 Set-Cookie を保持する。
- 45df806: CLI に機能トグル（--enable / --disable）を追加。pkce / refresh-token / introspection / revocation / request-object をデフォルトの全部入り構成から機能単位で増減して生成できるようにし、生成される conformance.test.ts も選択構成に合わせて無効挙動を契約テストとして固定するようにした。

  core は各エンドポイントの処理を機能単位のステップ関数として公開し、CLI 生成コードも合成関数ではなく各ステップを直接呼び出す形にした。

  - 認可リクエスト検証: クライアント解決 / redirect URI / Request Object / response_type / scope / PKCE / prompt / display / max_age / claims
  - `prompt=none`: `resolvePromptNoneSession` / `validatePromptNoneIdTokenHint` / `validatePromptNoneConsent`
  - クライアント認証: `extractClientCredentials` / `validateClientAuthMethod` / `verifyClientSecret`
  - トークンリクエスト検証: grant_type サポート / クライアント解決 / 期限 / redirect URI / PKCE / 再利用検知
  - トークンレスポンス生成: `buildAccessTokenPayload` / `computeAtHash` / `resolveAcrAmr` / `buildIdTokenPayload` / `generateIdToken`
  - UserInfo: `resolveUserInfoAccessToken` / `validateUserInfoTokenExpiration` / `validateUserInfoScope` / `validateUserInfoAudience` / `resolveUserInfoClaims` / `applyRequestedClaims`
  - Introspection: `requireIntrospectionToken` / `requireIntrospectionClient` / `resolveIntrospectionToken` / `isIntrospectionTokenActive` / `buildIntrospectionResponse`
  - Revocation: `requireRevocationToken` / `requireRevocationClient` / `resolveRevocationTarget` / `validateRevocationTokenClient` / `revokeResolvedToken` / `revokeGrantAccessTokens`

  既存の validateAuthorizationRequest / validateTokenRequest / grant 別関数 / authenticateClient / checkPromptNone / generateTokenResponse / handleUserInfoRequest / handleIntrospectionRequest / handleRevocationRequest は後方互換の合成 API として維持する。supportedGrantTypes（OP が提供する grant の制限）と requestObject.supported（OIDC Core 1.0 §6.3 の request_not_supported 拒否）オプションも追加した。既定の実行時挙動は従来と互換。

- d3658a2: Experimental 機能として Pushed Authorization Requests (PAR, RFC 9126) を追加しました。

  ### `@maronn-openid-connect/experimental`（初回リリース）

  Experimental 機能をまとめた新規 package です。`@maronn-openid-connect/core` とは独立しており、core がこの package に依存することはありません。機能ごとの subpath export で提供します（`@maronn-openid-connect/experimental/par`）。

  PAR は認可リクエストのパラメータ一式をバックチャネルで事前に預け、短命な `request_uri`（`urn:ietf:params:oauth:request_uri:<参照値>`）を引き換えに受け取る仕組みです。エンドポイント処理（`handlePushedAuthorizationRequest` と各ステップ関数）、認可エンドポイント前段の参照解決（`resolvePushedRequestUri`）、PAR 強制モード用ガード（`assertPushedRequestUsed`）、ストア契約（`PushedAuthorizationRequestStore`）を公開します。

  ### `@maronn-openid-connect/cli`

  `--enable par` を追加しました。**デフォルトでは無効**で、明示的に指定したときだけ PAR 関連のコード（`routes/par.ts`・authorize 前段フック・in-memory ストア・discovery メタデータ・conformance 契約テスト）が生成されます。`--enable par` を指定しない場合の生成結果は従来とバイト単位で同一です。

  ```bash
  maronn-oidc generate hono --enable par
  pnpm add @maronn-openid-connect/experimental
  ```

  ### 注意

  - **Experimental 機能の API は安定していません。** 関数名・引数・設定値・生成コードの構造はマイナーリリースでも破壊的に変更されることがあります。利用する場合は `@maronn-openid-connect/experimental` のバージョンを固定してください
  - 生成される in-memory ストアは検証用です。本番相当の構成では `save` / `consume`（atomic な取得＋削除）を満たす永続ストアへ差し替えてください
  - PAR + Request Object（JAR）の併用、クライアント単位の `require_pushed_authorization_requests`、レート制限・リクエストサイズ上限（413 / 429）は非対応です

  ### 移行上の注意

  既存利用者に必要な対応はありません。`--enable par` を指定しない限り生成結果・依存関係・案内文言は変わらず、`@maronn-openid-connect/core` にも変更はありません。

- d4dac9b: Experimental 機能として OAuth 2.0 Token Exchange (RFC 8693) を追加しました。

  ### `@maronn-openid-connect/experimental`

  トークンエンドポイントの `urn:ietf:params:oauth:grant-type:token-exchange` grant を処理する `@maronn-openid-connect/experimental/token-exchange` を追加しました（既存の `./par` と並ぶ subpath export で、機能間でコードは共有しません）。

  手元のアクセストークン（`subject_token`）を、scope を縮小し audience を差し替えた新しいアクセストークンへ交換できます。交換で権限は単調に狭まります（scope は部分集合・audience は許可リスト内・有効期限は subject_token の残存期間以下・`sub` は変更不可）。

  合成関数 `processTokenExchangeRequest` と、その構成要素であるステップ関数（`authorizeTokenExchangeClient` / `parseTokenExchangeParams` / `resolveSubjectToken` / `validateExchangeScope` / `resolveExchangeTarget` / `computeExchangedTokenLifetime` / `buildTokenExchangeResponse`）、エラー型 `TokenExchangeError`（RFC 8693 §2.2.2 の `invalid_target` を含む）を公開します。トークンの発行と保存はこの package では行わず、core の既存部品（`buildAccessTokenAudience` / `buildAccessTokenPayload` / `AccessTokenIssuer`）と組み合わせて使います。

  初期スコープは **impersonation 型の交換**（`actor_token` なし）に限定します。

  ### `@maronn-openid-connect/cli`

  `--enable token-exchange` を追加しました。**デフォルトでは無効**で、明示的に指定したときだけ交換関連のコード（トークンルートの grant 分岐・`tokenExchangeConfig`・`TokenExchangeError` の catch 分岐・discovery の `grant_types_supported`・サンプルクライアントの `grantTypes`・conformance 契約テスト）が生成されます。新しいエンドポイントは増えず、既存のトークンエンドポイントに分岐が 1 つ加わるだけです。

  ```bash
  maronn-oidc generate hono --enable token-exchange
  pnpm add @maronn-openid-connect/experimental
  ```

  `--enable par` と併用でき、両方指定してもインストール案内に `@maronn-openid-connect/experimental` が重複することはありません。

  ### 注意

  - **Experimental 機能の API は安定していません。** 関数名・引数・設定値・生成コードの構造はマイナーリリースでも破壊的に変更されることがあります。利用する場合は `@maronn-openid-connect/experimental` のバージョンを固定してください
  - 生成直後の `tokenExchangeConfig.allowedTargets` は**空**です（安全側デフォルト）。`audience` / `resource` を指定する交換はすべて `invalid_target` になるので、下流サービスの識別子を明示的に追加してください。scope 縮小・期限短縮のみの交換は空のままでも成立します
  - 交換は **confidential client 限定**です。public client は交換 URN を登録していても `unauthorized_client` で拒否されます（RFC 8693 §2.1 の「クライアント認証を省くと窃取トークンを STS 経由で増幅できる」という注記に対する設計判断）
  - 無効な `subject_token` は RFC 8693 §2.2.2 に従い **`invalid_request`** で拒否されます（`invalid_grant` ではありません）。失敗の種別は `error_description` からも区別できません（存在確認オラクルの防止）
  - delegation（`actor_token` / `act` / `may_act` claim）、`audience` / `resource` の複数指定、access token 以外の `subject_token_type` / `requested_token_type`、外部 IdP 発行トークンの受け入れ、交換時の ID Token / refresh token 発行は非対応です
  - 認可時の `claims` パラメータ（OIDC Core 1.0 §5.5）は交換後トークンへ継承されません。交換後トークンで UserInfo を呼ぶと scope ベースのクレームのみが返ります

  ### 移行上の注意

  既存利用者に必要な対応はありません。`--enable token-exchange` を指定しない限り生成結果・依存関係・案内文言は変わらず（バイト単位で同一）、`@maronn-openid-connect/core` にも変更はありません。

### Patch Changes

- 95c9efe: `@maronn-openid-connect/experimental` の `@maronn-openid-connect/core` 参照を `dependencies` から `peerDependencies`（`>=0.1.0 <1.0.0`）へ移した。experimental は core の `AuthorizationError` / `TokenError` を `instanceof` で判定し、resolver / store を CLI 生成コードと受け渡しするため、アプリ内の core インスタンスが 1 つである必要がある。`dependencies` のままだと利用者の core とバージョンがずれたときに core が二重インストールされ、`instanceof` 判定が静かに false になって、本来 `invalid_request` を返す場面が 500 になり得た。バージョン番号の一致は要求しない（experimental は core より速く publish される想定）。

  あわせて次を修正した。

  - `packages/experimental` の publish 対象に LICENSE が含まれていなかったため追加
  - 3 パッケージの `exports` を TypeScript の推奨どおり `types` 条件を先頭へ移動
  - `packages/experimental` の `main` / `types` がビルドされない `dist/index.js` を指していたため削除（公開は `./par` の subpath export のみ）
  - core の minor / major リリース時に experimental も同時にリリースすることを CI で強制する `pnpm run test:release-contract` を追加

- 61cb185: Next.js 生成コードの SQLite ストレージバックエンドに `PRAGMA busy_timeout` を設定し、`next build` のページデータ収集など複数プロセスが同一ファイルへ同時アクセスした際に `SQLITE_BUSY`（database is locked）で即座に失敗せず待機できるようにした。

## 0.1.1

### Patch Changes

- 9eadae8: sample version up

## 0.1.0

### Minor Changes

- 70035b4: Make the login / consent UI injectable and generate native React pages for Next.js.

  - All frameworks: the generated provider now accepts a `views?: Partial<Views>`
    option (`createApp` / `applyOidc`) so you can inject your own login / consent /
    error UI from outside instead of editing `views.ts`. The default views remain
    the default. `views.ts` now exports `defaultViews` and a `createViews()` helper.
  - Next.js: login and consent are generated as real App Router `page.tsx` React
    Server Components backed by Server Actions (`actions.ts`) instead of HTML-string
    Route Handlers, so the generated code can leverage JSX, components and the rest
    of the React/Next.js ecosystem.

### Patch Changes

- d63778f: Trusted Package と Changelog によるライブラリ発行
