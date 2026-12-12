---
title: FAPI 2.0 Security Profile の設定
description: 生成した OP を、FAPI 2.0 Security Profile の認可サーバーの要求に合わせる 3 つの設定と、あわせて要る設定。
---

[FAPI 2.0 Security Profile](https://openid.net/specs/fapi-security-profile-2_0-final.html) は、認可サーバーに、OpenID Connect や OAuth 2.0 が任意にしている振る舞いのいくつかを必須にしています。生成される OP は、そのうち 3 つを、既定では無効の設定として持っています。

| 設定（`ProviderConfig`） | 既定 | `true` にしたときの動き |
|---|---|---|
| `requireIssuerAsClientAssertionAudience` | `false` | クライアントアサーションの `aud` に、issuer の文字列だけを受け付ける |
| `requireSenderConstrainedAccessTokens` | `false` | 鍵にも証明書にも束縛できないアクセストークンを発行しない |
| `requireConfidentialClients` | `false` | パブリッククライアントを受け付けない |

どの設定も既定は `false` で、設定しない OP の動きは変わりません。三つは互いに独立で、一つだけを有効にできます。

:::note
この三つの設定を有効にした OP が FAPI 2.0 の認定を取れることは、まだ確かめていません。OIDF Conformance Suite の FAPI 2.0 のプランを実行する構成はリポジトリの `tests/conformance` にありますが、このドキュメントを書いた時点では、三つの設定を入れた実装でプランを実行していません。
:::

## クライアントアサーションの aud を issuer に限る

`requireIssuerAsClientAssertionAudience: true` にすると、`private_key_jwt` のクライアントアサーションの `aud` が、issuer と同じ**文字列**のときだけ受け付けます（FAPI 2.0 Security Profile §5.3.2.1）。

| `aud` | 既定 | `true` |
|---|---|---|
| issuer の文字列 | 受け付ける | 受け付ける |
| 呼ばれたエンドポイントの URL（トークンエンドポイントなど） | 受け付ける | `invalid_client` |
| issuer を入れた配列（issuer だけの配列も含む） | 受け付ける | `invalid_client` |
| 呼ばれたエンドポイントの mTLS 用の別名の URL | 受け付ける | `invalid_client` |

クライアントを認証するすべてのエンドポイント（トークン、PAR、イントロスペクション、失効、デバイス認可、CIBA）に効きます。

OIDC Core 1.0 §9 は、`aud` をトークンエンドポイントの URL にすることを勧めています（SHOULD）。そうしている既存のクライアントは、この設定を `true` にすると認証できなくなります。

## 送信者制約のないアクセストークンを発行しない

`requireSenderConstrainedAccessTokens: true` にすると、発行するアクセストークンを DPoP の鍵にもクライアント証明書にも束縛できないリクエストを拒否します（FAPI 2.0 Security Profile §5.3.2.1）。

- **トークンエンドポイント**：束縛の決まらなかったリクエストを、400 の `invalid_request` で拒否します。グラントの種類によらず効きます。実験的な機能 [`wag-draft-02`](../../experimental/wag-draft-02/) の Workload Authorization Grant は、発行するアクセストークンがいつも束縛の無い `Bearer` なので、DPoP proof や証明書を付けても拒否します。
- **認可エンドポイント**：`token` を含む `response_type`（`id_token token`、`code token`、`code id_token token`）を、`unsupported_response_type` で拒否します。認可エンドポイントから返すアクセストークンは、束縛できないためです。
- **Discovery**：`response_types_supported` に、`token` を含むものを出しません。
- **動的クライアント登録**：`token` を含む `response_types` の登録を、400 の `invalid_client_metadata` で拒否します。

束縛は、拡張機能の [`dpop`](../dpop/)（DPoP proof を送ったリクエスト）か [`mtls`](../mtls/)（証明書束縛を登録したクライアントの、証明書を提示したリクエスト）が決めます。

:::caution
`dpop` も `mtls` も有効にしていない OP でこの設定を `true` にすると、束縛がいつも決まらないので、トークンを一つも発行できません。
:::

設定が縛るのは発行だけです。設定を `true` にする前に発行した束縛のないアクセストークンは、期限が切れるまで使えます。

既定の並びでは、ID-JAG の発行（`id-jag` 機能。アクセストークンを発行しないグラント）の、束縛のないリクエストも拒否します。

## 機密クライアントだけを受け付ける

`requireConfidentialClients: true` にすると、パブリッククライアント（`token_endpoint_auth_method` が `none` のクライアント）を受け付けません（FAPI 2.0 Security Profile §5.3.2.1）。

| 場所 | 動き |
|---|---|
| 動的クライアント登録（`POST /register`） | `token_endpoint_auth_method` が `none` の登録を、400 の `invalid_client_metadata` で拒否する |
| Discovery | `token_endpoint_auth_methods_supported` に `none` を出さない |
| クライアントを認証するエンドポイント（トークン、PAR、イントロスペクション、失効、デバイス認可、CIBA） | 登録済みのパブリッククライアントのリクエストを、`invalid_client` で拒否する |
| 認可エンドポイント | 登録済みのパブリッククライアントの認可リクエストを、`unauthorized_client` で拒否する（クライアントへリダイレクトして返す） |

設定を `true` にする前に登録したパブリッククライアントと、設定やデータベースに直接書いたパブリッククライアントも、リクエストのたびに拒否します。

認可エンドポイントは、登録した認証方式に `none` があるクライアントと、`clientType` が `public` のクライアントを、パブリッククライアントとして扱います。

## あわせて要る設定

FAPI 2.0 Security Profile の認可サーバーには、三つの設定のほかにも要るものがあります。生成される OP では、次のように用意します。

| FAPI 2.0 の要求 | 生成 OP での用意 |
|---|---|
| PAR を必須にする（§5.3.2.2） | `--enable par` で生成し、`parConfig.requirePushedAuthorizationRequests` を `true` にする |
| PKCE の S256 を必須にする（§5.3.2.2） | 既定（`pkce` 機能）。`allowNonPkceAuthorizationCodeFlow` を `true` にしない |
| 送信者制約に DPoP か mTLS を使う（§5.3.2.1） | `--enable dpop` か `--enable mtls` で生成する |
| クライアント認証に `private_key_jwt` か mTLS を使う（§5.3.2.1） | クライアントを `private_key_jwt` で登録する。mTLS を使うなら、`--enable mtls` で生成し、クライアントを `self_signed_tls_client_auth` か `tls_client_auth` で登録する（[mTLS（拡張）](../mtls/)） |
| 署名に PS256、ES256、EdDSA を使う（§5.4） | ES256 の署名鍵を `signingKeyProvider` に足し、クライアントの `idTokenSignedResponseAlg` を `ES256` にする。クライアントの鍵とクライアントアサーションも ES256 にする |
| 認可コードの有効期間を 60 秒以下にする（§5.3.2.1） | `authorizationCodeTtl` を `60` 以下にする |
| リフレッシュトークンをローテーションしない（§5.3.2.1） | `refreshTokenRotationEnabled` を `false` にする（`refresh-token` 機能。既定は `true`） |
| `response_type` を `code` に限る（§5.3.2.2） | クライアントの `responseTypes` を `['code']`（既定）のままにする。`requireSenderConstrainedAccessTokens` が断るのは `token` を含むものだけで、`id_token` と `code id_token` は断らない |
| 認可レスポンスに `iss` を返す（§5.3.2.2） | 既定 |
| TLS 1.2 以上と、BCP 195 の暗号スイートを使う（§5.2） | OP の前の TLS 終端で設定する。OP は TLS を終端しない |

```typescript
import { parConfig } from './oidc-provider/features/par/config.js';

parConfig.requirePushedAuthorizationRequests = true;

applyOidc(app, {
  config: {
    issuer: 'https://op.example.com',
    authorizationCodeTtl: 60,
    refreshTokenRotationEnabled: false,
    requireIssuerAsClientAssertionAudience: true,
    requireSenderConstrainedAccessTokens: true,
    requireConfidentialClients: true,
  },
  // ...
});
```

Next.js では、`_oidc-provider/provider.ts` の `options.config` に同じ設定を書きます。

リポジトリの `samples/hono-cloudflare` は、環境変数 `OIDC_FAPI2_SECURITY_PROFILE=1` で、これらをまとめて有効にして起動します（サンプルの README を参照）。

## 制限と注意点

- 三つの設定は、OP をプロファイルに合わせる部品です。有効にするだけで、OP が FAPI 2.0 に適合するわけではありません。上の表の設定、クライアントの登録、TLS 終端の設定が要ります。
- OP は、PAR の `request_uri` を、認可エンドポイントに最初に来たときに使用済みにします。FAPI 2.0 Security Profile §5.3.2.2 の注 3 は、認可が完了するまで使えることを勧めています（必須ではありません）。ログインの途中でブラウザを再読み込みしたユーザーには、エラー画面が出ます。
- FAPI 2.0 Security Profile §5.3.2.1 は、特別な事情がないかぎりリフレッシュトークンをローテーションしないことを求めています。ローテーションする OP（既定）は、使用済みになったリフレッシュトークンを猶予なしに拒否するので、ネットワークの失敗でレスポンスを受け取れなかったクライアントは、認可からやり直すことになります。
- FAPI 2.0 Message Signing（署名付きの認可リクエストとレスポンス、HTTP メッセージ署名）は、この三つの設定の範囲ではありません。
