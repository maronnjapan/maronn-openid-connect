# ログイン方式を差し替えられるようにし、多要素認証に対応する

ログインの手順を、アプリが渡したログイン方式（`loginMethods`）で組み立てるようにし、ログインを終えてよいかを、アプリの判定関数（`loginPolicy`）に聞くようにした。
どちらも渡さない OP は、前と同じ方式でログインする。使えるのはパスワードと、有効にしていれば Google である。

- `loginMethods`: ログイン画面に出す方式の一覧。渡すと、既定のパスワードの代わりになる
- `loginMethodViews`: 方式ごとのフォームを描く関数の一覧
- `loginPolicy`: 方式を一つ済ませるたびに呼ばれ、ログインを終えるか、次にどの方式を求めるかを答える関数

TOTP とパスキーのコードは、CLI が生成するファイルに入れていない。
ドキュメントサイトのガイド「ログイン方式と多要素認証」に、そのまま写して使える例を載せた。

対応の記録は、台帳の `login-methods-and-mfa` にある。

## 生成し直すときに確かめること

- 判定関数を使う OP は、SQL のデータベースの `browser_sessions` に `login_methods` の列を足す。使わない OP は、列が無くても動く
- 判定関数を足すと、それより前に作ったセッションはログイン済みとして扱われない。済ませた方式の記録が無いためである
- ログイン画面を差し替えている OP（`views.loginPage`）は、`offersPassword` が `false` のときに、パスワードのフォームを出さないようにする
- 前の版で書き出した `--flow` の文書には `decide-login-completion` のステップが無いので、そのまま渡すと生成に失敗する。書き出し直して、編集を写す

## configuredLoginMethods, loginMethodsFor, createProviderDependencies <!-- hono:oidc-provider/endpoints/login/login-method.ts#configuredLoginMethods nextjs:app/_oidc-provider/endpoints/login/login-method.ts#configuredLoginMethods hono:oidc-provider/app.ts#loginMethodsFor nextjs:app/_oidc-provider/app.ts#loginMethodsFor hono:oidc-provider/app.ts#createProviderDependencies nextjs:app/_oidc-provider/app.ts#createProviderDependencies -->

`loginMethods` を渡さない OP では、既定のパスワードだけの一覧を使う。
有効にした機能の方式（Google ログイン）は、その後ろに足す。

- どの方式で認証するかは、フォームの `login_method` に入る `id` で決まる。同じ `id` が二つあると決められないので、例外を投げる

## loginMethodViewsFor, loginMethodViewOf, createProvider, handlePage <!-- hono:oidc-provider/app.ts#loginMethodViewsFor nextjs:app/_oidc-provider/app.ts#loginMethodViewsFor hono:oidc-provider/endpoints/login/login-method-view.ts#loginMethodViewOf nextjs:app/_oidc-provider/endpoints/login/login-method-view.ts#loginMethodViewOf hono:oidc-provider/app.ts#createProvider nextjs:app/_oidc-provider/handle.ts#handlePage -->

方式の処理（`LoginMethod`）と、フォームを描く関数（`LoginMethodView`）を分けて受け取る。
処理のコードは Hono と Next.js で同じだが、JSX の種類が違うためである。

- アプリの描画を、機能の描画より先に並べる。同じ `id` なら先にあるものを使うので、アプリは Google のボタンも差し替えられる
- 描画の無い方式は、隠さずに例外を投げる。隠すと、エンドユーザーは先へ進めないログイン画面に着く

## LoginMethodForm <!-- hono:oidc-provider/endpoints/login/login-method-form.tsx#LoginMethodForm nextjs:app/_oidc-provider/endpoints/login/login-method-form.tsx#LoginMethodForm -->

`transaction_id`、`csrf_token`、`login_method` の隠しフィールドを、どの方式のフォームにも同じように入れるために足した。
パスワードのフォームも、この関数で描く。

