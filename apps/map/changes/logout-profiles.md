# ログアウトの4つの認定に向けて、ログアウトを RP に知らせる機能を足す

OIDF のログアウトの認定（RP-Initiated OP、Session OP、Front-Channel OP、Back-Channel OP）に向けて、RP-Initiated Logout の機能を変え、ログアウトを RP に知らせる三つの機能（`backchannel-logout`、`frontchannel-logout`、`session-management`）を足す。

まず、Front-Channel Logout と Back-Channel Logout の通知が使う二つの情報を OP に持たせる。

- ID Token の `sid`。どのブラウザのセッションで発行したかを RP に伝え、ログアウトの通知で同じ値を送る（Front-Channel Logout §3、Back-Channel Logout §2.1）
- ブラウザのセッションごとの、ログインしたクライアントの記録。セッションを終えるときに、通知する先として読み出す（Front-Channel Logout §3、Back-Channel Logout §2.3）

どちらも、機能が `session.identifiesSessions` を宣言しているときだけ働く。
この PR では、後で述べる backchannel-logout と frontchannel-logout の機能が宣言する。
CLI はこの二つの機能を既定では生成しないので、どちらも有効にしない OP では、ID Token の中身もストアに書くものも、これまでと変わらない。

RP-Initiated Logout の機能も、認定に向けて三つ変える。

- `post_logout_redirect_uris` を、設定の登録簿（`rpInitiatedLogoutConfig` と `OIDC_POST_LOGOUT_REDIRECT_URIS_JSON`）ではなく、クライアントのメタデータから読む。`POST /register` でも登録できる（RP-Initiated Logout 1.0 §3.1）
- 送られた `post_logout_redirect_uri` が登録値と一致しないときは、有効なヒントがあっても確認画面を出し、承認の後は完了画面を出す（§3、§4）
- ログアウトのエンドポイントがセッションを終えるときに、機能の `session.ended` を呼ぶ（`endBrowserSession()`）。機能がフロントチャネルのログアウトの URI を返したときは、302 や完了画面の代わりに、その URI を iframe で開く画面を返す

Back-Channel Logout 1.0 の機能 `backchannel-logout` を、拡張機能として足す。rp-initiated-logout の機能が要る。

- ログアウトのエンドポイントがブラウザのセッションを終えると、そのセッションでログインしたクライアントのうち `backchannel_logout_uri` を登録したものへ、ログアウトトークンを並べて POST する（§2.5）。失敗はログに書くだけで、ログアウトは続ける
- ログアウトトークンは、そのクライアントの ID トークンと同じ鍵で署名し、`sub` と `sid` を両方入れる（§2.4）
- discovery に `backchannel_logout_supported` と `backchannel_logout_session_supported` を出し、`claims_supported` に `sid` を足す
- `POST /register` で `backchannel_logout_uri` と `backchannel_logout_session_required` を登録できる（§2.2）

Front-Channel Logout 1.0 の機能 `frontchannel-logout` を、拡張機能として足す。rp-initiated-logout の機能が要る。

- ログアウトのエンドポイントがブラウザのセッションを終えると、そのセッションでログインしたクライアントのうち `frontchannel_logout_uri` を登録したものの URI を、`iss` と `sid` を付けて `session.ended` から返す（§2、§3）。ログアウトのエンドポイントは、その URI を見えない iframe で開く画面を返す
- discovery に `frontchannel_logout_supported` と `frontchannel_logout_session_supported` を出し、`claims_supported` に `sid` を足す
- `POST /register` で `frontchannel_logout_uri` と `frontchannel_logout_session_required` を登録できる（§2）

Session Management 1.0 の機能 `session-management` を、拡張機能として足す。rp-initiated-logout の機能が要る。

- ブラウザのセッションの成功の認可レスポンス（認可コード、Implicit、Hybrid のどれでも、どのレスポンスモードでも）に `session_state` を付け、ブラウザ状態の Cookie（`oidc_browser_state`）を置く（§2）。エラーの応答には付けない
- RP が埋め込む check_session_iframe（`GET /session/check`）と、そのスクリプトがメッセージの送り主のオリジンを尋ねる `GET /session/check/origin` を足す（§3.2）
- ログアウトのエンドポイントがセッションを終えると、ブラウザ状態の Cookie を新しい乱数の値で上書きする。iframe は終えたセッションの `session_state` に `changed` を返す
- discovery に `check_session_iframe` を出す（§3.3）

機能が成功の応答に足すものは、新しいフック `session.authorizationResponse` で受け取る。base は、成功の応答を組み立てる場所で `sessionResponseExtrasOf()` からフックを読み、パラメーターをレスポンスモードで符号化する前に足し、Cookie を HTTP の応答に付ける。

ログアウトの 4 つの機能は、`rp-initiated-logout` も含めて、処理をすべて生成する各機能のディレクトリ（Hono は `features/<機能名>/`、Next.js は `_oidc-provider/features/<機能名>/`）に置き、`@maronn-openid-connect/experimental` を使わない（台帳のケース `cli-features/feature-placement` の案 A で合意した）。PR #314 で PAR などを移したときと同じ形である。
CLI の registry では、4 つの項目を `tier: 'extension'`、`packages: []` にした。どれも既定では生成せず、`--enable` で選んだときだけ生成する。前提の機能（`requires`）は変えていない。

experimental に置いていた純粋な関数は、名前も処理も変えずに次のファイルへ移した。Hono と Next.js に同じ内容のファイルを置き、テストも一緒に移した。

- `rp-initiated-logout/end-session-request.ts`：`parseEndSessionRequest()`、`extractIdTokenHintAudience()` と、その中で使う `nonEmpty()`、`parseBase64UrlJson()`。main の `experimental:rp-initiated-logout/request.ts` から移した。機能にはリクエストを読む別の `request.ts` があるので、ファイルの名前を変えた
- `rp-initiated-logout/decision.ts`：`decideLogoutFlow()`。main の `experimental:rp-initiated-logout/decision.ts` から移した
- `rp-initiated-logout/redirect.ts`：`resolvePostLogoutRedirect()`。main の `experimental:rp-initiated-logout/redirect.ts` から移した
- `backchannel-logout/logout-token-claims.ts`：`buildLogoutTokenClaims()` と、定数 `LOGOUT_TOKEN_TYPE`、`BACKCHANNEL_LOGOUT_EVENT`
- `backchannel-logout/logout-request.ts`：`buildLogoutRequestBody()`、`isSuccessfulLogoutResponse()`。機能にはログアウトトークンを署名する `logout-token.ts` があるので、experimental の `logout-token.ts` を claim と送信の二つのファイルに分けた
- `frontchannel-logout/logout-uri.ts`：`buildFrontChannelLogoutUri()`、`isRegistrableFrontChannelLogoutUri()`
- `session-management/session-state.ts`：`computeSessionState()`、`originOf()`

移した関数を呼ぶ雛形の関数（`processEndSessionRequest()`、`signLogoutToken()`、`sendLogoutRequest()`、`frontchannelLogoutUrisOf()`、`registerFrontchannelLogoutMetadata()`、`sessionStateResponseOf()`、`checkMessageOrigin()`）は、import の行と、experimental のパッケージを名指していたコメントだけを変えた。OP の振る舞いは変わらない。
地図は、root（`experimental`、`hono`、`nextjs`）をまたいだ関数を、移した関数として扱わない。そのため、移した関数は雛形に足した関数として出て、main の `experimental:rp-initiated-logout/` にあった関数は消した関数として出る。

## createProviderStores <!-- hono:oidc-provider/db/kv/stores.ts#createProviderStores -->

<!-- 自動要約: `BrowserSessionStorage.addClient`、`BrowserSessionStorage.listClients`、`BrowserSessionStorage.delete` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: hono:authorize, hono:consent, hono:login, hono:login-google, hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ブラウザのセッションのストアに、ログインしたクライアントを記録する `addClient` と、読み出す `listClients` を足した。
KV では、セッションごとに一つのキーへクライアント ID の JSON 配列を置き、読んでから書き戻す。同じクライアントは二度加えない。
セッションのキーと同じく有効期間を付けず、`delete` でセッションと一緒に消す。

同じブラウザが同じ瞬間に二つのクライアントへログインすると、一方の記録が失われることがある（同意の `recordGrant()` と同じ書き方である）。失われたクライアントには、セッションを終えたときに通知が届かない。
`delete` はセッションを先に消す。記録の削除だけが失敗したときは、セッションはもう使えないが、エラーは呼び出し元へ投げられ、そのリクエストは失敗する。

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
記録は新しい表 `browser_session_clients`（`session_id` と `client_id` の 2 列）に置く。主キーが `(session_id, client_id)` なので、同じクライアントは二度入らない（`ON CONFLICT DO NOTHING`）。
`listClients` は `client_id` の順に返す。記録した順は持たない。Back-Channel Logout の通知は並べて送り、Front-Channel Logout の iframe も順を問わないので、どの仕様も順を求めない。
加えた順を残す連番の列を一度は持たせたが、同じ瞬間の二つの記録が同じ番号になって順は保てず、`INSERT ... SELECT` の文を PostgreSQL で確かめられなかったので、設計どおりの 2 列に戻した。`INSERT ... VALUES ... ON CONFLICT DO NOTHING` は、同意の `consent_grants` と同じ形の文である。

