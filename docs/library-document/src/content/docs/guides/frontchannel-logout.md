---
title: Front-Channel Logout
description: OP のブラウザセッションを終えたときに、ログインしていた RP のログアウトの URI をブラウザの iframe で開いて知らせる OpenID Connect Front-Channel Logout 1.0 の設定と使い方。
---

この機能は既定では無効です。
`--enable frontchannel-logout` で、CLI が実装を `features/frontchannel-logout/`（Next.js は `_oidc-provider/features/frontchannel-logout/`）に生成します。

## 概要

[RP-Initiated Logout](../rp-initiated-logout/) で OP のブラウザセッションを終えても、同じセッションでログインしたほかの RP は、自分のセッションを持ち続けます。
Front-Channel Logout 1.0 は、OP のログアウトの画面が、RP のログアウトの URI を見えない iframe で開いて、RP にログアウトを知らせる仕組みです。
RP は、iframe で開かれた URI へのリクエストで、ブラウザの Cookie を使って自分のセッションを終えます。

`--enable frontchannel-logout` で生成した OP は、ログアウトのエンドポイント（`/logout` と `/logout/approve`）がブラウザセッションを終えると、302 や完了画面の代わりに、次のような画面を返します。

```html
<h1>Logging out</h1>
<iframe hidden src="https://rp.example/frontchannel_logout?iss=https%3A%2F%2Fop.example&amp;sid=..."></iframe>
<noscript><p><a href="https://rp.example/loggedout?state=...">Continue</a></p></noscript>
<script>/* window の load か 5 秒後の早いほうで、location.replace() で戻り先へ移る */</script>
```

iframe を置くのは、そのセッションでログインしたクライアントのうち、`frontchannel_logout_uri` を登録したものです。
ログアウトを求めた RP も含みます。
戻り先（`post_logout_redirect_uri`）がない場合は、完了画面と同じ文言の下に iframe を並べます。

## 対応仕様

