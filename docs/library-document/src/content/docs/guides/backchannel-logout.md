---
title: Back-Channel Logout
description: OP のブラウザセッションを終えたときに、ログインしていた RP へサーバー間でログアウトを知らせる OpenID Connect Back-Channel Logout 1.0 の設定と使い方。
---

この機能は既定では無効です。
`--enable backchannel-logout` で、CLI が実装を `features/backchannel-logout/`（Next.js は `_oidc-provider/features/backchannel-logout/`）に生成します。

## 概要

[RP-Initiated Logout](../rp-initiated-logout/) で OP のブラウザセッションを終えても、同じセッションでログインしたほかの RP は、自分のセッションを持ち続けます。
Back-Channel Logout 1.0 は、OP がセッションを終えたことを、ブラウザを通さずに RP のサーバーへ直接知らせる仕組みです。

`--enable backchannel-logout` で生成した OP は、ログアウトのエンドポイント（`/logout` と `/logout/approve`）がブラウザセッションを終えると、そのセッションでログインしたクライアントのうち `backchannel_logout_uri` を登録したものへ、ログアウトトークンを POST します。

```text
POST /backchannel_logout HTTP/1.1
Host: rp.example
Content-Type: application/x-www-form-urlencoded

logout_token=eyJhbGciOiJSUzI1NiIsInR5cCI6ImxvZ291dCtqd3QiLCJraWQiOiIuLi4ifQ...

HTTP/1.1 200 OK
```

RP は、ログアウトトークンの `sid`（または `sub`）が指すセッションを終えて、200 で答えます（§2.8）。
200 の代わりに 204 を返すフレームワークがあるので、OP は 204 も成功として扱います。

## 対応仕様

