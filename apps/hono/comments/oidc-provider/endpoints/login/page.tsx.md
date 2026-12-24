## renderLoginPage

ログイン画面を描画し、HTML で応答する。

ログイン画面の見た目を変えるときは、この関数だけを変えればよい（ビューを差し替える、別の手段で描画した HTML を返す、独自の UI へリダイレクトする）。

`renderView()` は、ヘッダーで別の指定をしない限り `Cache-Control: no-store` を付ける。
Cached forms could disclose a transaction’s csrf_token or login_hint to another browser or later flow.
独自の応答を返すときも、このヘッダーを付ける。

## loginPageParams

ログイン画面の内容を、ビューのパラメータに変えて返す。

ログインのビューに既定より多くの値が必要なときは、ここに加える。
機能が加えるログイン方法は、ここで描画する（`renderLoginMethods()`）。

## renderLoginMethods

機能が加えるログイン方法の値を、ログイン画面に置く表示に描画して返す。

値は `id` が同じ描画（features/feature.ts の `loginMethodViews`）に渡す。
描画のないログイン方法は表示しない。

## consentScreenUrl

ログイン後に移る同意画面の URL を返す。

The consent URL carries the same transaction ID as the browser cookie.
URL は、リクエストの URL ではなく設定の `issuer` をもとに作る。
実行環境によってはリクエストの URL を `Host` ヘッダーから作るので、リクエストの URL を使うと、送信者がリダイレクト先のオリジンを選べてしまうためである。

@spec OIDC Discovery 1.0 §3
@spec RFC 9700 §2.1

## showLogin

ブラウザの Cookie と URL が指すトランザクションのログイン画面を返す（`GET /login`）。

## signIn

送られたログインフォームで認証し、次の画面で応答する（`POST /login`）。

[^1]: The same form again, with the failure shown.
[^2]: Signed in: set the OP session cookie and continue to the consent step.