- アプリがフォームを自分で書くときも、この 3 つを送る。`transaction_id` か `csrf_token` が違うフォームは、どの方式でも受け付けない

## isLoginMethodOffered <!-- hono:oidc-provider/endpoints/login/login-method.ts#isLoginMethodOffered nextjs:app/_oidc-provider/endpoints/login/login-method.ts#isLoginMethodOffered -->

判定関数が求めていない方式を、画面に出さず、送られても受け付けないために足した。
画面を描くところと送信を受けるところが同じ関数を使うので、画面に出していない方式は、フォームを書き換えて送っても受け付けない。

## loginMethodInputOf, loginChallengeOf <!-- hono:oidc-provider/endpoints/login/login-method.ts#loginMethodInputOf nextjs:app/_oidc-provider/endpoints/login/login-method.ts#loginMethodInputOf hono:oidc-provider/login-progress.ts#loginChallengeOf nextjs:app/_oidc-provider/login-progress.ts#loginChallengeOf -->

方式に渡す値を、画面を描くときと送信を確かめるときで同じにするために足した。

- `challenge` は、トランザクションの値から計算する。画面を表示するたびに乱数を保存しなくて済む
- 認証に失敗したときと、方式を済ませたときには、`challenge` が新しい値に変わる。前の値に署名したものをもう一度送っても、検証に失敗する

## authenticateWithPassword, createPasswordLogin, completedPasswordLogin, offersPasswordLogin <!-- hono:oidc-provider/endpoints/login/password-login.ts#authenticateWithPassword nextjs:app/_oidc-provider/endpoints/login/password-login.ts#authenticateWithPassword hono:oidc-provider/endpoints/login/password-login.ts#createPasswordLogin nextjs:app/_oidc-provider/endpoints/login/password-login.ts#createPasswordLogin hono:oidc-provider/endpoints/login/password-login.ts#completedPasswordLogin nextjs:app/_oidc-provider/endpoints/login/password-login.ts#completedPasswordLogin hono:oidc-provider/endpoints/login/password-login.ts#offersPasswordLogin nextjs:app/_oidc-provider/endpoints/login/password-login.ts#offersPasswordLogin -->

パスワードの検証を、ほかの方式と同じ `LoginMethod` の形にした。`amr` の値は `pwd` である（RFC 8176 §2）。

- 方式の値 `passwordLogin` は、戻り値の型を `LoginMethod` と書いた `createPasswordLogin()` で作る。定数に直接書くと、地図は `/login` からパスワードの検証まで辿れない
- `offersPasswordLogin()` は、デバイスと CIBA の画面が使う。`loginMethods` からパスワードを外した OP で、この 2 つの画面だけがパスワードを受け付ける状態を避ける
- `completedPasswordLogin()` は、この 2 つの画面が、済ませた方式の記録を作るのに使う

## submitLogin <!-- hono:oidc-provider/endpoints/login/pipeline.ts#submitLogin nextjs:app/_oidc-provider/endpoints/login/pipeline.ts#submitLogin -->

エンドユーザーの認証とセッションの確立の間に、ログインを終えてよいかを決めるステップ（`decide-login-completion`）を足した。

- 判定関数が終えてよいと答えるまで、後ろのステップへ進まない。途中のブラウザにはセッションの Cookie を渡さないので、パスワードだけを済ませた状態で、ほかのクライアントにログインすることはできない
- `authenticate-user` の後に差し込んだ関数（`steps.config.ts`）は、方式を一つ済ませるたびに動く。ログインを終えたときに 1 回だけ動かす関数は、`establish-session` の後に差し込む

## authenticateEndUser <!-- hono:oidc-provider/endpoints/login/steps/authenticate-user.ts#authenticateEndUser nextjs:app/_oidc-provider/endpoints/login/steps/authenticate-user.ts#authenticateEndUser -->

認証を、フォームの `login_method` が指す方式の `authenticate()` に任せるようにした。

