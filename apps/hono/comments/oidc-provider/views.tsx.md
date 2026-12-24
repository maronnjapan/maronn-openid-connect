## Views.loginPage

Render the login page (and login error page when error is set)

## Views.consentPage

Render the consent/authorization page

## Views.errorPage

Render a generic error page

## Views.formPostPage

Render the auto-submitting form of a form_post authorization response

## renderView

ビューを描画し、HTML の応答にして返す。

ステータスコードは `init.status`（既定は 200）である。
ヘッダーは、既定の `Content-Type: text/html; charset=UTF-8` と `Cache-Control: no-store` を、`init.headers` で上書きしたものである。
ビューが非同期のコンポーネントを含めば、その HTML ができるのを待つ。

Screens are specific to the transaction or session in this browser’s cookie.
保存された写しがあると、あるトランザクションの `csrf_token`、`login_hint`、クライアントを、別のブラウザやあとのフローに見せてしまう。
そのため既定では、ブラウザにも中継サーバーにもページを保存させない（RFC 9111 §5.2.2.5）。
キャッシュの扱いが違う画面は、`init.headers` で自分の `Cache-Control` を渡す。

[^1]: `JSX.Element` の型は文字列だが、実行時の `hono/jsx` の要素は `toString()` で HTML になるオブジェクトである。中に非同期のコンポーネントがあれば、`toString()` は、文字列でなく `String` オブジェクトの `Promise` を返す。

## Layout

`title` と `children` を入れた HTML 文書を描画する。

既定のビューは、どれもこの文書の中に描画する。
JSX には DOCTYPE を書く構文がないので、`raw()` で書く。
`raw()` に渡すのは固定の文字列で、ユーザーの入力は渡さない。

## FormError

フォームのエラーメッセージを描画する。

残りの試行回数がわかれば、メッセージのあとに続ける。
`error` がなければ何も描画しない（`null` を返す）。

## CredentialFields

ユーザー名とパスワードの入力欄を描画する。

どのログインフォームでも使う。
ユーザー名の欄には `username` を初期値として入れる。

## ScopeList

要求されたスコープの一覧を描画する。

クライアントが要求したスコープごとに、リストの項目（`li`）を一つ描画する。

## ClientSummary

認可を求めるクライアントのロゴと、画面の文（`children`）と、ポリシーと利用規約のリンクを描画する。

画面の文には、クライアントの名前（{@link clientDisplayName}）を入れる。
`logo_uri` は画像（`img`）に、`policy_uri`、`tos_uri`、`client_uri` はリンク（`a`、新しいタブで開き、参照元を送らない）にする（OIDC Dynamic Client Registration 1.0 §2）。
URL は、client-display.ts が表示してよいものに絞ってから渡す。
値はどれも JSX が属性と本文でエスケープする。

@spec OIDC Dynamic Client Registration 1.0 §2

## clientDisplayName

画面に表示するクライアントの名前を返す。

`client_name` があればそれを、なければ `client_id` を返す（OIDC Dynamic Client Registration 1.0 §2）。

@spec OIDC Dynamic Client Registration 1.0 §2

## DecisionOutcome

ユーザーが選んだ承認か拒否の結果を描画する。

`approved` が `true` なら承認した旨を、`false` なら拒否した旨を、`clientId` とともに表示する。

## defaultLoginPage

`/login` へ送るログインフォームの画面を描画する。

フォームは、ユーザー名とパスワードを、隠しフィールドの `csrf_token` とともに `/login` へ POST する。
フォームの下には、機能が加えるほかのログイン方法（Google でのログインなど）を並べる。

ユーザー名の欄には `login_hint` を初期値として入れる。
前の試行が失敗していれば、フォームの上にエラーと、わかる場合は残りの試行回数を表示する。
フォームの上には、認可を求めるクライアントを、名前（無ければ `client_id`）、ロゴ、ポリシーと利用規約のリンクで示す（`ClientSummary`）。
名前の `strong` は画面に一つだけ置く。

@spec OIDC Dynamic Client Registration 1.0 §2

[^2]: ユーザー名の欄に `login_hint` を初期値として入れた画面を返す（OIDC Core 1.0 §3.1.2.1）。`login_hint` は認証されていない入力だが、JSX の属性に入れるとエスケープされる。

## defaultConsentPage

クライアントと要求されたスコープの同意画面を描画する。

承認と拒否のボタンは、`action=approve` か `action=deny` を、`csrf_token` とともに `/consent` へ POST する。
同意のハンドラは `approve` と `deny` 以外の値を 400 で拒否するので、画面を作り変えるときもボタンの値は変えない。
クライアントは名前（無ければ `client_id`）、ロゴ、ポリシーと利用規約のリンクで示す（`ClientSummary`）。
名前の `strong` は画面に一つだけ置く。

@spec OIDC Core 1.0 §3.1.2.4
@spec OIDC Dynamic Client Registration 1.0 §2

## defaultErrorPage

エラーと、あればその説明を表示する画面を描画する。

ステータスコードは表示しない。

## defaultFormPostPage

認可レスポンスを自動で POST するフォームを描画する。

フォームは、レスポンスのパラメータを隠しフィールドに入れて、クライアントのリダイレクト URI へ POST する。
ページを読み込むとすぐにスクリプトがフォームを送信し、JavaScript が動かないブラウザでは `Continue` のボタンで送信する。

@spec OAuth 2.0 Form Post Response Mode §2

## createViews

既定のビューを、渡したビューで上書きして返す。

`overrides` に含まれるビューだけを置き換え、含まれないものは既定のビューのまま残す。
`overrides` がなければ `defaultViews` をそのまま返す。
独自の画面は、このファイルを編集せずに、`applyOidc()` の `views` オプションで渡す（例を参照）。
