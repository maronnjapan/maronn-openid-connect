---
title: Workload Authorization Grant（draft-02）
description: プラットフォームが動かす Agent に、Workload Identity Provider が署名したアサーションと引き換えでアクセストークンを発行する Workload Authorization Grant（個人ドラフト第 2 版）の、認可サーバーの役割の試験実装。
---

:::caution[Experimental / 個人ドラフトの第 2 版]
この機能は**試験実装**です。API・設定・生成コードの構造は予告なく変更されることがあります。
準拠先は IETF の**個人ドラフト**（draft-carleton-workload-authz-grant-02）で、ワーキンググループに採択された文書ではありません。改版でクレーム、エラー、メタデータが変わる可能性があります。
どの版に従っているかを取り違えないよう、feature-id、設定、関数、エラーの名前はすべて `wag-draft-02`（`wagDraft02` / `WagDraft02`）で始まります。別の版に対応するときは、別の名前の機能として追加します。
`@maronn-openid-connect/experimental` のバージョンを固定して使ってください。詳細は [Experimental 機能とは](../) を参照してください。
:::

## 概要

**Workload Authorization Grant（WAG）** は、プラットフォームが作って動かす Agent（AI エージェントなどのワークロード）に、認可サーバーがアクセストークンを発行するための JWT アサーションです。
プラットフォームの **Workload Identity Provider** が Agent ごとに短命の WAG に署名し、Agent はそれを JWT Bearer Grant（RFC 7523 §2.1）として認可サーバーへ提示します。

認可サーバーは Agent を 1 つずつ登録しません。
信頼するのは Workload Identity Provider で、管理者はその**登録**（issuer identifier、鍵、方針）を 1 回だけ設定します。
その Workload Identity Provider が名前を付けた Agent は、登録の方針が許可する範囲のアクセストークンを得られます。

この機能は、生成 OP に**認可サーバーの役割だけ**を追加します。
Workload Identity Provider、Agent、リソースサーバーの役割は含みません。

```text
Agent                 Workload Identity Provider        認可サーバー（生成 OP）       リソースサーバー
  |--(1) WAG を求める ------->|                              |                          |
  |<----- WAG（短命の JWT）---|                              |                          |
  |--(2) jwt-bearer + assertion + resource ----------------->|  登録に照らして検証        |
  |<----- Access Token（aud は resource だけ）----------------|                          |
  |--(3) API リクエスト（Access Token 添付）------------------------------------------->|
```

## 対応仕様

| 仕様 | 対応範囲 |
|---|---|
| WAG draft-02 §4 | Agent を「登録と `sub` の組」で表す。アクセストークンの `sub` と `client_id` は `<登録の id>:<sub>` |
| WAG draft-02 §5 | `jwt-bearer` グラントでの受領。クライアント認証を求めない、`client_id` に意味を持たせない、Agent ごとのクライアント登録を求めない、リフレッシュトークンを発行しない、アクセストークンをアサーションより長生きさせない |
| WAG draft-02 §5.1 | `typ: oauth-wag+jwt`、必須のクレーム（`iss` / `sub` / `aud` / `exp` / `iat` / `jti`）、`aud` は issuer identifier（とトークンエンドポイントの URL） |
| WAG draft-02 §6.1 / §6.3 | 登録の一致（`iss` の文字列比較と、任意のテナントのクレーム）、一致は高々 1 つ、一致した登録の鍵でだけ署名を検証する |
| WAG draft-02 §6.2 | 登録ごとの方針（`permissions`）で、許可するスコープとリソースを決める |
| WAG draft-02 §7 | `invalid_grant` / `invalid_scope` / `invalid_target`、誰が対処すべきかで始まる `error_description`、`error_uri` |
| WAG draft-02 §8 | メタデータ（`authorization_grant_profiles_supported` に `urn:ietf:params:oauth:grant-profile:wag`、`grant_types_supported` に jwt-bearer の URN） |
| WAG draft-02 §10 | `nickname` を認可の判断にも、トークンにも、レコードにも使わない |
| RFC 7523 §3.1 | リクエストがクライアントの資格情報を送ったときは、ほかのグラントと同じ手順で検証する。正しくなければ 401 の `invalid_client` で拒否し、正しければ WAG を引き換える |
| RFC 8707 | `resource` を必須にしている（draft-02 §5 が認める拒否）。アクセストークンの `aud` は、その 1 つのリソースだけ |
| 鍵の場所を Workload Identity Provider のメタデータから見つけること（draft-02 §6.1） | **非対応**（鍵は登録の `jwks` か `jwksUri` で与える） |
| `jti` による再提示の拒否（draft-02 §9 の MAY） | **非対応**（有効期間のあいだ、同じアサーションを何度でも提示できる） |
| DPoP によるアクセストークンの束縛 | **非対応**（拡張機能 `dpop` を有効にしても、WAG のアクセストークンは `Bearer`） |
| Agent の数の上限、管理者による Agent ごとの停止（draft-02 §9） | **非対応**（止めるときは、登録の `permissions` で拒否するか、登録を外す） |

