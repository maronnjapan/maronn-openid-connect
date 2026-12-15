# ログアウトの通知に備えて、セッションの識別子とログインしたクライアントを記録する

OIDF の Front-Channel Logout と Back-Channel Logout の認定に向けた最初の段として、ログアウトの通知が使う二つの情報を OP に持たせる。

- ID Token の `sid`。どのブラウザのセッションで発行したかを RP に伝え、ログアウトの通知で同じ値を送る（Front-Channel Logout §3、Back-Channel Logout §2.1）
- ブラウザのセッションごとの、ログインしたクライアントの記録。セッションを終えるときに、通知する先として読み出す（Back-Channel Logout §2.3）

どちらも、機能が `session.identifiesSessions` を宣言しているときだけ働く。
この PR ではまだどの機能も宣言しないので、ID Token の中身もストアに書くものも、これまでと変わらない。
ログアウトの機能（通知を送る機能）と、機能がセッションの終わりを受け取る `session.ended` の呼び出し元は、後の PR で足す。
Session Management（check_session_iframe、`session_state`）は、まだ人と合意していないので、ここでは何も実装しない。

## createProviderStores <!-- hono:oidc-provider/db/kv/stores.ts#createProviderStores -->

<!-- 自動要約: `BrowserSessionStorage.addClient`、`BrowserSessionStorage.listClients`、`BrowserSessionStorage.delete` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: hono:authorize, hono:consent, hono:login, hono:login-google, hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ブラウザのセッションのストアに、ログインしたクライアントを記録する `addClient` と、読み出す `listClients` を足した。
KV では、セッションごとに一つのキーへクライアント ID の JSON 配列を置き、読んでから書き戻す。同じクライアントは二度加えない。
セッションのキーと同じく有効期間を付けず、`delete` でセッションと一緒に消す。

同じブラウザが同じ瞬間に二つのクライアントへログインすると、一方の記録が失われることがある（同意の `recordGrant()` と同じ書き方である）。失われたクライアントには、セッションを終えたときに通知が届かない。
`delete` はセッションを先に消すので、記録の削除だけが失敗しても、セッションはもう使えない。

## createProviderStores <!-- hono:oidc-provider/db/memory/stores.ts#createProviderStores -->

<!-- 自動要約: `BrowserSessionStorage.addClient`、`BrowserSessionStorage.listClients`、`BrowserSessionStorage.delete` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: hono:authorize, hono:consent, hono:login, hono:login-google, hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ブラウザのセッションのストアに、ログインしたクライアントを記録する `addClient` と、読み出す `listClients` を足した。
メモリーでは、セッションごとの `Set` に加えた順で持つ。`delete` はセッションと記録の両方を消す。

## createProviderStores <!-- hono:oidc-provider/db/sql/stores.ts#createProviderStores -->

<!-- 自動要約: `BrowserSessionStorage.addClient`、`BrowserSessionStorage.listClients`、`BrowserSessionStorage.delete` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: hono:authorize, hono:consent, hono:login, hono:login-google, hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ブラウザのセッションのストアに、ログインしたクライアントを記録する `addClient` と、読み出す `listClients` を足した。
記録は新しい表 `browser_session_clients` に置く。主キーが `(session_id, client_id)` なので、同じクライアントは二度入らない（`ON CONFLICT DO NOTHING`）。
加えた順で返すために、セッションごとの連番 `seq` を `INSERT ... SELECT` で求めて入れ、`listClients` は `seq` の順に読む。
PostgreSQL ではプレースホルダーの型を `SELECT` の列から決められないので、`CAST(? AS TEXT)` で型を付けた。

すでに表を作った DB には `browser_session_clients` が無い。`schema.sql` をもう一度流すと、この表だけが作られる（`CREATE TABLE IF NOT EXISTS`）。
SQLite（`node:sqlite`）で、順と重複の扱いを確かめた。PostgreSQL では、この文をまだ実行していない。

## issueAuthorizationCodeResponse <!-- hono:oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse -->

<!-- 自動要約: `await recordLoggedInClient()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: hono:authorize -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

認可コードを発行するときに、そのブラウザのセッションにクライアントを記録する（`recordLoggedInClient()`）。
ログインしたクライアントを記録するのは、ブラウザで認可が成り立つ 4 か所（この関数、同意の記録、Implicit と Hybrid の応答）である。
セッションを識別する機能が無い OP では、何も書かない。

## recordConsentDecision <!-- hono:oidc-provider/endpoints/consent/steps/record-consent.ts#recordConsentDecision -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `await recordLoggedInClient()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