- `login_method` の無いフォームは、パスワードのフォームとして扱う。前からある差し替えたログイン画面が、直さなくても動くようにするためである
- いま選べない方式の送信は、失敗に数えず、ログイン画面に戻す。古いタブのフォームを送っただけで、試せる回数が減ることはない
- 方式が `continue` を返したら、`state` をトランザクションに残して画面に戻す。コードを送ってから入力してもらう方式では、フォームの送信が 2 回要るためである

## decideLoginCompletion <!-- hono:oidc-provider/endpoints/login/steps/decide-login-completion.ts#decideLoginCompletion nextjs:app/_oidc-provider/endpoints/login/steps/decide-login-completion.ts#decideLoginCompletion -->

方式を一つ済ませるたびに、ログインを終えてよいかを判定関数に聞くために足した。

- 前の方式と違うエンドユーザーで認証したら、403 で断る。受け付けると、二人の方式を合わせて一つのログインができてしまう
- 選べる方式かどうかをここでも確かめるのは、Google のログインが `authenticateEndUser()` を呼ばないためである
- ログインを終えるときに、途中の状態を消し、済ませた方式を残す。同意の後に発行する認可コードに、`amr` を入れるためである

## createGoogleLoginMethod <!-- hono:oidc-provider/features/google-login/login-method.ts#createGoogleLoginMethod nextjs:app/_oidc-provider/features/google-login/login-method.ts#createGoogleLoginMethod -->

Google の方式の値 `googleLoginMethod` を、`createPasswordLogin()` と同じ形の関数で作るように直した。動きは変わらない。

`LoginMethod` の実装が 2 つとも地図に出るので、`/login` から `buildGoogleSignIn()` も辿れるようになる。

## completeGoogleLogin, verifyGoogleLoginCallback, signInWithGoogle <!-- hono:oidc-provider/features/google-login/endpoints/login-google/pipeline.ts#completeGoogleLogin nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/pipeline.ts#completeGoogleLogin hono:oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback.ts#verifyGoogleLoginCallback nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback.ts#verifyGoogleLoginCallback hono:oidc-provider/features/google-login/endpoints/login-google/page.ts#signInWithGoogle nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/pages.ts#signInWithGoogle -->

Google から戻ったときも、`/login` と同じ `decideLoginCompletion()` を呼ぶようにした。
判定関数は、Google でログインしたエンドユーザーにも、TOTP などの方式を続けて求められる。

- `verifyGoogleLoginCallback()` は、サブジェクトだけでなく、方式の `id` と `amr` も返す。次のステップに、`/login` と同じ形でエンドユーザーを渡すためである
- `amr` は空にした。Google がどの方法で認証したかを、OP は読み取っていない
- 次の方式が要るときは、`signInWithGoogle` がログイン画面へリダイレクトする

## describeLoginScreen, prepareLogin <!-- hono:oidc-provider/endpoints/login/steps/describe-login-screen.ts#describeLoginScreen nextjs:app/_oidc-provider/endpoints/login/steps/describe-login-screen.ts#describeLoginScreen hono:oidc-provider/endpoints/login/pipeline.ts#prepareLogin nextjs:app/_oidc-provider/endpoints/login/pipeline.ts#prepareLogin -->

ログイン画面に出す方式を、設定した順に `describe()` へ聞いて集めるようにした。

- `describe()` が `undefined` を返した方式は、画面に出さない。TOTP を登録していないエンドユーザーに、コードの欄を出さずに済む
- `describe()` は、フォームを受け取ったときにも呼ばれる。コードの送信のような処理を書くと、そのたびに動いてしまう

## establishBrowserSession <!-- hono:oidc-provider/endpoints/login/steps/establish-session.ts#establishBrowserSession nextjs:app/_oidc-provider/endpoints/login/steps/establish-session.ts#establishBrowserSession -->

