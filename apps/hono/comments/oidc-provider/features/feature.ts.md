## Feature.discovery

Members added to the provider metadata (OIDC Discovery 1.0 §3). An array
is merged with the array the provider already advertises under that name;
any other value replaces it.

## Feature.authorizationResponse

Called for every successful authorization response of a browser
session (the authorization code, and the tokens of the Implicit and
Hybrid Flows, with or without the consent screen; never an error
response): what it returns is added to that response.

## Feature.ended

Called after the logout endpoint deleted a browser session, with the
clients the session had logged into: a feature that notifies them does
it here.

## defineFeature

機能の説明を受け取り、そのまま返す。

実行時には何もしない。
引数が `Feature` の形であることは、TypeScript の型検査で確かめる。

## routesOf

機能が加えるルートを、機能の順に並べて返す。

`app.ts` は、すべての OP にあるエンドポイントのあとに、これらのルートを組み込む。

## discoveryOf

OP のメタデータに、機能が加える項目を足して返す。

機能の順に各機能の `discovery` を `issuer` と `config` で呼び、返った項目を重ねる。
元の値と新しい値がどちらも配列なら、順序を保ったまま重複を除いてつなげ、それ以外は新しい値で置き換える。
受け取った `metadata` は書き換えず、新しいオブジェクトを返す。

## applyContextOf

OP の依存に、機能が加える値を重ねて返す。

機能の順に `context` を読み、関数なら、そこまでに組み立てた依存を `input.deps` に入れて呼び、返った値を重ねる。
後の機能が同じ名前の値を返すと、前の値は上書きされる。
受け取った `input.deps` は書き換えず、新しいオブジェクトを返す。

返す型は、すべての機能の値が入った `ProviderDependencies` である。
機能が自分で宣言した項目をフックで返していることまでは、ここでは確かめない。

## configOf

機能が加える設定の既定値を一つにまとめて返す。

機能の順に重ね、同じ項目は後の機能の値を使う。

## tokenGrantsOf

機能が受け付ける `grant_type` の値を重複なく返す。

トークンエンドポイントで受け付けるグラントタイプを、機能の順に集める。

[^1]: 同じ `grant_type` は一度だけ並べる。二つの機能が同じ `grant_type` を受け付けることがあるからである（`token-exchange` と `id-jag` は、どちらもトークン交換の URN を読む）。

## responseModesOf

機能が加えるレスポンスモードのハンドラを返す。

認可エンドポイントで機能が応答に使うレスポンスモードを、機能の順に並べる。

## responseTypesOf

`code` 以外の `response_type` のハンドラを返す。

機能が加えるハンドラを、機能の順に並べる。

## corsHeadersOf

保護されたエンドポイントの CORS に、機能が加えるヘッダーを返す。

ブラウザのクライアントに送らせるリクエストヘッダー（`allowHeaders`）と、読ませるレスポンスヘッダー（`exposeHeaders`）を、機能の順に重複なく並べる。
どの機能もヘッダーを挙げなければ、どちらも空の配列である。

@spec OAuth 2.1 §4.2

## loginMethodsOf

機能が加えるログイン方法を返す。

ログイン画面で、パスワードのフォームのほかに示すログイン方法を、機能の順に並べる。

## loginMethodViewsOf

機能が加えるログイン方法の描画を返す。

ログイン画面は、ログイン方法が返した値を、`id` が同じ描画で表示する。

## identifiesSessionsOf

機能のどれかがブラウザのセッションをクライアントに示すなら `true` を返す。

`true` のとき、OP はブラウザのセッションで発行する ID トークンに `sid` を入れ、そのセッションでログインしたクライアントを記録する。
どの機能も `session.identifiesSessions` を `true` にしなければ `false` を返し、ID トークンもストアの中身も、この機能のない OP と同じになる。

@spec OIDC Front-Channel Logout 1.0 §3
@spec OIDC Back-Channel Logout 1.0 §2.1

## authorizationResponseExtrasOf

成功の認可レスポンスに機能が足すパラメーターと Cookie を、機能の `session.authorizationResponse` を機能の順に呼んで返す。

前の機能が終わってから次の機能を呼ぶ。
パラメーターは機能の順に重ね、同じ名前は後の機能の値を使う。
Cookie は機能の順につなぐ。
どの機能もフックを持たなければ、空のパラメーターと空の配列を返す。
機能のフックが投げたエラーは、そのまま呼び出し側へ投げる。

@spec OpenID Connect Session Management 1.0 §2

## sessionEndedOf

ログアウトのエンドポイントがブラウザのセッションを削除した後に、機能の `session.ended` を呼び、返った値をつないで返す。

機能の順に一つずつ呼び、前の機能が終わってから次の機能を呼ぶ。
返すのは、応答に付ける `Set-Cookie` の値（`cookies`）と、ログアウトの画面が iframe で開く URI（`frontchannelLogoutUris`）で、どちらも機能の順に並べる。
どの機能も `ended` を持たなければ、どちらも空の配列を返す。
機能の `ended` が投げたエラーは、そのまま呼び出し側へ投げる。

@spec OIDC Back-Channel Logout 1.0 §2.3
@spec OIDC Front-Channel Logout 1.0 §3