同意を記録した後、ログインの結果を消す前に、そのブラウザのセッションにクライアントを記録する（`recordLoggedInClient()`）。
そのために、受け取る依存に `browserSessionStore` を足した。

## issueIdToken <!-- hono:oidc-provider/endpoints/token/steps/issue-id-token.ts#issueIdToken -->

<!-- 自動要約: 条件 `identifiesSessionsOf(features) && validatedRequest.sessionId !== unde…` を足した / JSDoc を変えた -->
<!-- 届く先: hono:token -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

セッションを識別する機能があり、リクエストからブラウザのセッションの ID が分かるときに、ID Token に `sid` を入れる。
ID が分かるのは、認可コードの交換と、`offline_access` でないリフレッシュトークンでの更新である。
`offline_access` のリフレッシュトークンで出し直す ID Token には `sid` を入れない（台帳の `logout-profiles/session-id/offline-refresh-sid`）。ブラウザのセッションが終わった後も使えるトークンだからである。
`sid` の値は、セッションの ID そのものではなく、そのハッシュである（`sessionIdClaimOf()`）。

## identifiesSessionsOf <!-- hono:oidc-provider/features/feature.ts#identifiesSessionsOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:authorize, hono:consent, hono:token -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

有効な機能のどれかが `session.identifiesSessions` を宣言しているかを返す。
ID Token の `sid` と、ログインしたクライアントの記録は、これが true のときだけ働く。ログアウトの機能を入れていない OP は、これまでと同じ ID Token を返し、記録も書かない。

## issueHybridIdToken <!-- hono:oidc-provider/features/hybrid-flow/tokens.ts#issueHybridIdToken -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / 処理 `const { idTokenSigningKey, code, accessToken, sub…`: `sessionId,` を足した / 条件 `identifiesSessionsOf(features) && sessionId !== undefined` を足した / JSDoc を変えた -->
<!-- 届く先: hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

認可エンドポイントから返す ID Token にも、トークンエンドポイントと同じ条件で `sid` を入れる。
そのために、入力にブラウザのセッションの ID（`sessionId`）を足した。

## issueHybridTokens <!-- hono:oidc-provider/features/hybrid-flow/tokens.ts#issueHybridTokens -->

<!-- 自動要約: 条件 `idTokenSigningKey === undefined`: 引数の `sessionId: session.sessionId,` を足した / `issueHybridIdToken()` の呼び出し: 引数の `sessionId: session.sessionId,` を足した -->
<!-- 届く先: hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログインの結果にあるブラウザのセッションの ID を、`issueHybridIdToken()` に渡すようにした。

## issueImplicitTokens <!-- hono:oidc-provider/features/implicit-flow/tokens.ts#issueImplicitTokens -->

<!-- 自動要約: 条件 `identifiesSessionsOf(features) && session.sessionId !== undefined` を足した / JSDoc を変えた -->
<!-- 届く先: hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

認可エンドポイントから返す ID Token にも、トークンエンドポイントと同じ条件で `sid` を入れる。
そのために、入力の `session` にブラウザのセッションの ID（`sessionId`、省略できる）を足した。

## recordLoggedInClient <!-- hono:oidc-provider/logged-in-clients.ts#recordLoggedInClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:authorize, hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ブラウザのセッションにクライアントを記録する関数で、記録する 4 か所から呼ぶ。
セッションの ID が無いとき（ブラウザを通らない発行）と、セッションを識別する機能が無いときは何もしない。この判定を 4 か所に書かずに、ここにまとめた。

## sessionIdClaimOf <!-- hono:oidc-provider/session.ts#sessionIdClaimOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:consent, hono:token -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ブラウザのセッションの ID から、ID Token とログアウトの通知に入れる `sid` の値を求める。
値は `"sid:" + セッションの ID` の SHA-256 を base64url にしたものである（台帳の `logout-profiles/session-id/sid-derivation`）。
セッションの ID はクッキーの値で、持っている人がログイン済みとして扱われる。ID Token は RP に渡り、Implicit と Hybrid では URL のフラグメントも通るので、そのまま入れると、セッションを乗っ取れる値が漏れる。
同じ ID からは同じ値が求まるので、ログアウトのときに、保存した値を持たずに同じ `sid` を送れる。`sid:` を前に付けたのは、ほかの用途で同じ ID をハッシュした値と重ならないようにするためである。