済ませた方式を受け取り、判定関数のある OP でだけ、セッションに残すようにした。

- 記録を読むのは判定関数だけである。判定関数の無い OP でも残すと、`login_methods` の列が無いデータベースで、ログインが失敗してしまう
- デバイスと CIBA の画面も、この関数でセッションを作るようにした。記録を残す条件を、一か所で決めるためである

## loginRequestOf, loginSubmissionOf, googleLoginCallbackOf <!-- hono:oidc-provider/endpoints/login/request.ts#loginRequestOf nextjs:app/_oidc-provider/endpoints/login/request.ts#loginRequestOf hono:oidc-provider/endpoints/login/request.ts#loginSubmissionOf nextjs:app/_oidc-provider/endpoints/login/request.ts#loginSubmissionOf hono:oidc-provider/features/google-login/request.ts#googleLoginCallbackOf nextjs:app/_oidc-provider/features/google-login/request.ts#googleLoginCallbackOf -->

方式と判定関数が読む `request` を、リクエストから取り出すようにした。
`request` には Cookie のほかに、アプリが `customSessionRequestInputOf` で足した値が入る。
この値を使うと、IP アドレスや端末によって、求める方式を変えられる。

- `loginSubmissionOf()` は、フォームの項目をすべて `form` に入れる。どの項目を読むかは、方式だけが知っている

## showLogin, signIn, loginPageParams, loginScreenUrl, defaultLoginPage <!-- hono:oidc-provider/endpoints/login/page.tsx#showLogin hono:oidc-provider/endpoints/login/page.tsx#signIn hono:oidc-provider/endpoints/login/page.tsx#loginPageParams hono:oidc-provider/endpoints/login/page.tsx#loginScreenUrl hono:oidc-provider/views.tsx#defaultLoginPage -->

Hono のログイン画面に、いま選べる方式のフォームだけを並べるようにした。

- 次の方式が要るときは、`signIn` が画面を直接返さず、ログイン画面へリダイレクトする。画面を再読み込みしても、済ませた方式のフォームは送り直されない
- `offersPassword` を渡さずに既定の画面を描くと、前と同じようにパスワードのフォームが出る
- 出せる方式が一つも無いときは、アプリからやり直すよう画面に書く

## renderLoginPage, answerLoginPage, submitLoginForm, LoginMethods <!-- nextjs:app/_oidc-provider/endpoints/login/pages.tsx#renderLoginPage nextjs:app/_oidc-provider/endpoints/login/pages.tsx#answerLoginPage nextjs:app/_oidc-provider/endpoints/login/pages.tsx#submitLoginForm nextjs:app/_oidc-provider/endpoints/login/pages.tsx#LoginMethods -->

Hono の `showLogin` や `signIn` と同じ変更を、Next.js のページと Route Handler に入れた。

- 描画の関数には `Script`（`next/script`）も渡す。Google のように、外のスクリプトを読み込む方式で使う

## evaluateLoginPolicy, loginPolicyInputOf <!-- hono:oidc-provider/login-policy.ts#evaluateLoginPolicy nextjs:app/_oidc-provider/login-policy.ts#evaluateLoginPolicy hono:oidc-provider/login-policy.ts#loginPolicyInputOf nextjs:app/_oidc-provider/login-policy.ts#loginPolicyInputOf -->

判定関数に聞く処理を一つにまとめた。
ログイン、ログイン済みのセッション、デバイス、CIBA のどこから聞いても、答えの扱いは同じになる。

- 判定関数の無い OP では、いつも「終えてよい」と答える
- 済ませた方式の記録が無いときは、判定関数を呼ばずに「足りない」と答える。判定関数は、エンドユーザーが少なくとも一つの方式を済ませたものとして書ける
- 判定関数が、空の `next` や、設定に無い方式を答えたら、例外を投げる。続けると、エンドユーザーは先へ進めないログイン画面に着く