## 前提条件

- 生成 OP を `--enable wag-draft-02` で作成していること
- Workload Identity Provider の issuer identifier が、クエリとフラグメントのない `https` の URL であること
- Workload Identity Provider の署名鍵（JWK Set）か、その URL が分かっていること
- リソースサーバーが、`aud` に自分のリソース識別子だけを持つアクセストークンを受け付けること

## 有効化

```bash
maronn-oidc generate hono --enable wag-draft-02
pnpm add @maronn-openid-connect/experimental
```

`--enable wag-draft-02` を付けずに生成した出力には `features/wag-draft-02/` が含まれず、トークンエンドポイントのパイプラインからも WAG のブロックと import が消えます。

`--enable id-jag` と併用できます。
どちらも `jwt-bearer` グラントを使うので、アサーションの `typ` で振り分けます。
`typ` が `oauth-wag+jwt` のアサーションはこの機能が、それ以外は `id-jag` が処理します。
`id-jag` がないときは、`typ` が `oauth-wag+jwt` でないアサーションを `invalid_grant` で拒否します。

## 生成されるもの

Hono / Express / Fastify では、この機能のコードはすべて `features/wag-draft-02/` にあります。

| ファイル | 内容 |
|---|---|
| `features/wag-draft-02/redemption.ts` | WAG の引き換え（`redeemPresentedWagDraft02`）と、`WagDraft02Error` のエラー応答 |
| `features/wag-draft-02/steps/dispatch-wag-draft-02.ts` | クライアントの資格情報を送らないリクエストの WAG を引き換えるステップ（`redeemWagDraft02`） |
| `features/wag-draft-02/steps/dispatch-authenticated-wag-draft-02.ts` | クライアントの資格情報を送り、認証を通ったリクエストの WAG を引き換えるステップ（`redeemAuthenticatedWagDraft02`） |
| `features/wag-draft-02/config.ts` | 設定値 `wagDraft02Config` と、登録の鍵（JWK Set）を取得するヘルパ |
| `features/wag-draft-02/feature.ts` | jwt-bearer の URN の登録（`grant_types_supported` にも載る）と、draft-02 §8 のメタデータ |

引き換えは、`endpoints/token/pipeline.ts` の、2 つの `(feature: wag-draft-02)` のブロックから呼ばれます。

- `[dispatch-wag-draft-02]` は、リクエストを読んだ直後、クライアントの認証より前にあります。WAG のリクエストにはクライアント認証が要らないためです。クライアントの資格情報（`Authorization: Basic`、`client_secret`、`client_assertion`）を送ったリクエストには、ここでは応答しません。
- `[dispatch-authenticated-wag-draft-02]` は、クライアントの認証のすぐ後にあります。資格情報を送り、認証を通ったリクエストの WAG を引き換えます。

どちらのブロックも、同じ検証をして、同じアクセストークンを発行します。認証したクライアントは、トークンに現れません。
Next.js では、`_oidc-provider/endpoints/token/pipeline.ts` の同じブロックから、`_oidc-provider/features/wag-draft-02/` の同じファイルが呼ばれます。

**新しいエンドポイントは増えません。** 既存のトークンエンドポイントに分岐が 2 つ加わるだけです。

検証の各段は `@maronn-openid-connect/experimental/wag-draft-02` の独立した関数（`matchWagDraft02Registration`、`verifyWagDraft02Signature`、`validateWagDraft02Claims`、`resolveWagDraft02Resource`、`resolveWagDraft02Scope` など）で、生成コードがそれを順に呼びます。
段を差し替えたり、間に独自の確認を挟んだりするときは、生成された `redemption.ts` を編集します。

## 設定

生成された `features/wag-draft-02/config.ts`（Next.js は `_oidc-provider/features/wag-draft-02/config.ts`）が `wagDraft02Config` を export します。