- [OpenID Connect Back-Channel Logout 1.0](https://openid.net/specs/openid-connect-backchannel-1_0.html)（Final, errata set 1）

次はスコープ外です。

- Session Management 1.0。別の機能 [`session-management`](../session-management/) が実装します
- Front-Channel Logout 1.0。別の機能 [`frontchannel-logout`](../frontchannel-logout/) が実装します
- ログアウトのエンドポイント以外で終わるセッションの通知（`prompt=login` での作り直しなど）
- 失敗した送信の送り直し

## 前提条件

`--enable rp-initiated-logout` も指定します。
ログアウトトークンを送るのは、RP-Initiated Logout のログアウトのエンドポイントがセッションを終えたときだけだからです。

## 有効化

```bash
maronn-oidc generate hono --enable rp-initiated-logout --enable backchannel-logout
pnpm add hono @maronn-openid-connect/core
```

有効にすると、次の点も変わります。

- ブラウザセッションで発行する ID トークンに `sid` が入ります。値は、`sid:` を前に付けたセッション ID の SHA-256 を base64url で表した 43 文字で、セッション ID そのものではありません。`offline_access` のリフレッシュトークンで発行し直す ID トークンには入りません
- ブラウザセッションごとに、ログインしたクライアントが記録されます（`BrowserSessionStorage` の `addClient()`）。記録されるのは、認可コードを発行したとき、インプリシットフローとハイブリッドフローでトークンを返したとき、同意画面で承認されたときです
- ディスカバリーに `backchannel_logout_supported: true` と `backchannel_logout_session_supported: true` が出て、`claims_supported` に `sid` が加わります

この機能はエンドポイントを足しません。
frontchannel-logout と backchannel-logout のどちらも有効にしない場合、ID トークンに `sid` は入らず、ログインしたクライアントも記録されません。

## 設定

### 送り先の登録

ログアウトトークンの送り先は、クライアントメタデータ `backchannel_logout_uri`（Back-Channel Logout 1.0 §2.2）として**クライアントごとに**登録します。
クライアントの登録（`registerClient()`、生成されたアプリの `OIDC_CLIENTS_JSON`）では、`backchannelLogoutUri` に書きます。

```typescript
await registerClient(db, {
  clientId: 'my-client',
  redirectUris: ['https://rp.example/callback'],
  postLogoutRedirectUris: ['https://rp.example/loggedout'],
  backchannelLogoutUri: 'https://rp.example/backchannel_logout',
});
```

`backchannelLogoutUri` を書かないクライアントには、ログアウトトークンを送りません。
`backchannelLogoutSessionRequired`（`backchannel_logout_session_required`）も書けますが、この OP は値によらずログアウトトークンに `sid` を入れるので、送り方は変わりません。

### 動的クライアント登録

`--enable dynamic-client-registration` も有効にした OP では、登録エンドポイントのパイプラインに `[validate-backchannel-logout-metadata]` のブロックが入り、`POST /register` のメタデータに `backchannel_logout_uri` と `backchannel_logout_session_required` を入れて登録できます。

- `backchannel_logout_uri`：フラグメントを含まない絶対 URI で、スキームが `https` のもの。`http` は機密クライアント（`token_endpoint_auth_method` が `none` でないクライアント）にだけ認めます
- `backchannel_logout_session_required`：真偽値。省略すると `false` を登録します

規則に反する値は `400 invalid_client_metadata` で拒否され、登録した値は 201 の応答で返ります。
この機能を有効にした OP では、`backchannel_logout_session_required` を送らなかった登録の 201 の応答にも、`backchannel_logout_session_required: false` が入ります。

登録では、次の節の送り先の規則（公開されたホストだけ）を確かめません。
機密クライアントが登録した `http` の URI やプライベートアドレスの URI も受け付けますが、`allowInsecureClientJwksUri` が `false` の OP は、そこへ送りません。

### 送り先の規則

OP は、ログアウトトークンを送る前に、宛先をクライアントの `jwks_uri` と同じ規則（core の `validateClientJwksUri()`）で確かめます。
送るのは、次をすべて満たす URI だけです。

- 絶対 URL で、フラグメントと userinfo を含まない
- スキームが `https` である
- ホストが `localhost` や、ループバック・プライベート・リンクローカルの IP アドレスのリテラルでない

送り先を OP の内側のネットワークへの踏み台にさせないための規則です。
手元の開発で `http://localhost:3001/backchannel_logout` のような RP へ送るときは、`ProviderConfig` の `allowInsecureClientJwksUri` を `true` にします（生成されたアプリでは環境変数 `OIDC_ALLOW_INSECURE_CLIENT_JWKS_URI=1`）。
この設定は、クライアントの `jwks_uri` からの鍵の取得にも効きます（[CLI のガイド](../cli/) の `jwks_uri` の節）。
本番では `true` にしないでください。

ホストの名前が DNS でどのアドレスに解決されるかは確かめません。
解決先まで縛るときは、egress プロキシを通る fetch を渡します。
Hono / Express / Fastify は `createApp` / `applyOidc` の `outboundFetch` オプションに、Next.js は `_oidc-provider/provider.ts` の `outboundFetch` に渡します。
ログアウトトークンの送信も、この fetch を通ります。

### `backchannelLogoutConfig`

`features/backchannel-logout/config.ts`（Next.js は `_oidc-provider/features/backchannel-logout/config.ts`）の `backchannelLogoutConfig` を編集します。

```typescript
export const backchannelLogoutConfig = shared('backchannelLogoutConfig', () => ({
  logoutTokenExpiresIn: 120,
  requestTimeoutMs: 5000,
}));
```

| 設定 | 既定値 | 意味 |
|---|---|---|
| `logoutTokenExpiresIn` | `120` | ログアウトトークンの有効な秒数。`exp` は `iat` にこの値を足した時刻になります |
| `requestTimeoutMs` | `5000` | 1 つの RP の応答を待つミリ秒。過ぎるとその送信を打ち切ります |

## 生成されるもの

Hono / Express / Fastify では、この機能のファイルはすべて `features/backchannel-logout/` にあります。
Next.js では `_oidc-provider/features/backchannel-logout/` にあり、route group は生成されません。

| ファイル | 内容 |
|---|---|
| `config.ts` | 設定値 `backchannelLogoutConfig` と、クライアントメタデータ `backchannelLogoutUri`・`backchannelLogoutSessionRequired` の型（`RegisteredClient` の拡張） |
| `client-metadata.ts` | クライアントの送り先を読む `backchannelLogoutUriOf()`（`POST /register` で登録したクライアントの `backchannel_logout_uri` も読む）と、送り先の規則 `isAllowedBackchannelLogoutUri()` |
| `logout-token-claims.ts` | ログアウトトークンの claim を組み立てる `buildLogoutTokenClaims()` と、`typ` の値 `LOGOUT_TOKEN_TYPE`（`logout+jwt`）、イベントの名前 `BACKCHANNEL_LOGOUT_EVENT` |
| `logout-token.ts` | ログアウトトークンの署名鍵を選ぶ `selectLogoutTokenSigningKey()` と、署名する `signLogoutToken()` |
| `logout-request.ts` | ログアウトリクエストの本文を作る `buildLogoutRequestBody()` と、RP の応答を成功とみなすかを決める `isSuccessfulLogoutResponse()` |
| `delivery.ts` | 1 つの RP へ送る `sendLogoutRequest()` と、セッションのクライアントへ並べて送る `notifyBackchannelLogout()` |
| `steps/validate-backchannel-logout-metadata.ts` | `POST /register` の `backchannel_logout_uri` と `backchannel_logout_session_required` を検証して登録するステップ（動的クライアント登録が有効なときだけ呼ばれる） |
| `feature.ts` | ディスカバリーのメタデータと、セッションを終えたときに送信を始める `session.ended` のフック |

## ログアウトトークン

ログアウトトークンは、送り先のクライアントの ID トークンと同じ鍵と `alg` で署名した JWT です。
クライアントが `id_token_signed_response_alg` を登録していればその `alg`、なければ設定の `requiredResponseSigningAlg`、それもなければ RS256 の鍵を使います。
JOSE ヘッダーの `typ` は `logout+jwt` です（§2.4 の RECOMMENDED）。

| claim | 値 |
|---|---|
| `iss` | OP の Issuer Identifier |
| `aud` | 送り先のクライアントの `client_id` |
| `iat` | 発行した時刻 |
| `exp` | `iat` に `logoutTokenExpiresIn` を足した時刻 |
| `jti` | 乱数の文字列 |
| `events` | `{"http://schemas.openid.net/event/backchannel-logout": {}}` |
| `sub` | セッションの End-User。ID トークンの `sub` と同じ値です |
| `sid` | 終えたセッションの `sid`。そのセッションで発行した ID トークンの `sid` と同じ値です |

`sub` と `sid` は、どのログアウトトークンにも両方入れます。
`nonce` は入れません（§2.4 で禁止）。

## 送り方

- 送信はすべて同時に始め、すべてが終わるか打ち切られるまで、ログアウトのエンドポイントは応答を待ちます。End-User が待つ時間は、遅くとも `requestTimeoutMs` ほどです
- 本文は `application/x-www-form-urlencoded` の `logout_token` だけです（§2.5）
- リダイレクトには従いません。リダイレクトの応答は失敗として扱います
- 200 と 204 を成功とします。それ以外の状態コード、打ち切り、接続の失敗は失敗です
- 失敗は、宛先のホストと理由だけを `console.warn` に書きます。ログアウトトークンと URI の全体はログに書きません
- 失敗しても例外を投げず、送り直しません。End-User のログアウトはそのまま終わります

## 既知の制約

- 送信に失敗した RP には、ログアウトが伝わりません。送り直しの仕組みはありません
- この機能を有効にする前にログインしたセッションは、ログインしたクライアントの記録を持たないので、どの RP にも送りません
- `sub` は、ディスカバリーの `subject_types_supported` が示す `public` の Subject Identifier です
- 設定やデータベースで登録したクライアントの `backchannelLogoutUri` は、登録のときには確かめず、送る前に送り先の規則で確かめます
- `backchannel_logout_session_required` の値は読みません。`sid` は常に入ります

## トラブルシューティング

- **RP にログアウトトークンが届かない**：ログの `[oidc-provider] did not send a back-channel logout request to <host>` は、送り先の規則で止めたことを示します。`https` の公開されたホストか確かめてください。手元の開発なら `allowInsecureClientJwksUri` を `true` にします
- **RP が `sid` を見つけられない**：RP が受け取った ID トークンに `sid` が入っているか確かめてください。この機能を有効にする前に発行した ID トークンには入っていません
- **署名を検証できない**：ログアウトトークンは、そのクライアントの ID トークンと同じ鍵で署名します。RP は ID トークンと同じ `jwks_uri` の鍵で検証してください

## 参考資料

- [OpenID Connect Back-Channel Logout 1.0](https://openid.net/specs/openid-connect-backchannel-1_0.html)
- [RFC 8725 §3.10: Do Not Trust Received Claims](https://www.rfc-editor.org/rfc/rfc8725#section-3.10)
