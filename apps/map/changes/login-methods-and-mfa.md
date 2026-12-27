# ログイン方式を差し替えられるようにし、多要素認証に対応する

ログインの手順を、アプリが渡したログイン方式（`loginMethods`）で組み立てるようにし、ログインを終えてよいかを、アプリの判定関数（`loginPolicy`）に聞くようにした。
どちらも渡さない OP は、前と同じ方式でログインする。使えるのはパスワードと、有効にしていれば Google である。

- `loginMethods`: ログイン画面に出す方式の一覧。渡すと、既定のパスワードの代わりになる
- `loginMethodViews`: 方式ごとのフォームを描く関数の一覧
- `loginPolicy`: 方式を一つ済ませるたびに呼ばれ、ログインを終えるか、次にどの方式を求めるかを答える関数

デバイスフローの `/device` と CIBA の `/ciba` も、自分のログイン画面を持つのをやめ、`/login` でログインするようにした。
どの方式も使え、次の方式を求めるかどうかも、アプリからのログインと同じ判定関数が決める。

TOTP とパスキーのコードは、CLI が生成するファイルに入れていない。
ドキュメントサイトのガイド「ログイン方式と多要素認証」に、そのまま写して使える例を載せた。

## 生成し直すときに確かめること

- SQL のデータベースの `browser_sessions` に、`login_methods` の列を足す。ログインのたびに、済ませた方式をこの列へ書く
- 前の版で作ったセッションには、済ませた方式の記録が無い。判定関数を使う OP では、最初の方式からログインし直すことになる
- ログイン画面を差し替えている OP（`views.loginPage`）は、`offersPassword` が `false` のときに、パスワードのフォームを出さないようにする
- `/device/login` と `/ciba/login`、画面 `deviceLoginPage` と `cibaLoginPage`、設定 `deviceAuthorizationConfig.maxLoginAttempts` と `cibaConfig.maxLoginAttempts` は無くなった。Next.js では、この 2 つのパスの `route.ts` を消す
- 前の版で書き出した `--flow` の文書は、`login`、`device`、`ciba` のステップの並びが違うので、そのまま渡すと生成に失敗する。書き出し直して、編集を写す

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

## authenticateWithPassword, createPasswordLogin <!-- hono:oidc-provider/endpoints/login/password-login.ts#authenticateWithPassword nextjs:app/_oidc-provider/endpoints/login/password-login.ts#authenticateWithPassword hono:oidc-provider/endpoints/login/password-login.ts#createPasswordLogin nextjs:app/_oidc-provider/endpoints/login/password-login.ts#createPasswordLogin -->

パスワードの検証を、ほかの方式と同じ `LoginMethod` の形にした。`amr` の値は `pwd` である（RFC 8176 §2）。

- 方式の値 `passwordLogin` は、戻り値の型を `LoginMethod` と書いた `createPasswordLogin()` で作る。定数に直接書くと、地図は `/login` からパスワードの検証まで辿れない

## submitLogin <!-- hono:oidc-provider/endpoints/login/pipeline.ts#submitLogin nextjs:app/_oidc-provider/endpoints/login/pipeline.ts#submitLogin -->

エンドユーザーの認証とセッションの確立の間に、ログインを終えてよいかを決めるステップ（`decide-login-completion`）を足した。

- 判定関数が終えてよいと答えるまで、後ろのステップへ進まない。途中のブラウザにはセッションの Cookie を渡さないので、パスワードだけを済ませた状態で、ほかのクライアントにログインすることはできない
- デバイスと CIBA の画面が求めたログインは、セッションを作った後に、その画面へ戻す（`return-to-screen`）。この 2 つの画面には認可リクエストが無いので、同意画面には進めない
- `authenticate-user` の後に差し込んだ関数（`steps.config.ts`）は、方式を一つ済ませるたびに動く。ログインを終えたときに 1 回だけ動かす関数は、`establish-session` の後に差し込む

## authenticateEndUser <!-- hono:oidc-provider/endpoints/login/steps/authenticate-user.ts#authenticateEndUser nextjs:app/_oidc-provider/endpoints/login/steps/authenticate-user.ts#authenticateEndUser -->

認証を、フォームの `login_method` が指す方式の `authenticate()` に任せるようにした。

- `login_method` の無いフォームは、パスワードのフォームとして扱う。パスワードだけの画面を自分で描く OP は、この項目を入れなくてよい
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
- デバイスと CIBA の画面から始めたログインは、`/login` と同じ `returnToScreen()` で、その画面へ戻す