```typescript
export const wagDraft02Config = {
  // 信頼する Workload Identity Provider の登録。既定は空（fail safe）
  registrations: [] as WagDraft02RegistrationConfig[],
  // issuer と jwksUri に http を許す。ローカル開発専用
  allowInsecureIssuers: false,
  // error_uri に入れるリンク。誰が対処すべきかで分ける
  errorUris: {} as { administrator?: string; platform?: string },
};
```

登録は、アプリの起動時に足します。

```typescript
import { wagDraft02Config } from './oidc-provider/features/wag-draft-02/config.js';

wagDraft02Config.registrations.push({
  // 登録の名前。アクセストークンは Agent を `<id>:<sub>` で表す
  id: 'acme-agents',
  // Workload Identity Provider の issuer identifier。アサーションの iss と文字列で比べる
  issuer: 'https://agents.platform.example',
  // 鍵。JWK Set をそのまま書く jwks か、その URL の jwksUri（取得して 300 秒キャッシュ）
  jwksUri: 'https://agents.platform.example/jwks.json',
  // 複数の Workload Identity Provider が 1 つの issuer identifier を共有するときだけ書く
  // tenant: { claim: 'tenant', value: 'acme' },
  // この登録の方針。検証済みのクレーム（nickname を除く）から、許可するスコープとリソースを返す
  permissions: (claims) => ({
    scopes: ['tickets.read'],
    resources: ['https://mcp.acme.example'],
  }),
});
```

- 登録が空のままでは、WAG は 1 枚も受理されません。
- 登録を足すことは、その Workload Identity Provider が名前を付ける**すべての Agent** に、`permissions` が返す範囲のアクセスを許すことです。Agent ごとの承認の手順はありません。
- `permissions` に渡るクレームの意味は、その Workload Identity Provider が決めます。登録の間で同じ対応付けを使い回さないでください（draft-02 §6.2）。
- `permissions` は `nickname` を受け取りません。`nickname` は表示用の名前で、認可に使ってはならない値です（draft-02 §10）。
- `id` は、アクセストークンとレコードが Agent を表す値の一部です。トークンや記録が使われているあいだは変えないでください。
- 同じ `issuer` の登録を複数置くときは、すべてに同じ `tenant.claim` と、互いに異なる `tenant.value` を書きます。そうでない一覧は、1 つのアサーションが複数の登録に一致しうるので、リクエストのたびに 500 の `server_error` になります。

## 使い方

Agent は、Workload Identity Provider から受け取った WAG を、トークンエンドポイントへ提示します。
クライアントの資格情報は要りません。
送ったときは、認可サーバーがほかのグラントと同じ手順で検証してから、WAG を引き換えます。

```bash
curl -s -X POST https://as.example.com/token \
  -d 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer' \
  -d "assertion=${WAG}" \
  -d 'resource=https://mcp.acme.example' \
  -d 'scope=tickets.read'
# => {"access_token":"...","token_type":"Bearer","expires_in":300,"scope":"tickets.read"}
```

WAG は次の形の JWT です。

```text
ヘッダー: {"typ":"oauth-wag+jwt","alg":"ES256","kid":"..."}
ペイロード: {
  "iss": "https://agents.platform.example",   // 登録の issuer と一致
  "sub": "agent-7f3a",                          // Agent の識別子
  "aud": "https://as.example.com",              // この OP の issuer identifier（1 つだけ）
  "exp": 1780000300, "iat": 1780000000, "jti": "...",
  "scope": "tickets.read",                      // 任意
  "nickname": "Ticket triage agent"             // 任意。表示用
}
```

発行されるアクセストークンは次のとおりです。

- `sub` と `client_id` は、どちらも `<登録の id>:<アサーションの sub>`（例: `acme-agents:agent-7f3a`）です。
- `aud` は、求められた `resource` だけです。UserInfo エンドポイントは入りません。
- 有効期間は、設定の `accessTokenExpiresIn` と、アサーションを受け付けられる残りの時間（`exp` に 60 秒の時計のずれを足した時刻まで）の、短いほうです。
- `scope` を省いたリクエストには、アサーションの `scope` クレームのスコープを発行します。アサーションにもなければ、スコープのないアクセストークンを発行します。
- 応答に `refresh_token` と `id_token` は含まれません。アクセストークンが切れたら、Agent は新しい WAG を取り直して提示します。