- [OpenID Connect Front-Channel Logout 1.0](https://openid.net/specs/openid-connect-frontchannel-1_0.html)（Final）

次はスコープ外です。

- Session Management 1.0。別の機能 [`session-management`](../session-management/) が実装します
- ログアウトのエンドポイント以外で終わるセッションの通知（`prompt=login` での作り直しなど）
- サードパーティの Cookie を送らないブラウザで、RP がログアウトできなかったことを見つけて知らせる仕組み

## 前提条件

`--enable rp-initiated-logout` も指定します。
iframe を開くのは、RP-Initiated Logout のログアウトのエンドポイントの画面だからです。

## 有効化

```bash
maronn-oidc generate hono --enable rp-initiated-logout --enable frontchannel-logout
pnpm add hono @maronn-openid-connect/core
```

有効にすると、次の点も変わります。

- ブラウザセッションで発行する ID トークンに `sid` が入ります。値は、`sid:` を前に付けたセッション ID の SHA-256 を base64url で表した 43 文字で、セッション ID そのものではありません。`offline_access` のリフレッシュトークンで発行し直す ID トークンには入りません
- ブラウザセッションごとに、ログインしたクライアントが記録されます（`BrowserSessionStorage` の `addClient()`）。記録されるのは、認可コードを発行したとき、インプリシットフローとハイブリッドフローでトークンを返したとき、同意画面で承認されたときです
- ディスカバリーに `frontchannel_logout_supported: true` と `frontchannel_logout_session_supported: true` が出て、`claims_supported` に `sid` が加わります

この機能はエンドポイントを足しません。
frontchannel-logout と backchannel-logout のどちらも有効にしない場合、ID トークンに `sid` は入らず、ログインしたクライアントも記録されません。
[Back-Channel Logout](../backchannel-logout/) と一緒に有効にすると、両方の RP に知らせます。`sid` は同じ値です。

## 設定

### URI の登録

ログアウトの URI は、クライアントメタデータ `frontchannel_logout_uri`（Front-Channel Logout 1.0 §2）として**クライアントごとに**登録します。
クライアントの登録（`registerClient()`、生成されたアプリの `OIDC_CLIENTS_JSON`）では、`frontchannelLogoutUri` に書きます。

```typescript
await registerClient(db, {
  clientId: 'my-client',
  redirectUris: ['https://rp.example/callback'],
  postLogoutRedirectUris: ['https://rp.example/loggedout'],
  frontchannelLogoutUri: 'https://rp.example/frontchannel_logout',
});
```

`frontchannelLogoutUri` を書かないクライアントの URI は開きません。
`frontchannelLogoutSessionRequired`（`frontchannel_logout_session_required`）も書けますが、この OP は値によらず `iss` と `sid` を付けるので、開く URI は変わりません。

設定やデータベースで登録したクライアントの値は、登録のときに確かめません。
開く前に、スキームが `https` か `http` の絶対 URI であることだけを確かめ、ほかの URI（`javascript:` など）は開きません。
§2 は、URI のスキーム・ホスト・ポートを `redirect_uris` のどれかと同じにすることと、フラグメントを含まないことを求めています。この 2 つは登録する人が守ってください。

### 動的クライアント登録

`--enable dynamic-client-registration` も有効にした OP では、登録エンドポイントのパイプラインに `[validate-frontchannel-logout-metadata]` のブロックが入り、`POST /register` のメタデータに `frontchannel_logout_uri` と `frontchannel_logout_session_required` を入れて登録できます。

- `frontchannel_logout_uri`：フラグメントを含まない絶対 URI で、スキーム・ホスト・ポートが、登録する `redirect_uris` のどれかと同じもの。スキームは `https` で、`http` は機密クライアント（`token_endpoint_auth_method` が `none` でないクライアント）にだけ認めます
- `frontchannel_logout_session_required`：真偽値。省略すると `false` を登録します

規則に反する値は `400 invalid_client_metadata` で拒否され、登録した値は 201 の応答で返ります。
この機能を有効にした OP では、`frontchannel_logout_session_required` を送らなかった登録の 201 の応答にも、`frontchannel_logout_session_required: false` が入ります。

動的クライアント登録は、ループバックのホストのほかには `http` の `redirect_uris` を受け付けません。
そのため、`http` の `frontchannel_logout_uri` を登録できるのは、`http://127.0.0.1:3001/callback` のようなループバックのホストの `redirect_uris` を登録した機密クライアントだけです。

## 生成されるもの

Hono / Express / Fastify では、この機能のファイルはすべて `features/frontchannel-logout/` にあります。
Next.js では `_oidc-provider/features/frontchannel-logout/` にあり、route group は生成されません。

| ファイル | 内容 |
|---|---|
| `config.ts` | クライアントメタデータ `frontchannelLogoutUri`・`frontchannelLogoutSessionRequired` の型（`RegisteredClient` の拡張） |
| `client-metadata.ts` | クライアントの URI を読む `frontchannelLogoutUriOf()`（`POST /register` で登録したクライアントの `frontchannel_logout_uri` も読む）と、開いてよい URI の規則 `isOpenableFrontchannelLogoutUri()` |
| `logout-uri.ts` | 登録された URI に `iss` と `sid` を足す `buildFrontChannelLogoutUri()` と、`frontchannel_logout_uri` に登録できる URI かを判定する `isRegistrableFrontChannelLogoutUri()` |
| `logout-uris.ts` | 終えたセッションのクライアントの URI に `iss` と `sid` を付けて返す `frontchannelLogoutUrisOf()` |
| `steps/validate-frontchannel-logout-metadata.ts` | `POST /register` の `frontchannel_logout_uri` と `frontchannel_logout_session_required` を検証して登録するステップ（動的クライアント登録が有効なときだけ呼ばれる） |
| `feature.ts` | ディスカバリーのメタデータと、セッションを終えたときに URI を返す `session.ended` のフック |

iframe を並べる画面は、RP-Initiated Logout の機能の `logoutNotificationPage`（Next.js は `logout/screens.ts` の `logoutNotificationScreen()`）です。
画面の作りは [RP-Initiated Logout](../rp-initiated-logout/) の「生成されるもの」にあります。

## iframe で開く URI

登録した URI のクエリを残したまま、次の 2 つのクエリパラメーターを足します（§2）。

| パラメーター | 値 |
|---|---|
| `iss` | OP の Issuer Identifier |
| `sid` | 終えたセッションの `sid`。そのセッションで発行した ID トークンの `sid` と同じ値です |

`https://rp.example/frontchannel_logout?tenant=a` を登録したクライアントには、`https://rp.example/frontchannel_logout?tenant=a&iss=https%3A%2F%2Fop.example&sid=...` を開きます。
RP は、`iss` と `sid` を、受け取った ID トークンの `iss` と `sid` と比べて、一致しない要求を無視できます。

## 既知の制約

- サードパーティの Cookie を送らないブラウザでは、iframe の中のリクエストに RP の Cookie が付かず、RP がセッションを終えられないことがあります。OP はそれを見つけられません。サーバー間で知らせるには [Back-Channel Logout](../backchannel-logout/) を併用します
- 応答しない RP がいても、戻り先へは 5 秒で移ります。その RP にはログアウトが伝わらないことがあります
- この機能を有効にする前にログインしたセッションは、ログインしたクライアントの記録を持たないので、どの RP の URI も開きません
- `frontchannel_logout_session_required` の値は読みません。`iss` と `sid` は常に付きます

## トラブルシューティング

- **ログアウトの画面に iframe が出ない**：ログアウトしたセッションで、そのクライアントにログインしたか確かめてください。記録されるのは、この機能を有効にした後のログインです。クライアントの `frontchannelLogoutUri` が `https` か `http` の絶対 URI かも確かめてください
- **RP がログアウトしない**：ブラウザがサードパーティの Cookie を送っているか確かめてください。RP の応答に `X-Frame-Options: DENY` や、OP のオリジンを含まない `Content-Security-Policy: frame-ancestors` があると、iframe は読み込まれません
- **RP が `sid` を見つけられない**：RP が受け取った ID トークンに `sid` が入っているか確かめてください。この機能を有効にする前に発行した ID トークンには入っていません

## 参考資料

- [OpenID Connect Front-Channel Logout 1.0](https://openid.net/specs/openid-connect-frontchannel-1_0.html)
- [OpenID Connect RP-Initiated Logout 1.0](https://openid.net/specs/openid-connect-rpinitiated-1_0.html)
