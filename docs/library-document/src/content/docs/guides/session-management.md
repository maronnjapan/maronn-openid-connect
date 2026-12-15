---
title: Session Management
description: RP が埋め込んだ iframe で、OP のブラウザセッションが変わったかを知る OpenID Connect Session Management 1.0 の設定と使い方。
---

この機能は既定では無効です。
`--enable session-management` で、CLI が実装を `features/session-management/`（Next.js は `_oidc-provider/features/session-management/` と route group の `(session-management)/`）に生成します。

## 概要

Session Management 1.0 は、RP が OP のページ（check_session_iframe）を見えない iframe で埋め込み、OP のブラウザセッションが変わったかを、ページを移らずに尋ねる仕組みです。
RP は、認可レスポンスで受け取った `session_state` を `postMessage` で iframe に送り、`changed`、`unchanged`、`error` のどれかを受け取ります。
`changed` を受け取った RP は、`prompt=none` の認可リクエストで、エンドユーザーがまだログインしているかを確かめます（§3.1）。

`--enable session-management` で生成した OP は、次のように動きます。

- ブラウザセッションの成功の認可レスポンスに、`session_state` を付けます（§2）。認可コードフロー、インプリシットフロー、ハイブリッドフローのどれでも、`prompt=none` の応答でも同意画面の後の応答でも、どのレスポンスモード（`query`、`fragment`、`form_post`、JARM）でも付きます
- 同じ応答で、ブラウザ状態の Cookie `oidc_browser_state` を置きます。iframe のスクリプトは、この Cookie から `session_state` を計算し直して比べます
- check_session_iframe のページ `GET /session/check` と、そのスクリプトがメッセージの送り主を確かめる `GET /session/check/origin` を足します
- ログアウトのエンドポイント（`/logout` と `/logout/approve`）がブラウザセッションを終えると、ブラウザ状態の Cookie を新しい乱数の値で上書きします。iframe は、ログアウトの前の `session_state` に `changed` を返します

```text
https://rp.example/callback?session_state=3f0c...e9a1.Xk2v...&code=...&state=...&iss=https%3A%2F%2Fop.example
```

## 対応仕様

