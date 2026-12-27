---
'@maronn-openid-connect/cli': minor
---

生成する OP のログイン方式を差し替えられるようにし、多要素認証に対応した。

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