`delete` は `browser_sessions` の行を消してから、この表の行を消す。
すでに表を作った DB には `browser_session_clients` が無く、`delete` の二つ目の文が失敗する。`delete` はログアウトと `prompt=login`（`select_account`）のログインで呼ばれるので、ログアウトの機能を入れていない OP でも、そのリクエストがエラーになる。
`schema.sql` をもう一度流すと、この表だけが作られる（`CREATE TABLE IF NOT EXISTS`）。そのことを CLI の README とドキュメントの SQL のテーブルの節に書き、changeset にも書いた。

## issueAuthorizationCodeResponse <!-- hono:oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse -->

<!-- 自動要約: `await recordLoggedInClient()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: hono:authorize -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

認可コードを発行するときに、そのブラウザのセッションにクライアントを記録する（`recordLoggedInClient()`）。
セッションを識別する機能が無い OP では、何も書かない。

Implicit と Hybrid のレスポンスタイプのハンドラに任せるときも、ハンドラが返した後で、この関数がクライアントを記録する。ハンドラは発行できないと投げるので、返ったときはクライアントにグラントを渡している。
ハンドラには、ID Token に入れる `sid` を `idTokenSidOf()` で決めて渡す（`AuthorizationResponseInput.sid`）。
はじめはハンドラとトークンの関数が `features/enabled.ts` を読んでいたが、それでは循環が生まれた。ハンドラのモジュールを最初に読み込むと、`enabled.ts` がその機能の `feature.ts` を読み込み、`feature.ts` がまだ定義されていないハンドラを読む。tsx では `Cannot access 'implicitResponseTypeHandler' before initialization` で落ち、Vitest では機能の `authorize.responseTypes` が `[undefined]` になった。
機能のモジュールが `enabled.ts` を読まないようにして、この循環をなくした。後で Session Management の `session_state` を足すときも、ハンドラとそれが読み込むモジュールでは `enabled.ts` を読めない。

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
入れるかどうかと値は `idTokenSidOf()` が決める。認可エンドポイントと同意の ID Token も同じ関数で決めるので、同じセッションの ID Token の `sid` は揃う。
`sid` を入れた後で独自のクレームを加えるところ（コメントの例）があるので、そこで `sid` を上書きしないようにコメントに書いた。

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
そのために、入力に `sid` を足した。値は呼び出し元が `idTokenSidOf()` で決める。
この関数が `features/enabled.ts` を読むと、Hybrid Flow の `feature.ts` を読み込む途中で循環するので、有効な機能の一覧は読まない（`issueAuthorizationCodeResponse` の節）。

## issueHybridTokens <!-- hono:oidc-provider/features/hybrid-flow/tokens.ts#issueHybridTokens -->

<!-- 自動要約: 条件 `idTokenSigningKey === undefined`: 引数の `sessionId: session.sessionId,` を足した / `issueHybridIdToken()` の呼び出し: 引数の `sessionId: session.sessionId,` を足した -->
<!-- 届く先: hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

入力に `sid` を足し、`issueHybridIdToken()` に渡すようにした。値は呼び出し元が `idTokenSidOf()` で決める。

## issueImplicitTokens <!-- hono:oidc-provider/features/implicit-flow/tokens.ts#issueImplicitTokens -->

<!-- 自動要約: 条件 `identifiesSessionsOf(features) && session.sessionId !== undefined` を足した / JSDoc を変えた -->
<!-- 届く先: hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

認可エンドポイントから返す ID Token にも、トークンエンドポイントと同じ条件で `sid` を入れる。
そのために、入力に `sid` を足した。値は呼び出し元が `idTokenSidOf()` で決める。
この関数が `features/enabled.ts` を読むと、Implicit Flow の `feature.ts` を読み込む途中で循環するので、有効な機能の一覧は読まない（`issueAuthorizationCodeResponse` の節）。

## recordLoggedInClient <!-- hono:oidc-provider/logged-in-clients.ts#recordLoggedInClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:authorize, hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ブラウザのセッションにクライアントを記録する関数で、ブラウザで認可が成り立つところから呼ぶ。
呼ぶのは、`issueAuthorizationCodeResponse`（認可コードと、Implicit と Hybrid のハンドラが応答した後）と、同意の記録（`recordConsentDecision`。Implicit と Hybrid の同意のステップもこれを呼ぶ）である。
セッションの ID が無いとき（ブラウザを通らない発行）と、セッションを識別する機能が無いときは何もしない。この判定を呼び出し元ごとに書かずに、ここにまとめた。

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
ログアウトのエンドポイントがセッションを終えるときに呼ぶためのもので、`endBrowserSession()` が機能ごとに呼ぶ。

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

## issueHybridConsentResponse <!-- hono:oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

<!-- 自動要約: `issueHybridTokens()` の呼び出し: 引数の `sid: await idTokenSidOf(session.session…` を足した / `idTokenSidOf()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

同意の後に返す ID Token にも、トークンエンドポイントと同じ条件で `sid` を入れる。値は `idTokenSidOf()` で、ログインで確立したか再利用したセッションの ID から決め、`issueHybridTokens()` に渡す。
はじめは `issueHybridTokens()` が有効な機能の一覧を読んでいたが、循環を避けるためにやめたので（`issueAuthorizationCodeResponse` の節）、このステップが値を決める。このステップは機能の `feature.ts` から読み込まれないので、`idTokenSidOf()` が `enabled.ts` を読んでも循環しない。
クライアントの記録は、これまでどおり、このステップが呼ぶ `recordConsentDecision` が書く。

## issueImplicitConsentResponse <!-- hono:oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse -->

<!-- 自動要約: `issueImplicitTokens()` の呼び出し: 引数の `sid: await idTokenSidOf(session.session…` を足した / `idTokenSidOf()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: hono:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

同意の後に返す ID Token にも、トークンエンドポイントと同じ条件で `sid` を入れる。値は `idTokenSidOf()` で、ログインで確立したか再利用したセッションの ID から決め、`issueImplicitTokens()` に渡す。
理由とクライアントの記録は、`issueHybridConsentResponse` の節と同じである。

## idTokenSidOf <!-- hono:oidc-provider/logged-in-clients.ts#idTokenSidOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:authorize, hono:consent, hono:token -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ID Token に入れる `sid` を返す。セッションを識別する機能があり、セッションの ID が分かるときだけ値を返し、ほかは `undefined` を返す。
ID Token を発行する 5 か所（トークンエンドポイント、認可エンドポイントの Implicit と Hybrid、同意の Implicit と Hybrid）の判定をここにまとめ、同じセッションの ID Token の `sid` が揃うようにした。
有効な機能の一覧を読むので、機能の `feature.ts` から読み込まれるモジュールからは呼ばない。認可エンドポイントでは `issueAuthorizationCodeResponse` が呼び、ハンドラに値を渡す。

## issueHybridConsentResponse <!-- nextjs:app/_oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

<!-- 自動要約: `issueHybridTokens()` の呼び出し: 引数の `sid: await idTokenSidOf(session.session…` を足した / `idTokenSidOf()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: nextjs:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト: なし。テストを足すか、テストを足さない理由を次の行に書く -->
テストを変えない理由: Next.js のツリーには、この関数のテストを置いていない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/hybrid-flow/steps/issue-hybrid-response.test.ts`）が確かめている。

## issueImplicitConsentResponse <!-- nextjs:app/_oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse -->

<!-- 自動要約: `issueImplicitTokens()` の呼び出し: 引数の `sid: await idTokenSidOf(session.session…` を足した / `idTokenSidOf()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: nextjs:consent -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト: なし。テストを足すか、テストを足さない理由を次の行に書く -->
テストを変えない理由: Next.js のツリーには、この関数のテストを置いていない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/implicit-flow/steps/issue-implicit-response.test.ts`）が確かめている。

## idTokenSidOf <!-- nextjs:app/_oidc-provider/logged-in-clients.ts#idTokenSidOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize, nextjs:consent, nextjs:token -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（120）: should let the authorization endpoint use the request_uri once / should allow the request headers the features name on the endpoints clients call directly / should redirect with the code and store it with the request and the session / should carry the confirmation of a transaction bound to a key into the stored code / should hand the session resolver the Cookie header of the request for SSO / should hand the session resolver the Cookie header of the request for prompt=none / should hand the session resolver a null cookie for a request without a Cookie header / should post login_required when only the request object asks for form_post / should answer in the JARM response JWT when only the request object asks for query.jwt / should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for ほか 110。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストである。セッションを識別する機能が無い OP では、この関数は `undefined` を返して応答が変わらないので、テストは書き換えない。関数の振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`logged-in-clients.test.ts`）が確かめている。

## register <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts#register -->

<!-- 自動要約: ステップ「post_logout_redirect_uris を検証して登録する」 を足した / `await storeRegisteredClient()` の呼び出し: 引数の `postLogoutClient ??` を足した / `return respondRegistration(…)`: 引数の `postLogoutClient ??` を足した / `respondRegistration()` の呼び出し: 引数の `postLogoutClient ??` を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

rp-initiated-logout の機能のブロックを足し、`POST /register` で `post_logout_redirect_uris` を登録できるようにした（RP-Initiated Logout 1.0 §3.1）。
OIDF のスイートは、ログアウトのプランを `client_registration=dynamic_client` で実行するとき、この値を `POST /register` で登録するので、設定の登録簿（`rpInitiatedLogoutConfig`）だけでは足りなかった。
ブロックは mtls と dpop のブロックの後で、`store-client` の前に置いた。不正な値は保存する前に 400 で断るので、在庫の上限（429）より先に答える。
rp-initiated-logout の機能を外して生成すると、このブロックは消え、保存と応答には前のブロックのクライアントが渡る。

backchannel-logout の機能のブロックも足し、`backchannel_logout_uri` と `backchannel_logout_session_required` を登録できるようにした（Back-Channel Logout 1.0 §2.2）。
ブロックは rp-initiated-logout のブロックの後に置き、保存と応答にはこのブロックのクライアントを先に渡す。
backchannel-logout の機能を外して生成すると、このブロックも消える。

frontchannel-logout の機能のブロックも足し、`frontchannel_logout_uri` と `frontchannel_logout_session_required` を登録できるようにした（Front-Channel Logout 1.0 §2）。
ブロックは backchannel-logout のブロックの後に置いた。backchannel-logout のステップに手を入れずに足せる位置で、どちらの値も保存の前に確かめるので、順は応答に効かない（両方が不正なら、backchannel-logout の 400 が先に返る）。
保存と応答には、このブロックのクライアントをいちばん先に渡す。
frontchannel-logout の機能を外して生成すると、このブロックは消え、保存と応答には前のブロックのクライアントが渡る。backchannel-logout だけを外したときは、このブロックの引数の `backchannelLogoutClient` が `undefined` になり、その前のブロックのクライアントが渡る。

## postLogoutRedirectUrisOf <!-- hono:oidc-provider/features/rp-initiated-logout/client-metadata.ts#postLogoutRedirectUrisOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログアウトの後に戻してよい URI を、クライアントのメタデータから読む。
設定で登録したクライアントは `postLogoutRedirectUris`、`POST /register` で登録したクライアントは `registrationMetadata` の `post_logout_redirect_uris` に値を持つので、両方を読む（dpop の `dpopBoundAccessTokensOf()` と同じ読み方）。
どちらでもない形の値は、URI を一つも登録していないものとして扱い、リダイレクトしない。

## renderLogoutNotificationPage <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#renderLogoutNotificationPage -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

RP のログアウトの URI を見えない iframe で開く画面を描く。ほかの描画の関数と同じく、ビューは `logoutViews()` で選ぶ。
レスポンスに `Referrer-Policy: no-referrer` を付ける。この画面は `GET /logout?id_token_hint=...` への応答になることがあり、その URL は RP の ID Token を含む。ブラウザの参照元のポリシーが別オリジンへも URL を丸ごと送るもの（古いブラウザや、利用者・組織の設定）だと、iframe の読み込みではほかの RP へ、スクリプトの移動では戻り先へ、その URL が `Referer` で送られる。
フロントチャネルのログアウトより前は、`/logout` は 302 で応答するだけで、別オリジンの中身を読み込む画面を返さなかった。
ビューの属性ではなくヘッダーで付けるのは、アプリが差し替えたビューでも、iframe の読み込みでもスクリプトの移動でも、URL が送られないようにするためである。

## respond <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#respond -->

<!-- 自動要約: 条件 `outcome.frontchannelLogoutUris.length > 0` を足した（早期リターン）（2 箇所） / JSDoc を変えた -->
<!-- 届く先: hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

結果にフロントチャネルのログアウトの URI があるときだけ、302 や完了画面の代わりに、iframe で URI を開く画面を 200 で返す。
302 で戻すと、ブラウザは iframe を読み込まないまま RP へ移るためである。
URI がないときの応答（302 と完了画面）は、これまでと同じである。
この画面は meta refresh も `Refresh` ヘッダーも使わず、スクリプトで移る。OIDF のスイートのブラウザ（HtmlUnit）は、meta refresh の URL を小文字にして `state` を変えてしまうからである。
戻り先は `scriptRedirectTargetOf()` を通してから画面に渡す。`javascript:` などの危険なスキームの戻り先は画面のスクリプトとリンクに置かず、完了画面と同じ文言を出す。

## approveLogout <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts#approveLogout -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `parseSessionId()` の呼び出し を `endBrowserSession()` の呼び出し に置き換えた / `parseSessionId()` の呼び出し を足した / `[…]()` の呼び出し: `, ...ended.cookies` を足した / `return { kind, location, cookies, frontchannelLog…`: `, frontchannelLogoutUris: ended.frontch…` を足した / `return { kind, cookies, frontchannelLogoutUris }`: `, frontchannelLogoutUris: ended.frontch…` を足した -->
<!-- 届く先: hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

セッションの削除を `endBrowserSession()` に任せ、機能が返した Cookie とフロントチャネルのログアウトの URI を結果に入れるようにした。
削除する前にセッションのエンドユーザーとログインしたクライアントを読むので、ログアウトの機能はその情報で RP に知らせられる。
機能の `session.ended` が失敗しても、ログアウトは成功として答える。セッションはもう削除しているからである。

## processEndSessionRequest <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / 条件 `request.postLogoutRedirectUri === undefined || decision.ver…` を足した / `resolvePostLogoutRedirect()` の呼び出し: 引数の 式を書き換えた / 条件 `client` を足した / 処理 `const requiresConfirmation = decision.requiresCon…` を足した / 条件 `requiresConfirmation`: `sessionId` を `requiresConfirmation` に変えた -->
<!-- 届く先: hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

二つ変えた。

- 登録した戻り先を、`rpInitiatedLogoutConfig` ではなくクライアントのメタデータ（`postLogoutRedirectUrisOf()`）から読む。クライアントを引くのは、`post_logout_redirect_uri` が送られ、ヒントのクライアントが決まったときだけにした
- 送られた `post_logout_redirect_uri` がリダイレクト先にならないとき（未登録の値、登録値にクエリを足した値）は、ヒントが現在のセッションのエンドユーザーを示していても確認画面を出す。承認すると完了画面を出し、その値へはリダイレクトしない（§3 の MUST NOT。§4 はログアウトするかを尋ねることを OP に任せている）。これまでは確認なしにログアウトして完了画面を出していた。台帳の logout-profiles の選択肢 2 で決めた振る舞いである

すぐにログアウトする経路は、`approveLogout` と同じく `endBrowserSession()` でセッションを終える。

## isAbsoluteUri <!-- hono:oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts#isAbsoluteUri -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

`URL` で読めるか（スキームを持つ絶対 URI か）を返す。`post_logout_redirect_uris` の要素を確かめるためのものである。

## isRegistrablePostLogoutRedirectUris <!-- hono:oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts#isRegistrablePostLogoutRedirectUris -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

`post_logout_redirect_uris` として登録できる値かを返す。要素は絶対 URI で、core の `validateRegisteredRedirectUris()` を通る（フラグメントなし、危険なスキームなし、`http` はループバックのホストだけ）ものに限る。
`redirect_uris` と同じ規則にしたのは、どちらもブラウザを送る先だからである。空の配列は登録できる値とした。

## registerPostLogoutRedirectUris <!-- hono:oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts#registerPostLogoutRedirectUris -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

登録エンドポイントの rp-initiated-logout のブロックが呼ぶステップである。値を確かめ、`client.metadata` に入れたクライアントを返すか、400 の `invalid_client_metadata` の記述を返す。
`customClientMetadata` やソフトウェアステートメントが決めた値があればそれを確かめる点と、エラーを作ってハンドラが応答する点は、dpop と mtls のステップと同じである。
このファイルは rp-initiated-logout の機能のディレクトリにあるので、動的クライアント登録の機能がない OP にも生成されるが、どこからも呼ばれない。

## logoutViews <!-- hono:oidc-provider/features/rp-initiated-logout/views.tsx#logoutViews -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `return { logoutConfirmationPage, logoutCompletedP…`: `logoutNotificationPage: views.logoutNot…` を足した / JSDoc を変えた -->
<!-- 届く先: hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

アプリが差し替えられるビューに、RP のログアウトの URI を開く画面（`logoutNotificationPage`）を足した。

## endBrowserSession <!-- hono:oidc-provider/session-end.ts#endBrowserSession -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログアウトのエンドポイントの二つの経路（すぐにログアウトする経路と、確認画面の承認）が、ブラウザのセッションを終えるときに呼ぶ。
削除する前にセッションのエンドユーザーとログインしたクライアントを読み、削除した後に機能の `session.ended` に渡す。
rp-initiated-logout のステップはほかの機能を読み込めないので、有効な機能の一覧（`enabled.ts`）を読むこのモジュールを共通の部分に置いた。
`sessionEndedOf()` は失敗を投げるので、機能ごとに呼んで失敗を捕まえ、機能の ID だけを `console.warn` に書く。エラーの中身はクライアントの URI やトークンを含みうるので書かない。
ストアにセッションがないときは、エンドユーザーが分からないので、削除だけをして機能は呼ばない。

## register <!-- nextjs:app/(dynamic-client-registration)/register/route.ts#register -->

<!-- 自動要約: ステップ「post_logout_redirect_uris を検証して登録する」 を足した / `await storeRegisteredClient()` の呼び出し: 引数の `postLogoutClient ??` を足した / `return respondRegistration(…)`: 引数の `postLogoutClient ??` を足した / `respondRegistration()` の呼び出し: 引数の `postLogoutClient ??` を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの `register`（`pipeline.ts`）と同じ変更である。

## logoutNotificationScreen <!-- nextjs:app/(rp-initiated-logout)/logout/screens.ts#logoutNotificationScreen -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono の雛形の `defaultLogoutNotificationPage()` と同じ画面を、文字列の HTML で作る。URI とリダイレクト先は `escapeHtml()` でエスケープして属性に置く。
レスポンスに `Referrer-Policy: no-referrer` を付ける理由は、Hono のツリーの `renderLogoutNotificationPage` と同じである。

## respond <!-- nextjs:app/(rp-initiated-logout)/logout/screens.ts#respond -->

<!-- 自動要約: 条件 `outcome.frontchannelLogoutUris.length > 0` を足した（早期リターン）（2 箇所） / JSDoc を変えた -->
<!-- 届く先: nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの `respond`（`page.tsx`）と同じ変更である。

## postLogoutRedirectUrisOf <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/client-metadata.ts#postLogoutRedirectUrisOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（2）: should log out through the RP link and return with state, ending SSO / should require an explicit confirmation when no hint is presented。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 関連するテストは、Next.js の OP へ送る E2E のテストで、登録した戻り先へ戻ることと確認画面を出すことを確かめる。どちらの振る舞いも変えていないので、テストは書き換えない。関数の振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/rp-initiated-logout/client-metadata.test.ts`）が確かめている。

## processEndSessionRequest <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / 条件 `request.postLogoutRedirectUri === undefined || decision.ver…` を足した / `resolvePostLogoutRedirect()` の呼び出し: 引数の 式を書き換えた / 条件 `client` を足した / 処理 `const requiresConfirmation = decision.requiresCon…` を足した / 条件 `requiresConfirmation`: `sessionId` を `requiresConfirmation` に変えた -->
<!-- 届く先: nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（2）: should log out through the RP link and return with state, ending SSO / should require an explicit confirmation when no hint is presented。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 関連するテストは、Next.js の OP へ送る E2E のテストで、登録した戻り先へ戻ることと、ヒントがないと確認画面を出すことを確かめる。どちらの振る舞いも変えていないので、テストは書き換えない。未登録の戻り先で確認画面を出すことと、機能の Cookie と URI を結果に入れることは、Hono のツリーの同じ内容のファイルのテスト（`process-end-session-request.test.ts`）が確かめている。

## postLogoutRedirectScript <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/redirect-script.ts#postLogoutRedirectScript -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（2）: should log out through the RP link and return with state, ending SSO / should require an explicit confirmation when no hint is presented。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 関連するテストは、Next.js の OP へ送る E2E のテストである。ログアウトの機能（フロントチャネルの URI を返す機能）がまだないので、E2E ではこのスクリプトを出す画面に来ない。関数の振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/rp-initiated-logout/redirect-script.test.ts`）と、Next.js の画面のテスト（`(rp-initiated-logout)/logout/screens.test.ts`）が確かめている。

## isAbsoluteUri <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts#isAbsoluteUri -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## isRegistrablePostLogoutRedirectUris <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts#isRegistrablePostLogoutRedirectUris -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## registerPostLogoutRedirectUris <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris.ts#registerPostLogoutRedirectUris -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## endBrowserSession <!-- nextjs:app/_oidc-provider/session-end.ts#endBrowserSession -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（2）: should log out through the RP link and return with state, ending SSO / should require an explicit confirmation when no hint is presented。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 関連するテストは、Next.js の OP へ送る E2E のテストで、ログアウトの後に SSO が切れることを確かめる。セッションを削除する振る舞いは変えていないので、テストは書き換えない。機能に渡す値と、失敗した機能を除くことは、Hono のツリーの同じ内容のファイルのテスト（`session-end.test.ts`）が確かめている。

## postLogoutRedirectScript <!-- hono:oidc-provider/features/rp-initiated-logout/redirect-script.ts#postLogoutRedirectScript -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

RP のログアウトの URI を開く画面が、戻り先へ移るためのスクリプトを返す。Hono のビューと Next.js の画面が同じスクリプトを使う。
`load`（iframe を読み終えた後）か 5 秒後の早いほうで一度だけ `location.replace()` する。5 秒で移るのは、応答しない RP の URI でエンドユーザーが画面に留まらないようにするためである。
戻り先は `JSON.stringify()` で文字列にし、`<`、`>`、`&`、U+2028、U+2029 を `\u` の形に置き換えるので、URI の文字で `<script>` 要素も文字列も閉じない。
OIDF のスイートのブラウザ（HtmlUnit）でも動くように、ES5 の構文だけで書いた。

## defaultLogoutNotificationPage <!-- hono:oidc-provider/features/rp-initiated-logout/views.tsx#defaultLogoutNotificationPage -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

RP のログアウトの URI を開く画面の既定のビューである。URI ごとに `hidden` の iframe を置く。
リダイレクト先がなければ完了画面と同じ文言を出し、あればスクリプトで移り、スクリプトが動かないブラウザには `noscript` のリンクを出す。
送信のボタンは置かない。OIDF のスイートの自動操作は、ログアウトの画面で `button[type="submit"]` があれば押すからである。

## approveLogout <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts#approveLogout -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `parseSessionId()` の呼び出し を `endBrowserSession()` の呼び出し に置き換えた / `parseSessionId()` の呼び出し を足した / `[…]()` の呼び出し: `, ...ended.cookies` を足した / `return { kind, location, cookies, frontchannelLog…`: `, frontchannelLogoutUris: ended.frontch…` を足した / `return { kind, cookies, frontchannelLogoutUris }`: `, frontchannelLogoutUris: ended.frontch…` を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## scriptRedirectTargetOf <!-- hono:oidc-provider/features/rp-initiated-logout/redirect-script.ts#scriptRedirectTargetOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

RP のログアウトの URI を開く画面へ戻り先を渡す前に、`javascript:` などの危険なスキームの戻り先を除く。
302 の `Location` なら、ブラウザは `javascript:` の URL へ移らない。しかし、この画面は戻り先を `location.replace()` と `noscript` のリンクに置くので、`javascript:` の戻り先なら、そのスクリプトが OP のオリジンで動く。
`POST /register` は危険なスキームを断るが、設定やデータベースで登録したクライアントの `postLogoutRedirectUris` は確かめられていないので、運用者の設定の誤りや書き換えられたクライアントの行でもスクリプトが動かないように、ここで除く。
スキームの組は core の `validateRegisteredRedirectUris()` と同じ（`javascript:`、`data:`、`file:`、`vbscript:`、`blob:`）にした。core はこの組を公開していないので、同じ値をこのファイルに書いた。
比べるのは `URL` で読んだ `protocol` である。先頭の文字列で比べると、前の空白やスキームの中のタブで比較をすり抜けるからである。
除いたときは、画面は戻り先へ移らず、完了画面と同じ文言を出す。ネイティブアプリの独自スキーム（`com.example.app:/logout` など）は除かない。

## scriptRedirectTargetOf <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/redirect-script.ts#scriptRedirectTargetOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

<!-- 関連するテスト（2）: should log out through the RP link and return with state, ending SSO / should require an explicit confirmation when no hint is presented。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 関連するテストは、Next.js の OP へ送る E2E のテストである。フロントチャネルの URI を返す機能がまだないので、E2E ではこの関数を通る画面に来ない。関数の振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/rp-initiated-logout/redirect-script.test.ts`）と、Next.js の画面のテスト（`(rp-initiated-logout)/logout/screens.test.ts`）が確かめている。

## isAllowedBackchannelLogoutUri <!-- hono:oidc-provider/features/backchannel-logout/client-metadata.ts#isAllowedBackchannelLogoutUri -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

OP がログアウトトークンを送ってよい `backchannel_logout_uri` の規則を、送る前の検査（`sendLogoutRequest()`）で使うために足した。
`POST /register` の検査（`registerBackchannelLogoutMetadata()`）では使わない。理由はその節に書いた。
規則には、クライアントの `jwks_uri` の取得と同じ core の `validateClientJwksUri()` を使う。どちらも RP が指す先へ OP がリクエストを送るので、同じ SSRF の対策をとる。
Back-Channel Logout 1.0 §2.2 は、http を「OP が許すなら」使ってよいとしている。この OP は http を、開発用の `allowInsecureClientJwksUri` を有効にしたときだけ許す。
ホストの名前の DNS の解決先は確かめない。解決先まで縛るときは、egress プロキシを通す `outboundFetch` を注入する（`validateClientJwksUri()` と同じ）。

## invalidClientMetadata <!-- hono:oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts#invalidClientMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

400 の `invalid_client_metadata` を、動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）で返すために足した。
動的クライアント登録の機能のエラーの型を使わないのは、この機能がその機能なしでも生成されるからである。

## registerBackchannelLogoutMetadata <!-- hono:oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts#registerBackchannelLogoutMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

OIDF の Back-Channel Logout の認定では、スイートが `backchannel_logout_uri` を `POST /register` で登録するので、登録エンドポイントで受け付けるステップを足した（Back-Channel Logout 1.0 §2.2）。
登録では、条文が決める形（絶対 URI で、フラグメントを含まないこと）と、スキーム（`https` か、機密クライアントの `http`）だけを `isRegistrableBackchannelLogoutUri()` で確かめる。
OP が送る先の規則（`isAllowedBackchannelLogoutUri()`。`https` の公開されたホストだけ）は、送る前にだけ当てる。
その規則を登録のときにも当てて `http` やプライベートアドレスの URI を断るかは、台帳のケース `logout-client-metadata/logout-uri-validation` で人に尋ねていて、まだ決まっていないからである。
そのため、いまは、機密クライアントが登録した `http` の URI やプライベートアドレスの URI を 201 で受け付け、`allowInsecureClientJwksUri` が `false` の OP はそこへ送らない（送らなかったことを、ホストと理由だけでログに書く）。
パブリッククライアントの `http` の URI は、`allowInsecureClientJwksUri` によらず断る。§2.2 が `http` を認めるのは機密クライアントだけだからである。
クライアントの種別を読むので、型の引数 `Client` に `clientType` を求める。設定は読まないので、`deps` は受け取らない。
`backchannel_logout_session_required` は、省略されたときに仕様の既定値の `false` を登録して返す（DPoP の `dpop_bound_access_tokens` と同じ扱い）。そのため、この機能を有効にした OP では、どの `POST /register` の 201 の本文にも `backchannel_logout_session_required: false` が加わる。
この値を読むところは無い。ログアウトトークンには `sid` を必ず入れるので、`true` を登録した RP にも `sid` が届く。

## isRegistrableBackchannelLogoutUri <!-- hono:oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts#isRegistrableBackchannelLogoutUri -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

`POST /register` で受け付ける `backchannel_logout_uri` の形を、送る先の規則（`isAllowedBackchannelLogoutUri()`）と分けて確かめるために足した。
`URL` として読めること、`#` を含まないこと（空のフラグメントも断るため、`URL` の `hash` ではなく文字列で見る）、スキームが `https` か、`allowHttp` のときの `http` であることを確かめる。
`javascript:` などのほかのスキームは、`https` でも `http` でもないので断る。

## registeredValueOf <!-- hono:oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts#registeredValueOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

前のステップ（メタデータの検証）が動的クライアント登録の設定の `customClientMetadata` で値を登録していれば、リクエストの値の代わりにその値を確かめるために足した。rp-initiated-logout の `registerPostLogoutRedirectUris()` と同じ読み方である。

## isAllowedBackchannelLogoutUri <!-- nextjs:app/_oidc-provider/features/backchannel-logout/client-metadata.ts#isAllowedBackchannelLogoutUri -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## invalidClientMetadata <!-- nextjs:app/_oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts#invalidClientMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## registerBackchannelLogoutMetadata <!-- nextjs:app/_oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts#registerBackchannelLogoutMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## isRegistrableBackchannelLogoutUri <!-- nextjs:app/_oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts#isRegistrableBackchannelLogoutUri -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## registeredValueOf <!-- nextjs:app/_oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata.ts#registeredValueOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## buildLogoutRequestBody <!-- hono:oidc-provider/features/backchannel-logout/logout-request.ts#buildLogoutRequestBody -->

ログアウトのリクエストの本文（`application/x-www-form-urlencoded` の `logout_token` だけ。§2.5）を作る。同じ機能の `sendLogoutRequest()` が使う。

## buildLogoutRequestBody <!-- nextjs:app/_oidc-provider/features/backchannel-logout/logout-request.ts#buildLogoutRequestBody -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## buildLogoutTokenClaims <!-- hono:oidc-provider/features/backchannel-logout/logout-token-claims.ts#buildLogoutTokenClaims -->

ログアウトトークンの claim（Back-Channel Logout 1.0 §2.4）を組み立てる純粋な関数である。同じ機能の `signLogoutToken()` が使う。
`sub` と `sid` を両方入れ、`nonce` は入れない（§2.4 は `nonce` を禁じる）。`events` には、バックチャネルのログアウトのイベントを空のオブジェクトで入れる。

## buildLogoutTokenClaims <!-- nextjs:app/_oidc-provider/features/backchannel-logout/logout-token-claims.ts#buildLogoutTokenClaims -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## isSuccessfulLogoutResponse <!-- hono:oidc-provider/features/backchannel-logout/logout-request.ts#isSuccessfulLogoutResponse -->

RP の応答の状態コードが、ログアウトに成功したことを示すか（200 か 204。§2.8）を答える。同じ機能の `sendLogoutRequest()` が使う。

## isSuccessfulLogoutResponse <!-- nextjs:app/_oidc-provider/features/backchannel-logout/logout-request.ts#isSuccessfulLogoutResponse -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## backchannelLogoutUriOf <!-- hono:oidc-provider/features/backchannel-logout/client-metadata.ts#backchannelLogoutUriOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

`backchannel_logout_uri` を、設定やデータベースのクライアント（`RegisteredClient` の `backchannelLogoutUri`）と、動的クライアント登録のクライアント（`registrationMetadata`）のどちらからも読むために足した。rp-initiated-logout の `postLogoutRedirectUrisOf()` と同じ読み方である。

## errorNameOf <!-- hono:oidc-provider/features/backchannel-logout/delivery.ts#errorNameOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログに、失敗の種類（`TimeoutError`、`TypeError` など）だけを書き、元のメッセージを書かないために足した。fetch の失敗のメッセージは、実行環境によって URI の全体を含みうる。

## hostOf <!-- hono:oidc-provider/features/backchannel-logout/delivery.ts#hostOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログに、パスやクエリや userinfo を含む URI の全体を書かず、ホストだけを書くために足した。

## notifyBackchannelLogout <!-- hono:oidc-provider/features/backchannel-logout/delivery.ts#notifyBackchannelLogout -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

`session.ended` のフックから呼ばれ、終えたセッションにログインしたクライアントのうち `backchannel_logout_uri` を登録したものへ、ログアウトトークンを送るために足した（Back-Channel Logout 1.0 §2.3、§2.5）。
送信はすべて同時に始めて、すべてが終わるのを待つ。順に送ると、遅い RP の数だけエンドユーザーの待つ時間が延びる。打ち切りがあるので、待つ時間は最も遅い RP の 5 秒までである。
あるクライアントで探す・署名する・送るのどれかが失敗しても、ほかのクライアントへの送信は続ける。`endBrowserSession()` は機能の失敗を捕まえるが、ここで捕まえないと残りのクライアントの結果を待たずに終わるからである。
`ended` のフックは型で追えない呼び出しなので、地図ではこの関数からエンドポイントへ届かない。

## sendLogoutRequest <!-- hono:oidc-provider/features/backchannel-logout/delivery.ts#sendLogoutRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログアウトトークンを RP へ POST するために足した（Back-Channel Logout 1.0 §2.5）。送り方は core の `fetchRequestObjectByReference()` にならった。
- 送る前に宛先を `isAllowedBackchannelLogoutUri()` に照らす。登録の後に設定を変えた OP や、設定で書いたクライアントの URI も、ここで止まる
- 注入した `outboundFetch` で送り、リダイレクトには従わない（`redirect: 'manual'`）。リダイレクト先は宛先の規則に照らしていないからである。`redirect: 'error'` は Cloudflare Workers の fetch が受け付けない
- `AbortSignal.timeout` で 5 秒（`backchannelLogoutConfig.requestTimeoutMs`）で打ち切る。応答の本文は読まずに捨てる

200 と 204 だけを成功とする（§2.8）。失敗はホストと理由だけをログに書き、投げず、送り直さない。セッションはもう消してあり、エンドユーザーのログアウトは RP の応答によらず続けるからである。トークンと URI の全体は、RP の秘密を含みうるのでログに書かない。

## selectLogoutTokenSigningKey <!-- hono:oidc-provider/features/backchannel-logout/logout-token.ts#selectLogoutTokenSigningKey -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログアウトトークンを、そのクライアントの ID トークンと同じ鍵で署名するために足した。RP は ID トークンを検証する鍵で、ログアウトトークンも検証する（Back-Channel Logout 1.0 §2.4）。
トークンエンドポイントの `selectTokenSigningKeys()` と同じ規則で選ぶ。設定の `requiredResponseSigningAlg` とクライアントの `id_token_signed_response_alg` が食い違うクライアントには、トークンエンドポイントが ID トークンを発行しないので、ここでも投げ、そのクライアントには送らない。
この OP の Subject Identifier は `public` だけなので、`sub` はクライアントによって変わらない。鍵だけをクライアントごとに選ぶ。

## signLogoutToken <!-- hono:oidc-provider/features/backchannel-logout/logout-token.ts#signLogoutToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

ログアウトトークン（Back-Channel Logout 1.0 §2.4）を署名するために足した。claim は `logout-token-claims.ts` の `buildLogoutTokenClaims()` で組み立て、ヘッダーと署名は ID トークンと同じ core の `buildJoseHeader()` と `signJwt()` で作る。
`typ` は `logout+jwt` にする。ログアウトトークンを ID トークンとして受け取らせないためである（RFC 8725 §3.11）。
`sub` と `sid` は両方を必ず入れる。OIDF のスイートは、どちらも最後の ID トークンと同じ値であることを確かめる。有効期間は 120 秒で、`backchannelLogoutConfig.logoutTokenExpiresIn` で変えられる。

## backchannelLogoutUriOf <!-- nextjs:app/_oidc-provider/features/backchannel-logout/client-metadata.ts#backchannelLogoutUriOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## errorNameOf <!-- nextjs:app/_oidc-provider/features/backchannel-logout/delivery.ts#errorNameOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## hostOf <!-- nextjs:app/_oidc-provider/features/backchannel-logout/delivery.ts#hostOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## notifyBackchannelLogout <!-- nextjs:app/_oidc-provider/features/backchannel-logout/delivery.ts#notifyBackchannelLogout -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## sendLogoutRequest <!-- nextjs:app/_oidc-provider/features/backchannel-logout/delivery.ts#sendLogoutRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## selectLogoutTokenSigningKey <!-- nextjs:app/_oidc-provider/features/backchannel-logout/logout-token.ts#selectLogoutTokenSigningKey -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## signLogoutToken <!-- nextjs:app/_oidc-provider/features/backchannel-logout/logout-token.ts#signLogoutToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## frontchannelLogoutUriOf <!-- hono:oidc-provider/features/frontchannel-logout/client-metadata.ts#frontchannelLogoutUriOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

`frontchannel_logout_uri` を、設定やデータベースのクライアント（`RegisteredClient` の `frontchannelLogoutUri`）と、動的クライアント登録のクライアント（`registrationMetadata`）のどちらからも読むために足した。backchannel-logout の `backchannelLogoutUriOf()` と同じ読み方である。
機能のファイルはほかの機能のファイルを import できない（frontchannel-logout は rp-initiated-logout だけを requires に持つ）ので、同じ形の関数を機能ごとに持つ。

## isOpenableFrontchannelLogoutUri <!-- hono:oidc-provider/features/frontchannel-logout/client-metadata.ts#isOpenableFrontchannelLogoutUri -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

iframe の `src` に置く URI を、`https` と `http` の絶対 URI に限るために足した。
`javascript:` の URI を iframe の `src` に置くと、そのスクリプトは OP のオリジンで動く。
`POST /register` は登録のときにもっと厳しい規則で確かめるが、設定やデータベースで登録したクライアントの値は、登録のときに確かめない（台帳のケース `logout-client-metadata/logout-uri-validation` で、使うときに確かめるかは決めていない）。
そのため、スクリプトが動かないことだけは、開く前にここで守る。オリジンを `redirect_uris` と比べる規則は、ここでは当てない。

## frontchannelLogoutUrisOf <!-- hono:oidc-provider/features/frontchannel-logout/logout-uris.ts#frontchannelLogoutUrisOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

`session.ended` のフックとして呼ばれ、終えたセッションにログインしたクライアントの `frontchannel_logout_uri` を、`iss` と `sid` を付けて返すために足した（Front-Channel Logout 1.0 §2、§3）。
`iss` と `sid` は、`frontchannel_logout_session_required` の値によらず、いつも付ける（台帳のケース `frontchannel-logout/iss-and-sid-parameters` の案 A で合意した）。
`sid` は `session-end.ts` が `sessionIdClaimOf()` で計算して入力に入れた値を使い、ここでは計算し直さない。ID Token の `sid` と同じ値になる。
URI は、ログインのときに覚えず、ログアウトのときにクライアントの登録から読む。ログインの後に RP が URI を変えても、新しい URI を開くためである。
見つからないクライアント、URI のないクライアント、開けない URI（`isOpenableFrontchannelLogoutUri()`）は飛ばす。一つの不正な URI で例外を投げると、`endBrowserSession()` がこの機能の分をまとめて捨て、ほかのクライアントの iframe も出なくなるからである。
`ended` のフックは型で追えない呼び出しなので、地図ではこの関数からエンドポイントへ届かない。テストは `logout-uris.test.ts` と、ログアウトのエンドポイントで iframe の画面を確かめる `feature.test.ts` にある。

## invalidClientMetadata <!-- hono:oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.ts#invalidClientMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

400 の `invalid_client_metadata` を、動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）で返すために足した。
backchannel-logout の同じ名前の関数と同じ内容である。機能のファイルはほかの機能のファイルを import できず、動的クライアント登録の機能のエラーの型も、この機能がその機能なしで生成されるので使えない。

## registerFrontchannelLogoutMetadata <!-- hono:oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.ts#registerFrontchannelLogoutMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

`POST /register` で `frontchannel_logout_uri` と `frontchannel_logout_session_required` を受け付けるステップを足した（Front-Channel Logout 1.0 §2）。OIDF の Front-Channel Logout の認定を動的クライアント登録の計画で走らせると、スイートがこの 2 つを登録する。
URI は、同じ機能の `logout-uri.ts` の `isRegistrableFrontChannelLogoutUri()` で確かめる。絶対 URI で、フラグメントを含まず、スキーム・ホスト・ポートが登録する `redirect_uris` のどれかと同じであることを求める（§2 の MUST）。
`http` は、機密クライアントにだけ認める（§2 が `http` を認めるのは機密クライアントで、OP が許すときだけである）。台帳のケース `logout-client-metadata/logout-uri-validation` の計画どおりで、開発用の設定（`allowInsecureClientJwksUri` など）には結び付けない。OP は URI へリクエストを送らず、ブラウザが iframe で開くだけなので、送る先の規則は要らない。動的クライアント登録はループバックのホストのほかに `http` の `redirect_uris` を受け付けないので、`http` の URI はループバックのホストに限られる。
`redirect_uris` は、前のステップが検証した `client.redirectUris` と比べる。そのため、型の引数 `Client` に `redirectUris` と `clientType` を求める。
`frontchannel_logout_session_required` は、省略されたときに仕様の既定値の `false` を登録して返す（DPoP の `dpop_bound_access_tokens` と同じ扱い）。そのため、この機能を有効にした OP では、どの `POST /register` の 201 の本文にも `frontchannel_logout_session_required: false` が加わる。
この値を読むところは無い。`iss` と `sid` は、値によらずいつも付ける。

## registeredValueOf <!-- hono:oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.ts#registeredValueOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

前のステップ（メタデータの検証）が動的クライアント登録の設定の `customClientMetadata` で値を登録していれば、リクエストの値の代わりにその値を確かめるために足した。backchannel-logout の同じ名前の関数と同じ読み方である。

## frontchannelLogoutUriOf <!-- nextjs:app/_oidc-provider/features/frontchannel-logout/client-metadata.ts#frontchannelLogoutUriOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## isOpenableFrontchannelLogoutUri <!-- nextjs:app/_oidc-provider/features/frontchannel-logout/client-metadata.ts#isOpenableFrontchannelLogoutUri -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## frontchannelLogoutUrisOf <!-- nextjs:app/_oidc-provider/features/frontchannel-logout/logout-uris.ts#frontchannelLogoutUrisOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## invalidClientMetadata <!-- nextjs:app/_oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.ts#invalidClientMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## registerFrontchannelLogoutMetadata <!-- nextjs:app/_oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.ts#registerFrontchannelLogoutMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## registeredValueOf <!-- nextjs:app/_oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata.ts#registeredValueOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
<!-- なぜ変えたか、何に気をつけるかを書く（何を変えたかとどこに効くかは地図が出す） -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## authorizationResponseExtrasOf <!-- hono:oidc-provider/features/feature.ts#authorizationResponseExtrasOf -->

有効な機能の `session.authorizationResponse` を機能の順に呼び、返ったパラメーターを一つにまとめ、Cookie をつないで返す。
同じ名前のパラメーターは、後の機能の値で上書きする。
フックが投げたエラーは呼び出し側へそのまま投げるので、`session_state` を作れないときは、成功の応答を返さずに認可の処理が失敗する。

## authorizationResponseExtrasOf <!-- nextjs:app/_oidc-provider/features/feature.ts#authorizationResponseExtrasOf -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## sessionResponseExtrasOf <!-- hono:oidc-provider/session-response.ts#sessionResponseExtrasOf -->

成功の認可レスポンスを組み立てる場所から、有効な機能（`features/enabled.ts`）のフックを読むための関数である。
レスポンスタイプのハンドラのモジュールは `enabled.ts` を読めない（読むと、機能の `feature.ts` との間で読み込みが循環する）ので、ハンドラには `issueAuthorizationCodeResponse()` がこの関数で求めた値を渡す。
セッション ID が無いセッション（`sessionId` を返さない `sessionResolver` に差し替えた OP）では、機能を呼ばずに空の値を返す。`session_state` はブラウザのセッションの状態なので、セッション ID が無ければ計算できない。

## sessionResponseExtrasOf <!-- nextjs:app/_oidc-provider/session-response.ts#sessionResponseExtrasOf -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## buildSuccessResponse <!-- hono:oidc-provider/endpoints/authorize/outcome.ts#buildSuccessResponse -->

認可コードの成功の応答に、機能が足すパラメーター（`session_state`）を足せるようにした。
足すパラメーターは `code` と `state` の前に置くので、同じ名前があっても `code` と `state` の値が勝つ。
レスポンスモード（クエリ、フラグメント、form_post、JARM）で符号化する前に足すので、JARM では JWT の中に入る。

## buildSuccessResponse <!-- nextjs:app/_oidc-provider/endpoints/authorize/outcome.ts#buildSuccessResponse -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## issueAuthorizationCodeResponse <!-- hono:oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse -->

画面を挟まずに返す成功の応答（SSO と `prompt=none`）に、機能が足すパラメーターと Cookie を付ける。
認可コードの応答では `buildSuccessResponse()` に渡し、Cookie を結果の `cookies` で返す。
Implicit と Hybrid のハンドラには、`AuthorizationResponseInput.extras` として渡す。
`consent_required` などのエラーの応答には何も足さない（台帳のケース「エラーの応答の session_state」の案 A）。

## issueAuthorizationCodeResponse <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## respond <!-- hono:oidc-provider/endpoints/authorize/page.ts#respond -->

`issueAuthorizationCodeResponse()` が成功の応答に付けた Cookie（ブラウザ状態の Cookie）を、クライアントへ返す HTTP の応答に付ける。
これまでの成功の応答は Cookie を持たなかったので、`respondToClient()` に渡していなかった。

テストを変えない理由: この関数は Hono のハンドラの中の関数で、関数を名指すテストは無い。`page.test.ts` の、ブラウザを認可コードとともにクライアントへ戻すテストと form_post のテストに、`session_state` とブラウザ状態の Cookie の期待を足し、Cookie を確かめるテストを一つ足した。

## respond <!-- nextjs:app/authorize/route.ts#respond -->

Hono の `respond()`（`endpoints/authorize/page.ts`）と同じく、成功の応答に付いた Cookie を、クライアントへ返す HTTP の応答に付ける。

テストを変えない理由: Route Handler の中の関数で、関数を名指すテストは無い。`authorize/route.test.ts` の、画面を挟まずに認可コードを返すテストに、`session_state` と `Set-Cookie` の期待を足した。

## submitConsent <!-- hono:oidc-provider/endpoints/consent/pipeline.ts#submitConsent -->

`[build-authorization-response]` のブロックが、`buildConsentRedirect()` の代わりに `buildApprovedConsentRedirect()` を呼ぶ。同意の後に返す認可コードの成功の応答に、機能が足すパラメーターと Cookie が付く。
パイプラインは base のモジュール（`session-response.ts`）を読み込めない（`lint-import-boundaries` の規則）ので、フックはステップの中で読む。

## submitConsent <!-- nextjs:app/consent/pipeline.ts#submitConsent -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

テストを変えない理由: Next.js の同意の処理には、この関数を名指すテストが無い。同じコードの Hono の `submitConsent()` のテスト（`consent/pipeline.test.ts`）で、承認したときに `session_state` と Cookie が付き、拒んだときに付かないことを確かめた。

## buildConsentRedirect <!-- hono:oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildConsentRedirect -->

呼び出し側が渡した Cookie を、トランザクションの Cookie を消す Cookie の後に付ける引数を足した。
既定は空の配列なので、拒んだときの応答（`deny-authorization.ts`）は変わらない。
ステップの関数は `buildApprovedConsentRedirect()` に替わり、この関数は、承認と拒否の両方の応答を作る関数として残る。

## buildApprovedConsentRedirect <!-- hono:oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildApprovedConsentRedirect -->

`build-authorization-response` のステップの関数である。機能のフック（`sessionResponseExtrasOf()`）を読み、返ったパラメーターと Cookie を加えて `buildConsentRedirect()` を呼ぶ。
フックを `buildConsentRedirect()` の中で読まないのは、`buildConsentRedirect()` がエンドユーザーの拒んだときの `access_denied` の応答も作るからである。エラーの応答には `session_state` を付けない（台帳のケース「エラーの応答の session_state」の案 A）。
返ったパラメーターは `code` と `state` の前に置くので、同じ名前があっても `code` と `state` の値が勝つ。

## buildConsentRedirect <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildConsentRedirect -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

テストを変えない理由: Next.js のツリーには、この関数のテストが無い。同じ内容のファイルの Hono の関数のテスト（`build-authorization-response.test.ts`）に、渡した Cookie を付けるテストを足した。

## buildApprovedConsentRedirect <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildApprovedConsentRedirect -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

テストを変えない理由: Next.js のツリーには、このステップのテストが無い。同じ内容のファイルの Hono の関数に、テストを 3 つ足した（`build-authorization-response.test.ts`）。

## issueImplicitConsentResponse <!-- hono:oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse -->

同意の後に返す Implicit Flow の成功の応答に、機能が足すパラメーターと Cookie を付ける。
パラメーターはトークンの前に置くので、同じ名前があってもトークンの値が勝つ。トークンを発行できずに返すエラーの応答には、何も足さない。

## issueImplicitConsentResponse <!-- nextjs:app/_oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## issueHybridConsentResponse <!-- hono:oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

同意の後に返す Hybrid Flow の成功の応答に、機能が足すパラメーターと Cookie を付ける。
パラメーターは認可コードとトークンの前に置くので、同じ名前があっても発行した値が勝つ。発行できずに返すエラーの応答には、何も足さない。

## issueHybridConsentResponse <!-- nextjs:app/_oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## computeSessionState <!-- hono:oidc-provider/features/session-management/session-state.ts#computeSessionState -->

`session_state` を、`client_id`、オリジン、ブラウザ状態、ソルトを空白でつないだ文字列の SHA-256 の 16 進数に、`.` とソルトを続けた値で返す（Session Management 1.0 §2、§3.2 の例と同じ式）。
check_session_iframe のスクリプトは、同じ式を ES5 で書いた SHA-256 で計算し直す。二つが同じ値を出すことは、`check-session-iframe.test.ts` で確かめた。

## computeSessionState <!-- nextjs:app/_oidc-provider/features/session-management/session-state.ts#computeSessionState -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## originOf <!-- hono:oidc-provider/features/session-management/session-state.ts#originOf -->

redirect_uri のオリジンを返す。`session_state` の計算と、check_session_iframe に届いたメッセージの送り主の確認の両方で使う。
`http` と `https` 以外のスキームでは `null` を返し、`session_state` は文字列 `null` をオリジンとして計算する。

## originOf <!-- nextjs:app/_oidc-provider/features/session-management/session-state.ts#originOf -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## browserStateOf <!-- hono:oidc-provider/features/session-management/browser-state.ts#browserStateOf -->

ブラウザ状態は、セッション ID に `browser-state:` を付けた文字列の SHA-256 である（台帳の「OP のブラウザ状態の置き場所」で合意した案 A）。
スクリプトが読む Cookie にセッション ID をそのまま入れると、Cookie を読めたスクリプトがそのエンドユーザーとして SSO を受けられる。`sid` とも違う値にして、クライアントに渡った `sid` と結び付けられないようにした。

## browserStateOf <!-- nextjs:app/_oidc-provider/features/session-management/browser-state.ts#browserStateOf -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## buildBrowserStateCookie <!-- hono:oidc-provider/features/session-management/browser-state.ts#buildBrowserStateCookie -->

check_session_iframe のスクリプトが読むので `HttpOnly` を付けず、ほかのサイトのページの iframe にも渡るように `SameSite=None; Secure` を付ける。
`Max-Age` を付けず、セッションの Cookie と同じくブラウザを閉じるまで残す。

## buildBrowserStateCookie <!-- nextjs:app/_oidc-provider/features/session-management/browser-state.ts#buildBrowserStateCookie -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## sessionStateResponseOf <!-- hono:oidc-provider/features/session-management/browser-state.ts#sessionStateResponseOf -->

機能の `session.authorizationResponse` である。ソルトは応答ごとに 16 バイトの乱数で作る。
`session_state` のオリジンは、応答を返す redirect_uri のオリジンである。

## sessionStateResponseOf <!-- nextjs:app/_oidc-provider/features/session-management/browser-state.ts#sessionStateResponseOf -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## overwriteBrowserState <!-- hono:oidc-provider/features/session-management/browser-state.ts#overwriteBrowserState -->

機能の `session.ended` である。ログアウトの後、ブラウザ状態の Cookie を消さずに新しい乱数の値で上書きする。
消すと、iframe は Cookie を読めないブラウザ（サードパーティの Cookie を拒むブラウザ）と区別できずに `error` を返す（§5.1）。上書きすれば、終えたセッションの `session_state` に `changed` を返せる。

## overwriteBrowserState <!-- nextjs:app/_oidc-provider/features/session-management/browser-state.ts#overwriteBrowserState -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## renderCheckSessionPage <!-- hono:oidc-provider/features/session-management/endpoints/check-session/steps/render-check-session-page.ts#renderCheckSessionPage -->

check_session_iframe のページを返す。ページは ES5 のインラインのスクリプトだけを持つ（`check-session-iframe.ts`）。
OIDF の Conformance Suite のブラウザ（HtmlUnit）でも動くように、`let`、`const`、アロー関数、テンプレートリテラルを使わず、SHA-256 も `crypto.subtle` を使わずに計算する。

## renderCheckSessionPage <!-- nextjs:app/_oidc-provider/features/session-management/endpoints/check-session/steps/render-check-session-page.ts#renderCheckSessionPage -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## checkMessageOrigin <!-- hono:oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin.ts#checkMessageOrigin -->

iframe に届いたメッセージの送り主のオリジンが、クライアントの redirect_uri のどれかのオリジンかを確かめる（§3.2 の「送り主のオリジンを確かめる」）。
`session_state` は応答を受け取った redirect_uri のオリジンで計算するので、ほかのオリジンからのメッセージには、iframe が計算せずに `error` を返す。
スクリプトはクライアントとオリジンの組ごとに答えを覚えるので、同じ組では一度だけ尋ねる。

## checkMessageOrigin <!-- nextjs:app/_oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin.ts#checkMessageOrigin -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## originCheckInputOf <!-- hono:oidc-provider/features/session-management/request.ts#originCheckInputOf -->

`GET /session/check/origin` のクエリから `client_id` と `origin` を取り出す。確かめるのはステップの `checkMessageOrigin()` である。

## originCheckInputOf <!-- nextjs:app/_oidc-provider/features/session-management/request.ts#originCheckInputOf -->

Hono のツリーの同じ関数と同じ変更である（同じ内容のファイル）。

## handleCheckSessionPage <!-- hono:oidc-provider/features/session-management/endpoints/check-session/page.ts#handleCheckSessionPage -->

check_session_iframe のページを `Cache-Control: no-store` で返す。
どのサイトのページにも埋め込めるように、`X-Frame-Options` も CSP の `frame-ancestors` も付けない。

## handleOriginCheck <!-- hono:oidc-provider/features/session-management/endpoints/check-session/page.ts#handleOriginCheck -->

オリジンが一致すれば 204 を、一致しなければ 403 を、どちらもボディなしで返す。
クライアントの redirect_uri が変わったときに古い答えを使わせないように、`Cache-Control: no-store` を付ける。

## GET <!-- nextjs:app/(session-management)/session/check/route.ts#GET -->

Hono の `handleCheckSessionPage()` と同じ応答を返す。
署名鍵を使えないときは、ほかの Route Handler と同じく 503 の `server_error` を返す（Hono では、どのエンドポイントもリクエストの前処理で同じ 503 を返す）。

## GET <!-- nextjs:app/(session-management)/session/check/origin/route.ts#GET -->

Hono の `handleOriginCheck()` と同じ応答を返す。署名鍵を使えないときは 503 の `server_error` を返す。

## isRegistrableFrontChannelLogoutUri <!-- hono:oidc-provider/features/frontchannel-logout/logout-uri.ts#isRegistrableFrontChannelLogoutUri -->

`frontchannel_logout_uri` として登録できる値かを答える純粋な関数である。同じ機能の `registerFrontchannelLogoutMetadata()` が `POST /register` で使う。
Front-Channel Logout 1.0 §2 の MUST（絶対 URI、スキーム・ホスト・ポートが登録する `redirect_uris` のどれかと同じ）に加えて、フラグメントを含む URI を拒む。
スキームは `https` に限り、`http` は呼び出し元が `allowHttp` を渡したときだけ認める。雛形は機密クライアントの登録にだけ `allowHttp` を渡し、公開クライアントには `http` の URI を登録させない。

## isRegistrableFrontChannelLogoutUri <!-- nextjs:app/_oidc-provider/features/frontchannel-logout/logout-uri.ts#isRegistrableFrontChannelLogoutUri -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## buildFrontChannelLogoutUri <!-- hono:oidc-provider/features/frontchannel-logout/logout-uri.ts#buildFrontChannelLogoutUri -->

iframe の `src` に描く RP のログアウトの URI を作る純粋な関数である。同じ機能の `frontchannelLogoutUrisOf()` が、`session.ended` のフックから使う。
§2 は `iss` と `sid` の片方だけを付けることを禁じるので、片方だけを渡すと `TypeError` を投げる。登録された URI のクエリは残し、二つを後ろに足す。

## buildFrontChannelLogoutUri <!-- nextjs:app/_oidc-provider/features/frontchannel-logout/logout-uri.ts#buildFrontChannelLogoutUri -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## parseEndSessionRequest <!-- hono:oidc-provider/features/rp-initiated-logout/end-session-request.ts#parseEndSessionRequest -->

ログアウトのリクエスト（GET のクエリか POST のフォーム）から、`id_token_hint`、`client_id`、`post_logout_redirect_uri`、`state`、`logout_hint`、`ui_locales` を取り出す（RP-Initiated Logout 1.0 §2）。同じ機能の `processEndSessionRequest()` が使う。
main の `experimental:rp-initiated-logout/request.ts` から、処理を変えずに移した。

## parseEndSessionRequest <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/end-session-request.ts#parseEndSessionRequest -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## nonEmpty <!-- hono:oidc-provider/features/rp-initiated-logout/end-session-request.ts#nonEmpty -->

`parseEndSessionRequest()` が、空文字列のパラメーターを値なしとして扱うために使う。空の `id_token_hint` を「ヒントあり」と数えないためである。
main の `experimental:rp-initiated-logout/request.ts` から、処理を変えずに移した。

## nonEmpty <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/end-session-request.ts#nonEmpty -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## extractIdTokenHintAudience <!-- hono:oidc-provider/features/rp-initiated-logout/end-session-request.ts#extractIdTokenHintAudience -->

`client_id` のないリクエストで、`id_token_hint` を検証するときに期待する `aud` を、署名を検証する前のペイロードから決める（RP-Initiated Logout 1.0 §2）。値は候補にすぎず、信頼してよいかは core の `validateIdTokenHint()` が決める。同じ機能の `processEndSessionRequest()` が使う。
main の `experimental:rp-initiated-logout/request.ts` から、処理を変えずに移した。

## extractIdTokenHintAudience <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/end-session-request.ts#extractIdTokenHintAudience -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## parseBase64UrlJson <!-- hono:oidc-provider/features/rp-initiated-logout/end-session-request.ts#parseBase64UrlJson -->

`extractIdTokenHintAudience()` が、ヒントのペイロードを base64url の JSON オブジェクトとして読むために使う。読めない値には例外を投げ、呼び出し側はヒントを無効として扱う。
main の `experimental:rp-initiated-logout/request.ts` から、処理を変えずに移した。

## parseBase64UrlJson <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/end-session-request.ts#parseBase64UrlJson -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## decideLogoutFlow <!-- hono:oidc-provider/features/rp-initiated-logout/decision.ts#decideLogoutFlow -->

確認画面を出すかと、ヒントで確かめたクライアントを決める純粋な関数である（RP-Initiated Logout 1.0 §2）。同じ機能の `processEndSessionRequest()` が使う。
main の `experimental:rp-initiated-logout/decision.ts` から、処理を変えずに移した。
JSDoc は、移す前に、登録されていない `post_logout_redirect_uri` を確認画面で扱うことに合わせて書き換えた。

## decideLogoutFlow <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/decision.ts#decideLogoutFlow -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。

## resolvePostLogoutRedirect <!-- hono:oidc-provider/features/rp-initiated-logout/redirect.ts#resolvePostLogoutRedirect -->

送られた `post_logout_redirect_uri` が登録値と文字列で完全に一致し、ヒントでクライアントを確かめたときだけ、`state` を付けた戻り先を返す（RP-Initiated Logout 1.0 §3）。同じ機能の `processEndSessionRequest()` が使う。
main の `experimental:rp-initiated-logout/redirect.ts` から、処理を変えずに移した。
JSDoc は、移す前に、登録されていない `post_logout_redirect_uri` を確認画面で扱うことに合わせて書き換えた。

## resolvePostLogoutRedirect <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/redirect.ts#resolvePostLogoutRedirect -->

Hono のツリーの同じ関数と同じ内容である（同じ内容のファイル）。