リクエストが `Authorization: Basic`、`client_secret`、`client_assertion` のどれかを送ったときは、ほかのグラントと同じ手順でクライアントを認証し、失敗すれば 401 の `invalid_client` で応答します（RFC 7523 §3.1）。
`client_id` だけを送っても、無視します。

## エラー

`error_description` は、誰が対処すべきかで始まります。
認可サーバーの管理者なら `An administrator of the authorization server must act: `、プラットフォームなら `The platform must act: ` です。
`wagDraft02Config.errorUris` に対処すべき側のリンクがあれば、`error_uri` に入ります。

| 状況 | error | 対処する側 |
|---|---|---|
| `assertion` がない | `invalid_request` | プラットフォーム |
| JWS として読めない、`typ` が `oauth-wag+jwt` でない | `invalid_grant` | プラットフォーム |
| アサーションに一致する登録がない | `invalid_grant` | 管理者 |
| 署名を検証できない、`alg` が `none`、ヘッダーに `jwk` / `jku` / `x5c` / `x5u` がある | `invalid_grant` | プラットフォーム |
| 必須のクレームがない、`aud` がこの OP を指す 1 つの値でない、`exp` / `iat` が受け付けられない | `invalid_grant` | プラットフォーム |
| `resource` がない | `invalid_target` | プラットフォーム |
| `resource` を登録の方針が許可していない | `invalid_target` | 管理者 |
| 求めたスコープがアサーションの `scope` クレームにない | `invalid_scope` | プラットフォーム |
| 求めたスコープを登録の方針が許可していない | `invalid_scope` | 管理者 |
| OP の設定 `requireSenderConstrainedAccessTokens` が `true` | `invalid_request` | 管理者 |
| 登録の一覧が検査に落ちる、鍵を取得できない | 500 の `server_error` | （この OP の設定） |

## 制限事項

- 鍵は、登録の `jwks` か `jwksUri` で与えます。Workload Identity Provider のメタデータから鍵の場所を見つける手順は持ちません。
- `jwksUri` から取得した JWK Set は 300 秒キャッシュします。Workload Identity Provider が鍵を入れ替えてから、最長でその時間だけ反映が遅れます。
- `jti` は覚えません。同じアサーションは、有効期間のあいだ何度でも提示できます。Workload Identity Provider が WAG を短命にすることが前提です。
- Agent の一覧、数の上限、Agent ごとの停止の画面はありません。イントロスペクションと失効のエンドポイントは、`<登録の id>:<sub>` で Agent を表すレコードを読みます。
- アクセストークンは `Bearer` です。DPoP の鍵に束縛せず、DPoP proof も検証しません。ただし、拡張機能 `dpop` を有効にしていて、リクエストが `DPoP` ヘッダーとクライアントの資格情報の両方を送ったときは、クライアントの認証の前にある `dpop` のブロックが、ヘッダーの形と nonce を確かめます。
- 拡張機能 `mtls` を有効にしていても、アクセストークンをクライアント証明書に束縛しません。証明書束縛（`tls_client_certificate_bound_access_tokens`）を登録したクライアントが資格情報と一緒に WAG を送っても、証明書を求めません。`client_id` とクライアント証明書だけを送ったリクエストは、資格情報を送っていないリクエストとして扱い、証明書を登録と照らしません。
- 送信者制約のあるアクセストークンだけを発行する設定（[`requireSenderConstrainedAccessTokens`](../../guides/fapi-2-0/)）を `true` にした OP では、WAG を引き換えられません。アサーションを検証する前に、400 の `invalid_request` で拒否します。WAG のアクセストークンが、束縛の無い `Bearer` だからです。
- 機密クライアントだけを受け付ける設定（`requireConfidentialClients`）は、WAG のリクエストには効きません。WAG のリクエストは、登録したクライアントを名指さないからです。
- アクセストークンの `aud` に入るリソースは 1 つです。複数のリソースを使う Agent は、リソースごとにアクセストークンを取ります。

## 関連資料

- [draft-carleton-workload-authz-grant-02](https://www.ietf.org/archive/id/draft-carleton-workload-authz-grant-02.txt)
- [RFC 7523: JWT Profile for OAuth 2.0 Client Authentication and Authorization Grants](https://datatracker.ietf.org/doc/html/rfc7523)
- [RFC 8707: Resource Indicators for OAuth 2.0](https://datatracker.ietf.org/doc/html/rfc8707)
- [Cross-App Access / ID-JAG](../id-jag/)（同じ `jwt-bearer` グラントを使う、ユーザーの ID を引き継ぐ別のプロファイル）