## describeLoginScreen, prepareLogin <!-- hono:oidc-provider/endpoints/login/steps/describe-login-screen.ts#describeLoginScreen nextjs:app/_oidc-provider/endpoints/login/steps/describe-login-screen.ts#describeLoginScreen hono:oidc-provider/endpoints/login/pipeline.ts#prepareLogin nextjs:app/_oidc-provider/endpoints/login/pipeline.ts#prepareLogin -->

ログイン画面に出す方式を、設定した順に `describe()` へ聞いて集めるようにした。

- `describe()` が `undefined` を返した方式は、画面に出さない。TOTP を登録していないエンドユーザーに、コードの欄を出さずに済む
- `describe()` は、フォームを受け取ったときにも呼ばれる。コードの送信のような処理を書くと、そのたびに動いてしまう

## establishBrowserSession <!-- hono:oidc-provider/endpoints/login/steps/establish-session.ts#establishBrowserSession nextjs:app/_oidc-provider/endpoints/login/steps/establish-session.ts#establishBrowserSession -->

済ませた方式を受け取り、セッションに残すようにした。

- 記録は、ログイン済みのブラウザが次に来たときに判定関数へ渡す。ID トークンの `amr` を `acrResolver` に渡すときにも使う
- 判定関数の無い OP でも残す。残さないと、`acrResolver` は、ログインした直後にだけ `amr` を受け取ることになる

## returnToScreen <!-- hono:oidc-provider/endpoints/login/steps/return-to-screen.ts#returnToScreen nextjs:app/_oidc-provider/endpoints/login/steps/return-to-screen.ts#returnToScreen -->

デバイスと CIBA の画面が求めたログインを、セッションを作った後で、元の画面に戻すために足した。

- 戻り先は、OP がトランザクションに書いた `returnTo` だけから決める。リクエストの値は使わないので、ログインの後に別のサイトへ移されることはない
- トランザクションをここで消す。同じログインフォームをもう一度送っても、受け付けない

## loginRequestOf, loginSubmissionOf, googleLoginCallbackOf <!-- hono:oidc-provider/endpoints/login/request.ts#loginRequestOf nextjs:app/_oidc-provider/endpoints/login/request.ts#loginRequestOf hono:oidc-provider/endpoints/login/request.ts#loginSubmissionOf nextjs:app/_oidc-provider/endpoints/login/request.ts#loginSubmissionOf hono:oidc-provider/features/google-login/request.ts#googleLoginCallbackOf nextjs:app/_oidc-provider/features/google-login/request.ts#googleLoginCallbackOf -->

方式と判定関数が読む `request` を、リクエストから取り出すようにした。
`request` には Cookie のほかに、アプリが `customSessionRequestInputOf` で足した値が入る。
この値を使うと、IP アドレスや端末によって、求める方式を変えられる。

- `loginSubmissionOf()` は、フォームの項目をすべて `form` に入れる。どの項目を読むかは、方式だけが知っている

## showLogin, signIn, loginPageParams, loginScreenUrl, defaultLoginPage <!-- hono:oidc-provider/endpoints/login/page.tsx#showLogin hono:oidc-provider/endpoints/login/page.tsx#signIn hono:oidc-provider/endpoints/login/page.tsx#loginPageParams hono:oidc-provider/endpoints/login/page.tsx#loginScreenUrl hono:oidc-provider/views.tsx#defaultLoginPage -->

Hono のログイン画面に、いま選べる方式のフォームだけを並べるようにした。

- 次の方式が要るときは、`signIn` が画面を直接返さず、ログイン画面へリダイレクトする。画面を再読み込みしても、済ませた方式のフォームは送り直されない
- `loginScreenUrl` は、デバイスと CIBA の画面が `/login` へリダイレクトするときにも使う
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

## requireScreenLogin, screenLoginTransactionOf <!-- hono:oidc-provider/screen-login.ts#requireScreenLogin nextjs:app/_oidc-provider/screen-login.ts#requireScreenLogin hono:oidc-provider/screen-login.ts#screenLoginTransactionOf nextjs:app/_oidc-provider/screen-login.ts#screenLoginTransactionOf -->

デバイスと CIBA の画面が、ログインの要るブラウザを `/login` へ移すために足した。
前はこの 2 つの画面が自分のパスワードの欄を持っていたので、判定関数がほかの方式を求めると、承認を断るしかなかった。
この 2 つの画面でもすべての方式を使えるようにすることは、人と合意した。

- ログインのトランザクションは、認可リクエストと同じストアに置く。`/login` の検査、失敗の回数、有効期限を、そのまま使える
- セッションは、アプリの `sessionResolver` ではなく、`/login` が書く `browserSessionStore` から読む。`sessionResolver` を差し替えたアプリで、`/login` が作ったセッションが見つからず、ログインを求め続けるのを避けるためである
- 方式が足りないときは、済ませた方式をトランザクションに引き継ぎ、残りの方式だけを求める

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