## createProviderStores <!-- nextjs:app/_oidc-provider/db/kv/stores.ts#createProviderStores -->

<!-- 自動要約: `BrowserSessionStorage.addClient`、`BrowserSessionStorage.listClients`、`BrowserSessionStorage.delete` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize, nextjs:consent, nextjs:login, nextjs:login-google, nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## createProviderStores <!-- nextjs:app/_oidc-provider/db/memory/stores.ts#createProviderStores -->

<!-- 自動要約: `BrowserSessionStorage.addClient`、`BrowserSessionStorage.listClients`、`BrowserSessionStorage.delete` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize, nextjs:consent, nextjs:login, nextjs:login-google, nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## createProviderStores <!-- nextjs:app/_oidc-provider/db/sql/stores.ts#createProviderStores -->

<!-- 自動要約: `BrowserSessionStorage.addClient`、`BrowserSessionStorage.listClients`、`BrowserSessionStorage.delete` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize, nextjs:consent, nextjs:login, nextjs:login-google, nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## issueAuthorizationCodeResponse <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse -->

<!-- 自動要約: `await recordLoggedInClient()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（33）: should let the authorization endpoint use the request_uri once / should redirect with the code and store it with the request and the session / should carry the confirmation of a transaction bound to a key into the stored code / should hand the session resolver the Cookie header of the request for SSO / should hand the session resolver the Cookie header of the request for prompt=none / should hand the session resolver a null cookie for a request without a Cookie header / should post login_required when only the request object asks for form_post / should answer in the JARM response JWT when only the request object asks for query.jwt / should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for / should show the name, logo and policy links of a registered client on the login and consent pages ほか 23。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、セッションを識別する機能が無い OP では期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`endpoints/authorize/steps/issue-authorization-code.test.ts`）が確かめている。

## recordConsentDecision <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/record-consent.ts#recordConsentDecision -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `await recordLoggedInClient()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: nextjs:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト: なし。テストを足すか、テストを足さない理由を次の行に書く -->
テストを変えない理由: Next.js のツリーには、この関数のテストを置いていない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`endpoints/consent/steps/record-consent.test.ts`）が確かめている。

## issueIdToken <!-- nextjs:app/_oidc-provider/endpoints/token/steps/issue-id-token.ts#issueIdToken -->

<!-- 自動要約: 条件 `identifiesSessionsOf(features) && validatedRequest.sessionId !== unde…` を足した / JSDoc を変えた -->
<!-- 届く先: nextjs:token -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（96）: should allow the request headers the features name on the endpoints clients call directly / should issue a Bearer access token whose cnf is the x5t#S256 of the certificate of the request / should reject a request without a client certificate as invalid_request / should reject a request with a DPoP proof as invalid_request / should leave a Workload Authorization Grant sent without a certificate to its block, which issues an unbound token for the Agent / should store the refresh token it issues with the cnf x5t#S256 of the certificate of the request / should refresh with the same certificate, and bind the access token and the rotated refresh token to it / should reject a refresh %s as invalid_grant, and leave the refresh token unused / should store the refresh token it issues without a cnf / should refresh with another certificate, and bind the access token to that certificate ほか 86。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、セッションを識別する機能が無い OP では期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`endpoints/token/steps/issue-id-token.test.ts`）が確かめている。