## sessionMeetsLoginPolicy, missingLoginMethodsError <!-- hono:oidc-provider/login-policy.ts#sessionMeetsLoginPolicy nextjs:app/_oidc-provider/login-policy.ts#sessionMeetsLoginPolicy hono:oidc-provider/login-policy.ts#missingLoginMethodsError nextjs:app/_oidc-provider/login-policy.ts#missingLoginMethodsError -->

デバイスと CIBA の画面が、承認を受け付ける前に、判定関数に聞くために足した。

- この 2 つの画面にはパスワードの欄しかないので、足りない方式をその場では求められない。403 の画面で、アプリからログインし直すよう案内する

## loginProgressOf, saveLoginProgress, saveCompletedLogin, completedLoginMethodsOf, putTransaction <!-- hono:oidc-provider/login-progress.ts#loginProgressOf nextjs:app/_oidc-provider/login-progress.ts#loginProgressOf hono:oidc-provider/login-progress.ts#saveLoginProgress nextjs:app/_oidc-provider/login-progress.ts#saveLoginProgress hono:oidc-provider/login-progress.ts#saveCompletedLogin nextjs:app/_oidc-provider/login-progress.ts#saveCompletedLogin hono:oidc-provider/login-progress.ts#completedLoginMethodsOf nextjs:app/_oidc-provider/login-progress.ts#completedLoginMethodsOf hono:oidc-provider/login-progress.ts#putTransaction nextjs:app/_oidc-provider/login-progress.ts#putTransaction -->

途中のログインの状態と、済ませた方式を、認可のトランザクションに残すために足した。

- 置き場所を、前からあるトランザクションのストアにした。トランザクションは、ログインを始めたブラウザの Cookie に結び付いていて、期限が切れれば消える
- SQL のストアは、知らない項目を JSON の列に入れるので、列を足さずに済む
- 保存し直しても、トランザクションの有効期限は延ばさない

## loginAmrOf <!-- hono:oidc-provider/session.ts#loginAmrOf nextjs:app/_oidc-provider/session.ts#loginAmrOf -->

済ませた方式の `amr` を一つの一覧にして、`acrResolver` に渡すために足した。

- 記録が無いセッションでは、空の一覧ではなく `undefined` を返す。`acrResolver` は、使った方式が分からないときと、`amr` を示さない方式だけを使ったときを見分けられる
- 二つの方式を使っても、`mfa` は足さない。ID トークンに入れる値は、これまでどおり `acrResolver` が決める

## buildAuthorizationCodeData, createAuthorizationCode, buildValidatedAuthorizationCodeRequest, resolveAcrAmr, issueAuthorizationCodeResponse, issueConsentedAuthorizationCode, resolveTokenAcrAmr <!-- core:authorization-code.ts#buildAuthorizationCodeData core:authorization-code.ts#createAuthorizationCode core:authorization-code-grant.ts#buildValidatedAuthorizationCodeRequest core:token-response.ts#resolveAcrAmr hono:oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse nextjs:app/_oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse hono:oidc-provider/endpoints/consent/steps/issue-authorization-code.ts#issueConsentedAuthorizationCode nextjs:app/_oidc-provider/endpoints/consent/steps/issue-authorization-code.ts#issueConsentedAuthorizationCode hono:oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr nextjs:app/_oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr -->

ログインで使った `amr` を認可コードに入れ、トークンエンドポイントの `acrResolver` まで届けるようにした。
トークンリクエストはクライアントから届くので、そこではブラウザのセッションを読めない。

- 使った方式が分からないときは、認可コードにも `acrResolver` の引数にも `amr` を入れない
- ID トークンに入れるのは、これまでどおり `acrResolver` が返した値だけである