- 足りないときは、セッションが済ませた方式を引き継ぎ、残りの方式だけを求める。人と合意した振る舞いである
- 書き込む前に、トランザクションをストアから読み直す。引数の `transaction` には、保存するときに足した値（レスポンスモードなど）が無い

## requireAuthenticatedSubject, submitConsent <!-- hono:oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts#requireAuthenticatedSubject nextjs:app/_oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts#requireAuthenticatedSubject hono:oidc-provider/endpoints/consent/pipeline.ts#submitConsent nextjs:app/_oidc-provider/endpoints/consent/pipeline.ts#submitConsent -->

同意の後に発行する認可コードへ `amr` を入れるために、済ませた方式をトランザクションから読むようにした。
ログインの結果を渡すストア（`authSessionStore`）に入れないのは、SQL の `auth_users` に列を足さずに済ませるためである。

## createProviderStores, createStoreResolvers <!-- hono:oidc-provider/db/kv/stores.ts#createProviderStores nextjs:app/_oidc-provider/db/kv/stores.ts#createProviderStores hono:oidc-provider/db/sql/stores.ts#createProviderStores nextjs:app/_oidc-provider/db/sql/stores.ts#createProviderStores hono:oidc-provider/resolvers.ts#createStoreResolvers nextjs:app/_oidc-provider/resolvers.ts#createStoreResolvers -->

ブラウザのセッションに、済ませた方式（`login_methods`）を残せるようにした。
置き場所を `browser_sessions` の列にしたのは、人と合意した設計である。

- 同じ ID のセッションを書き直すときは、この列も書き直す。前の記録が残ると、済ませていない方式を済ませたことになる

## acrResolver <!-- nextjs:app/_oidc-provider/provider.ts#acrResolver -->

生成する `provider.ts` の例で、使った方式の `amr` を ID トークンに入れるようにした。
使った方式が分からないときは、前と同じ `pwd` を返す。

## submitDeviceUserCode, prepareDeviceApproval, submitDeviceDecision, deviceApprovalPathOf, deviceApprovalLoginOf <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.ts#submitDeviceUserCode nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.ts#submitDeviceUserCode hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/prepare-approval.ts#prepareDeviceApproval nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/prepare-approval.ts#prepareDeviceApproval hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.ts#submitDeviceDecision nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.ts#submitDeviceDecision hono:oidc-provider/features/device-authorization-grant/endpoints/device/outcome.ts#deviceApprovalPathOf nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/outcome.ts#deviceApprovalPathOf hono:oidc-provider/features/device-authorization-grant/endpoints/device/outcome.ts#deviceApprovalLoginOf nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/outcome.ts#deviceApprovalLoginOf -->

コードの照合と承認画面を、別のパスに分けた。
`POST /device` はコードを照合してブラウザに Cookie を渡し、`GET /device/approve` がログインを確かめて承認画面を出す。
`/login` から戻るときは GET になるので、承認画面を GET で開けるようにした。

- `prepareDeviceApproval()` は、ログインを求める前に、コードを照合したブラウザの Cookie を確かめる。コードを知っているだけの人には、承認画面を見せない
- `submitDeviceDecision()` は、承認のときに、ログインをもう一度確かめる。画面を出した後に、ブラウザのセッションが別のものに替わっていることがある
- 拒否は、ログインが足りなくても受け付ける。デバイスには何も渡らないためである
- `submitDeviceUserCode()` は、別のサイトから送られたフォームを断る。リダイレクトの後の GET には Cookie が付くので、断らないと、別のサイトが承認画面まで進められる

## prepareCibaDevice, remainingSeconds, submitCibaDecision, cibaScreenLoginOf, cibaApprovalLoginOf <!-- hono:oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#prepareCibaDevice nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#prepareCibaDevice hono:oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#remainingSeconds nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#remainingSeconds hono:oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.ts#submitCibaDecision nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.ts#submitCibaDecision hono:oidc-provider/features/ciba/endpoints/ciba/outcome.ts#cibaScreenLoginOf nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/outcome.ts#cibaScreenLoginOf hono:oidc-provider/features/ciba/endpoints/ciba/outcome.ts#cibaApprovalLoginOf nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/outcome.ts#cibaApprovalLoginOf -->

CIBA の画面も、`/login` でログインするようにした。