## identifiesSessionsOf <!-- nextjs:app/_oidc-provider/features/feature.ts#identifiesSessionsOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize, nextjs:consent, nextjs:token -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## issueHybridIdToken <!-- nextjs:app/_oidc-provider/features/hybrid-flow/tokens.ts#issueHybridIdToken -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / 処理 `const { idTokenSigningKey, code, accessToken, sub…`: `sessionId,` を足した / 条件 `identifiesSessionsOf(features) && sessionId !== undefined` を足した / JSDoc を変えた -->
<!-- 届く先: nextjs:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト: なし。テストを足すか、テストを足さない理由を次の行に書く -->
テストを変えない理由: Next.js のツリーには、この関数のテストを置いていない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/hybrid-flow/tokens.test.ts`）が確かめている。

## issueHybridTokens <!-- nextjs:app/_oidc-provider/features/hybrid-flow/tokens.ts#issueHybridTokens -->

<!-- 自動要約: 条件 `idTokenSigningKey === undefined`: 引数の `sessionId: session.sessionId,` を足した / `issueHybridIdToken()` の呼び出し: 引数の `sessionId: session.sessionId,` を足した -->
<!-- 届く先: nextjs:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト: なし。テストを足すか、テストを足さない理由を次の行に書く -->
テストを変えない理由: Next.js のツリーには、この関数のテストを置いていない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/hybrid-flow/tokens.test.ts`）が確かめている。

## issueImplicitTokens <!-- nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#issueImplicitTokens -->

<!-- 自動要約: 条件 `identifiesSessionsOf(features) && session.sessionId !== undefined` を足した / JSDoc を変えた -->
<!-- 届く先: nextjs:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト: なし。テストを足すか、テストを足さない理由を次の行に書く -->
テストを変えない理由: Next.js のツリーには、この関数のテストを置いていない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/implicit-flow/tokens.test.ts`）が確かめている。

## recordLoggedInClient <!-- nextjs:app/_oidc-provider/logged-in-clients.ts#recordLoggedInClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize, nextjs:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（33）: should let the authorization endpoint use the request_uri once / should redirect with the code and store it with the request and the session / should carry the confirmation of a transaction bound to a key into the stored code / should hand the session resolver the Cookie header of the request for SSO / should hand the session resolver the Cookie header of the request for prompt=none / should hand the session resolver a null cookie for a request without a Cookie header / should post login_required when only the request object asks for form_post / should answer in the JARM response JWT when only the request object asks for query.jwt / should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for / should show the name, logo and policy links of a registered client on the login and consent pages ほか 23。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、セッションを識別する機能が無い OP では期待が変わらないので書き換えない。関数の振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`logged-in-clients.test.ts`）が確かめている。

## sessionIdClaimOf <!-- nextjs:app/_oidc-provider/session.ts#sessionIdClaimOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent, nextjs:token -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（96）: should allow the request headers the features name on the endpoints clients call directly / should issue a Bearer access token whose cnf is the x5t#S256 of the certificate of the request / should reject a request without a client certificate as invalid_request / should reject a request with a DPoP proof as invalid_request / should leave a Workload Authorization Grant sent without a certificate to its block, which issues an unbound token for the Agent / should store the refresh token it issues with the cnf x5t#S256 of the certificate of the request / should refresh with the same certificate, and bind the access token and the rotated refresh token to it / should reject a refresh %s as invalid_grant, and leave the refresh token unused / should store the refresh token it issues without a cnf / should refresh with another certificate, and bind the access token to that certificate ほか 86。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、セッションを識別する機能が無い OP では呼ばれないので書き換えない。関数の振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`session.test.ts`）が確かめている。

## createEmptyDatabase <!-- hono:oidc-provider/db/memory/database.ts#createEmptyDatabase -->

<!-- 自動要約: `return { transactions, codes, accessTokens, refre…`: `browserSessionClients: new Map(),` を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログインしたクライアントの記録の置き場 `browserSessionClients` を足した。
`packages/live-op` が保存したスナップショットには、この置き場が無い。ビルドが変わると保存したスナップショットは使わずに作り直すので、そのまま動く。

## sessionEndedOf <!-- hono:oidc-provider/features/feature.ts#sessionEndedOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

機能の `session.ended` を、機能の順に一つずつ呼び、返したクッキーと Front-Channel Logout の URI をつなげて返す。どれかが失敗すると、その失敗を外へ投げる。
ログアウトのエンドポイントがセッションを終えるときに呼ぶためのもので、呼び出し元は後の PR で足す。

## createEmptyDatabase <!-- nextjs:app/_oidc-provider/db/memory/database.ts#createEmptyDatabase -->

<!-- 自動要約: `return { transactions, codes, accessTokens, refre…`: `browserSessionClients: new Map(),` を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## sessionEndedOf <!-- nextjs:app/_oidc-provider/features/feature.ts#sessionEndedOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。