## issueImplicitTokens, resolveImplicitAcrAmr, issueHybridTokens, issueImplicitConsentResponse, issueHybridConsentResponse <!-- hono:oidc-provider/features/implicit-flow/tokens.ts#issueImplicitTokens nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#issueImplicitTokens hono:oidc-provider/features/implicit-flow/tokens.ts#resolveImplicitAcrAmr nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#resolveImplicitAcrAmr hono:oidc-provider/features/hybrid-flow/tokens.ts#issueHybridTokens nextjs:app/_oidc-provider/features/hybrid-flow/tokens.ts#issueHybridTokens hono:oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse nextjs:app/_oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse hono:oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse nextjs:app/_oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

認可エンドポイントが ID トークンを返すフローでも、`acrResolver` に同じ `amr` を渡すようにした。
どのフローでログインしても、ID トークンの `acr` と `amr` が同じ決め方になる。

## resolvePromptNoneSession <!-- core:auth-transaction.ts#resolvePromptNoneSession -->

セッションを、アプリの型（`ProviderSession`）のまま返せるように、型引数を足した。
`prompt=none` の処理が、セッションに残した方式を読むためである。実行時の動作は変えていない。

## completePromptNoneRequest <!-- hono:oidc-provider/endpoints/authorize/steps/authenticate-silently.ts#completePromptNoneRequest nextjs:app/_oidc-provider/endpoints/authorize/steps/authenticate-silently.ts#completePromptNoneRequest -->

セッションが済ませた方式が足りないときに、`login_required` を返すようにした。
足りない方式を求めるには画面が要るので、`prompt=none` では求められない（OIDC Core 1.0 §3.1.2.1）。

- 判定関数に聞くのは、`id_token_hint` を確かめた後である。クライアントが指すエンドユーザーと違う人について聞かないようにした

## reuseExistingSession <!-- hono:oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession nextjs:app/_oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession -->

ログイン済みのブラウザでも、セッションを使い回す前に、判定関数に聞くようにした。
求める方式は、クライアントや `acr_values` によって変わるためである。

- 足りないときは、セッションが済ませた方式を引き継ぎ、残りの方式だけを求める。人と合意した振る舞いである（台帳の `ask-only-missing-methods`）
- 書き込む前に、トランザクションをストアから読み直す。引数の `transaction` には、保存するときに足した値（レスポンスモードなど）が無い

## requireAuthenticatedSubject, submitConsent <!-- hono:oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts#requireAuthenticatedSubject nextjs:app/_oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts#requireAuthenticatedSubject hono:oidc-provider/endpoints/consent/pipeline.ts#submitConsent nextjs:app/_oidc-provider/endpoints/consent/pipeline.ts#submitConsent -->

同意の後に発行する認可コードへ `amr` を入れるために、済ませた方式をトランザクションから読むようにした。
ログインの結果を渡すストア（`authSessionStore`）に入れないのは、SQL の `auth_users` に列を足さずに済ませるためである。

## createProviderStores, createStoreResolvers <!-- hono:oidc-provider/db/kv/stores.ts#createProviderStores nextjs:app/_oidc-provider/db/kv/stores.ts#createProviderStores hono:oidc-provider/db/sql/stores.ts#createProviderStores nextjs:app/_oidc-provider/db/sql/stores.ts#createProviderStores hono:oidc-provider/resolvers.ts#createStoreResolvers nextjs:app/_oidc-provider/resolvers.ts#createStoreResolvers -->

ブラウザのセッションに、済ませた方式（`login_methods`）を残せるようにした。
置き場所を `browser_sessions` の列にしたのは、人と合意した設計である（台帳の `session-record-place`）。

- SQL では、`login_methods` の列が無いデータベースでも、判定関数を使わない OP が動くようにした。読むときは列の名前を挙げず、記録の無いセッションを書くときは、この列を使わない
- 記録の無いセッションを書く前に、同じ ID の行を消す。前のセッションの記録が残ると、済ませていない方式を済ませたことになる

## acrResolver <!-- nextjs:app/_oidc-provider/provider.ts#acrResolver -->