- まず画面を開くためのログインを求め、次に、承認を待つリクエストごとに判定関数へ聞く。誰のリクエストを並べるかは、エンドユーザーが決まるまで分からない
- 画面を開くためのログインでは、判定関数に、クライアントとして OP の `issuer` を渡す。まだどのクライアントのリクエストかが決まっていないためである
- 足りない方式は、一覧を出す前に求める。承認のボタンを押した後で求めると、`/login` から戻って、もう一度押すことになる
- `submitCibaDecision()` は、承認のときに、そのエンドユーザー宛てのリクエストについて、判定関数へもう一度聞く。ほかのエンドユーザー宛てのリクエストは、前からある検査が断る

## cibaDeviceRequestOf, cibaDecisionSubmissionOf, deviceUserCodeSubmissionOf, deviceApprovalRequestOf, deviceDecisionSubmissionOf <!-- hono:oidc-provider/features/ciba/request.ts#cibaDeviceRequestOf nextjs:app/_oidc-provider/features/ciba/request.ts#cibaDeviceRequestOf hono:oidc-provider/features/ciba/request.ts#cibaDecisionSubmissionOf nextjs:app/_oidc-provider/features/ciba/request.ts#cibaDecisionSubmissionOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceUserCodeSubmissionOf nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceUserCodeSubmissionOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceApprovalRequestOf nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceApprovalRequestOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceDecisionSubmissionOf nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceDecisionSubmissionOf -->

デバイスと CIBA の画面でも、判定関数に渡す `request` を取り出すようにした。
`/login` で聞くときと同じ値を渡さないと、IP アドレスなどで判定する関数が、この 2 つの画面でだけ違う答えを返すことになる。

- `deviceUserCodeSubmissionOf()` は、フォームを送ったサイトを確かめるための `Origin` と `Sec-Fetch-Site` も取り出す

## showCibaDevice, decideCiba, showDeviceVerification, submitUserCode, showDeviceApproval, decideDevice, respond, pendingRequestsScreen, approvalScreen <!-- hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#showCibaDevice hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#decideCiba hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#respond hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#showDeviceVerification hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#submitUserCode hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#showDeviceApproval hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#decideDevice hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#respond nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#showCibaDevice nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#decideCiba nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/screens.ts#respond nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/screens.ts#pendingRequestsScreen nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#showDeviceVerification nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#submitUserCode nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#showDeviceApproval nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#decideDevice nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/screens.ts#respond nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/screens.ts#approvalScreen -->

ログインの画面を描く処理を消し、ログインが要るという結果を、`/login` へのリダイレクトに変えた。

- リクエストから値を取り出す関数には、`edge` を渡す。アプリの `customSessionRequestInputOf` が、`edge` にあるためである

## approveDeviceAuthorization, createDeviceAuthorizationRecord, evaluateDeviceCodeState, redeemDeviceCode, approveCibaRequest, evaluateCibaState, redeemCibaRequest <!-- experimental:device-authorization-grant/verification.ts#approveDeviceAuthorization experimental:device-authorization-grant/device-authorization-request.ts#createDeviceAuthorizationRecord experimental:device-authorization-grant/device-code-grant.ts#evaluateDeviceCodeState hono:oidc-provider/features/device-authorization-grant/steps/dispatch-device-code.ts#redeemDeviceCode nextjs:app/_oidc-provider/features/device-authorization-grant/steps/dispatch-device-code.ts#redeemDeviceCode hono:oidc-provider/features/ciba/verification.ts#approveCibaRequest nextjs:app/_oidc-provider/features/ciba/verification.ts#approveCibaRequest hono:oidc-provider/features/ciba/ciba-grant.ts#evaluateCibaState nextjs:app/_oidc-provider/features/ciba/ciba-grant.ts#evaluateCibaState hono:oidc-provider/features/ciba/steps/dispatch-ciba.ts#redeemCibaRequest nextjs:app/_oidc-provider/features/ciba/steps/dispatch-ciba.ts#redeemCibaRequest -->

承認したセッションの `amr` を、承認の記録に残し、トークンエンドポイントの `acrResolver` まで届けるようにした。
デバイスフローと CIBA の ID トークンでも、`acr` と `amr` が、認可コードのフローと同じ決め方になる。

- デバイス認可の記録から、ログインの失敗の回数（`loginAttempts`）を消した。失敗は、`/login` のトランザクションで数える

## deviceViews, cibaViews <!-- hono:oidc-provider/features/device-authorization-grant/views.tsx#deviceViews hono:oidc-provider/features/ciba/views.tsx#cibaViews -->

ログインの画面（`deviceLoginPage`、`cibaLoginPage`）を消した。この 2 つの機能のログインにも、`/login` の画面を使うためである。