- [OpenID Connect Session Management 1.0](https://openid.net/specs/openid-connect-session-1_0.html)（Final）

次はスコープ外です。

- エラーの認可レスポンス（`login_required`、`consent_required`、`access_denied` など）への `session_state`（§2 の SHOULD）。成功の応答にだけ付けます
- ログアウトのエンドポイント以外で終わるセッションの通知（ストアでの期限切れ、`prompt=login` での作り直しなど）
- RP の側の iframe（RP の Session Management の実装）

## 前提条件

`--enable rp-initiated-logout` も指定します。
ブラウザ状態を変えるのは、RP-Initiated Logout のログアウトのエンドポイントがセッションを終えたときだけだからです。

## 有効化

```bash
maronn-oidc generate hono --enable rp-initiated-logout --enable session-management
pnpm add hono @maronn-openid-connect/core
```

有効にすると、ディスカバリーに `check_session_iframe`（`<issuer>/session/check`）が出ます（§3.3）。

この機能は、ID トークンに `sid` を入れず、ログインしたクライアントも記録しません。
`sid` が要るのは、[Front-Channel Logout](../frontchannel-logout/) と [Back-Channel Logout](../backchannel-logout/) です。

## 設定

この機能に設定の項目はありません。

check_session_iframe は、RP のページに埋め込まれて、ほかのサイトの iframe として読み込まれます。
ブラウザ状態の Cookie に `Secure` と `SameSite=None` を付けるので、本番の OP は https で動かしてください。

## 成功の認可レスポンス

### `session_state`

値は `<hash>.<salt>` の形です（§3.2）。

| 部分 | 値 |
|---|---|
| `hash` | `client_id`、redirect_uri のオリジン、ブラウザ状態、`salt` を半角スペース 1 つでつないだ文字列の SHA-256 を、小文字の 16 進数で表した 64 文字 |
| `salt` | 応答ごとに作る 16 バイトの乱数を、パディングなしの base64url で表した 22 文字 |

redirect_uri のオリジンは、スキーム、ホスト、ポートです（`https://rp.example:8443` など）。
`http` と `https` 以外のスキームの redirect_uri（オリジンを持たない）では、文字列 `null` をオリジンとして計算します。
計算する関数 `computeSessionState()` と `originOf()` は、生成された `features/session-management/session-state.ts`（Next.js は `_oidc-provider/features/session-management/session-state.ts`）にあります。

### ブラウザ状態の Cookie

`session_state` を付けた応答には、次の Cookie が付きます。

```text
Set-Cookie: oidc_browser_state=<43 文字>; Secure; SameSite=None; Path=/
```

- `HttpOnly` は付けません。check_session_iframe のスクリプトが `document.cookie` で読むからです
- ほかのサイトのページに埋め込まれた iframe にも渡るように、`SameSite=None` と `Secure` を付けます
- `Max-Age` は付けません。セッションの Cookie と同じく、ブラウザを閉じると消えます
- 値は、`browser-state:` を前に付けたセッション ID の SHA-256 を base64url で表した 43 文字です。セッション ID そのものでも、ID トークンの `sid` でもありません。スクリプトから読める Cookie に、エンドユーザーを識別できる値を置かないためです（§3.2）

ログアウトのエンドポイントがセッションを終えると、同じ名前と属性の Cookie を、32 バイトの乱数の値で上書きします。
Cookie を消さないので、iframe に Cookie が見えないのは、iframe が Cookie を読めないとき（後述）だけになります。

## エンドポイント

### `GET /session/check`

check_session_iframe のページ（HTML）を返します。

- `Cache-Control: no-store` を付けます
- どのサイトのページにも埋め込めるように、`X-Frame-Options` も CSP の `frame-ancestors` も付けません
- ページのスクリプトは 1 つのインラインスクリプトで、ES5 だけで書かれています。SHA-256 もスクリプトの中で計算し、`crypto.subtle` を使いません

スクリプトは、`message` イベントを次の順に処理し、答えを `e.source.postMessage(答え, e.origin)` でメッセージの送り主のオリジンへだけ返します。

1. メッセージが文字列で、`client_id` と `session_state` を半角スペースでつないだ形で、`session_state` が `<hash>.<salt>` の形でなければ、`error` を返す
2. 送り主のオリジンを `GET /session/check/origin` に尋ね、クライアントの redirect_uri のオリジンでなければ `error` を返す。答えは、ページを読み込んでいる間、`client_id` とオリジンの組ごとに覚える
3. Cookie `oidc_browser_state` を読めなければ、`error` を返す
4. `client_id`、送り主のオリジン、Cookie の値、`salt` から `hash` を計算し直し、同じなら `unchanged`、違えば `changed` を返す

`error` を受け取った RP は、`prompt=none` で認可リクエストを送り直してはいけません（§3.1）。

### `GET /session/check/origin`

クエリの `origin` が、クエリの `client_id` のクライアントが登録した redirect_uri のどれかのオリジンと同じなら `204` を、違えば `403` を返します。
`client_id` か `origin` が無いとき、登録されていないクライアントのときも `403` です。
どちらの応答もボディを持たず、`Cache-Control: no-store` を付けます。
check_session_iframe のスクリプトが同じオリジンから呼ぶためのもので、Cookie は読みません。

## 生成されるもの

Hono / Express / Fastify では、この機能のファイルはすべて `features/session-management/` にあります。
Next.js では、`_oidc-provider/features/session-management/` に同じファイル（`endpoints/check-session/page.ts` と `endpoint.ts` を除く）があり、ルートは route group `(session-management)/session/check/` の `route.ts`、`origin/route.ts`、`endpoint.ts` です。

| ファイル | 内容 |
|---|---|
| `feature.ts` | ルート、ディスカバリーのメタデータ、成功の応答に `session_state` と Cookie を足す `session.authorizationResponse` のフック、ログアウトで Cookie を上書きする `session.ended` のフック |
| `session-state.ts` | `session_state` を計算する `computeSessionState()` と、redirect_uri のオリジンを求める `originOf()` |
| `browser-state.ts` | ブラウザ状態の値（`browserStateOf()`）、Cookie（`buildBrowserStateCookie()`）、`session_state` を計算するフック（`sessionStateResponseOf()`）、上書きするフック（`overwriteBrowserState()`） |
| `check-session-iframe.ts` | check_session_iframe のページの HTML と、ES5 のスクリプト |
| `request.ts` | `GET /session/check/origin` のクエリから `client_id` と `origin` を取り出す `originCheckInputOf()` |
| `endpoints/check-session/steps/render-check-session-page.ts` | ページを組み立てるステップ |
| `endpoints/check-session/steps/check-message-origin.ts` | オリジンを確かめるステップ `checkMessageOrigin()` |
| `endpoints/check-session/page.ts` | 2 つのルートの HTTP の処理（Hono / Express / Fastify） |
| `endpoints/check-session/endpoint.ts` | ステップの並びなど、エンドポイントが自分を記述する情報（`maronn-oidc graph` の図の元） |

成功の応答に `session_state` を足すのは、生成された認可エンドポイントと同意画面、インプリシットフローとハイブリッドフローの機能です。
どれも `session-response.ts` の `sessionResponseExtrasOf()` で機能のフックを読み、パラメーターをレスポンスモードで符号化する前に足し、Cookie を HTTP の応答に付けます。

## 既知の制約

- サードパーティの Cookie を iframe に渡さないブラウザでは、iframe は Cookie を読めず、いつも `error` を返します。調べた範囲では、Safari と Firefox は既定でこの動きをします。RP は check_session_iframe でログアウトを知れないので、本番では [Back-Channel Logout](../backchannel-logout/) を併用してください。OP と RP を同じ登録可能ドメイン（`op.example.com` と `app.example.com`）に置けば、iframe はサードパーティにならず、どのブラウザでも同じに動きます
- ストアでセッションの期限が切れても、ブラウザ状態の Cookie は書き換わりません。ログアウトのエンドポイントも、セッションが見つからないときは Cookie を上書きしません。次にログインして新しい Cookie が置かれるまで、iframe は前の `session_state` に `unchanged` を返します
- エンドユーザーが OP の Cookie を消すと、RP は `changed` ではなく `error` を受け取ります
- この機能を有効にする前の応答には `session_state` が付いていません。RP は、次の認可レスポンスで受け取ってから iframe を使えます

## トラブルシューティング

- **iframe がいつも `error` を返す**：ブラウザがサードパーティの Cookie を iframe に渡しているか確かめてください。OP が https で動いているか（多くのブラウザは、`localhost` などを除き、http のページからの `Secure` の Cookie を保存しません）、メッセージを送るページのオリジンがクライアントの redirect_uri のオリジンと同じかも確かめてください
- **ログアウトの後も `unchanged` が返る**：ログアウトのエンドポイントでセッションを終えたか確かめてください。ストアで期限が切れたセッションでは、Cookie は書き換わりません
- **認可レスポンスに `session_state` が無い**：エラーの応答には付きません。`prompt=none` で `login_required` などを受け取っていないか確かめてください

## 参考資料

- [OpenID Connect Session Management 1.0](https://openid.net/specs/openid-connect-session-1_0.html)
- [OpenID Connect RP-Initiated Logout 1.0](https://openid.net/specs/openid-connect-rpinitiated-1_0.html)
- [OpenID Connect Back-Channel Logout 1.0](https://openid.net/specs/openid-connect-backchannel-1_0.html)