生成する `provider.ts` の例で、使った方式の `amr` を ID トークンに入れるようにした。
使った方式が分からないときは、前と同じ `pwd` を返す。

## submitDeviceUserCode, submitDeviceLogin, submitDeviceDecision <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.ts#submitDeviceUserCode nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.ts#submitDeviceUserCode hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login.ts#submitDeviceLogin nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login.ts#submitDeviceLogin hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.ts#submitDeviceDecision nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.ts#submitDeviceDecision -->

デバイスの承認を受け付ける前に、判定関数に聞くようにした。
パスワードだけのセッションで承認できると、ブラウザのログインで求めた方式を済ませずに、トークンを受け取れてしまう。

- 方式が足りないときに断ることは、人と合意した振る舞いである（台帳の `refuse-approval-without-enough-methods`）
- 承認画面を出すときと、承認を受けるときの両方で聞く。画面を出した後に、ブラウザのセッションが別のものに替わっていることがある
- 拒否は、方式が足りなくても受け付ける。デバイスには何も渡らないためである

## listPendingRequests, prepareCibaDevice, submitCibaLogin, submitCibaDecision <!-- hono:oidc-provider/features/ciba/endpoints/ciba/outcome.ts#listPendingRequests nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/outcome.ts#listPendingRequests hono:oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#prepareCibaDevice nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#prepareCibaDevice hono:oidc-provider/features/ciba/endpoints/ciba/steps/submit-login.ts#submitCibaLogin nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/submit-login.ts#submitCibaLogin hono:oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.ts#submitCibaDecision nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.ts#submitCibaDecision -->

CIBA の承認でも、デバイスと同じ理由で、判定関数に聞くようにした。

- 一覧の画面を 403 にするのは、待っているリクエストのうち、承認できるものが一つも無いときだけである。リクエストごとにクライアントとスコープが違うので、承認のときに、もう一度リクエストごとに聞く
- `submitCibaDecision()` は、そのエンドユーザー宛てのリクエストについてだけ聞く。ほかのエンドユーザー宛てのリクエストは、前からある検査が断る

## cibaDeviceRequestOf, cibaLoginSubmissionOf, cibaDecisionSubmissionOf, deviceUserCodeSubmissionOf, deviceLoginSubmissionOf, deviceDecisionSubmissionOf <!-- hono:oidc-provider/features/ciba/request.ts#cibaDeviceRequestOf nextjs:app/_oidc-provider/features/ciba/request.ts#cibaDeviceRequestOf hono:oidc-provider/features/ciba/request.ts#cibaLoginSubmissionOf nextjs:app/_oidc-provider/features/ciba/request.ts#cibaLoginSubmissionOf hono:oidc-provider/features/ciba/request.ts#cibaDecisionSubmissionOf nextjs:app/_oidc-provider/features/ciba/request.ts#cibaDecisionSubmissionOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceUserCodeSubmissionOf nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceUserCodeSubmissionOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceLoginSubmissionOf nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceLoginSubmissionOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceDecisionSubmissionOf nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceDecisionSubmissionOf -->

デバイスと CIBA の画面でも、判定関数に渡す `request` を取り出すようにした。
`/login` で聞くときと同じ値を渡さないと、IP アドレスなどで判定する関数が、この 2 つの画面でだけ違う答えを返すことになる。

## showCibaDevice, signInCiba, decideCiba, submitUserCode, signInDevice, decideDevice <!-- hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#showCibaDevice hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#signInCiba hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#decideCiba hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#submitUserCode hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#signInDevice hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#decideDevice nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#showCibaDevice nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#signInCiba nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#decideCiba nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#submitUserCode nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#signInDevice nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#decideDevice -->

リクエストから値を取り出す関数に、`edge` を渡すようにした。
アプリの `customSessionRequestInputOf` が、`edge` にあるためである。
