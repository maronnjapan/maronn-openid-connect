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

以前の CLI で生成した OP を新しい CLI で生成し直すときは、次の変更に合わせる。

- **SQL のデータベース**：`loginPolicy` を使う OP は、`ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT;` を一度実行する。使わない OP は、テーブルを変えなくてよい。
- **`loginPolicy` を使うとき**：`loginPolicy` を足す前のセッションは、ログインし直しになる。`sessionResolver` や `storage` を自分で書いているときは、セッションの `loginMethods` も保存して返すように直す。
- **`/device` と `/ciba` の画面**：この 2 つの画面で使える方式は、パスワードだけである。`loginPolicy` がほかの方式も求めるときと、`loginMethods` にパスワードが無いときは、OP は承認を 403 で断る。エンドユーザーは、アプリから `/login` へ進んで方式を済ませると、承認できるようになる。
- **生成コードの変更（ログイン画面）**：`views.loginPage` を自分で書いているときは、`offersPassword` が `false` ならパスワードのフォームを出さないように直す。`loginMethods` も `loginPolicy` も使わないなら、直さなくてよい。
- **生成コードの変更（ログインの結果）**：`LoginOutcome` と `GoogleLoginOutcome` に種類 `continue` を足した。`/login` の画面のファイルを書き換えているときは、この種類を受けて `/login` へリダイレクトするように直す。`LoginSubmission` の `username` と `password` は、`form` の項目になった。
- **生成コードの変更（`acrResolver`）**：引数に、ログインで使った方式の `amr` を足した。ID トークンに入れる値は、これまでどおり `acrResolver` が決める。
- **`steps.config.ts`**：`/login` と `/login/google` に、ステップ `decide-login-completion` が加わった。`/login` の `authenticate-user` の後の関数は、方式を一つ済ませるたびに動き、済ませた方式の `id` を `loginMethod` で受け取る。
- **以前の CLI のフロー文書**：以前の CLI の `graph --format json` で書いたフロー文書を `--flow` に渡すと、`endpoint "login" has a fixed sequence of steps` のエラーになる。新しい CLI の `graph --format json` で書き出し直すか、`login` の `steps` の `record-login-failure` の後に `{ "id": "decide-login-completion" }` を足す。`google-login` を有効にしているときは、`login-google` の `load-transaction` の後にも足す。
