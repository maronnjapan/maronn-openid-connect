---
title: FAPI 2.0 Security Profile と Message Signing の設定
description: CLI で必要な機能を選び、認証、署名、送信者制約を設定する方法。
---

[FAPI 2.0 Security Profile](https://openid.net/specs/fapi-security-profile-2_0-final.html) は、認可サーバーに、OpenID Connect や OAuth 2.0 が任意にしている振る舞いのいくつかを必須にしています。CLI の `--fapi2` で各仕様の設定をまとめて選べます。生成後は、通常の OP と同じファイルで設定を管理します。

## CLI で生成する

```bash
maronn-oidc generate hono --fapi2 --output ./src/oidc-provider
```

[PAR](../par/) と [JWT 形式の照会応答](../jwt-introspection-response/) はこのコマンドで生成されます。[JARM](../jarm/) を追加しても、OP の実行に `@maronn-openid-connect/experimental` は不要です。[動的クライアント登録](../dynamic-client-registration/) と [CIBA](../ciba/) は通常の生成で選べる拡張です。`--fapi2` では有効にできません。

[Message Signing](https://openid.net/specs/fapi-message-signing-2_0-final.html) の認可要求と応答の署名は個別に選べます。

| 追加する引数 | 必須になる処理 |
|---|---|
| `--enable request-object` | PAR で署名付きの Request Object を検証する |
| `--enable jarm` | `jwt` か `query.jwt` で認可要求を受け、承認と拒否の両方に署名する |
| `--enable request-object,jarm` | 上の両方を適用する |

生成時に PAR と S256 の PKCE が必須になり、認可コードの有効期間は60秒になります。生成した `config.ts` では、CLI が選んだ設定が起動時の引数に優先します。`--flow` とは併用できません。

- 署名鍵には ES256 と、通常の OP の鍵検査に必要な RS256 を用意します。ID トークン、JARM、署名付きのトークン照会には ES256 を使います。
- クライアント認証は `private_key_jwt` または `tls_client_auth`、アクセストークンの送信者制約は [DPoP](../dpop/) または [mTLS](../mtls/) からそれぞれ選びます。アサーションと要求の署名には ES256 または PS256 を使います。
- mTLS では前段で証明書を検証し、外部からのヘッダーを除去してください。検証したリーフだけを渡す経路を保護した上で、`features/mtls/certificate.ts` の `certificatePolicy.trustVerifiedClientCert` を有効にします。
- 既存の OP に適用する場合は別の場所に生成し、公開 URL、鍵、ログイン、同意、ストアなどの独自設定を維持しながら変更箇所を比較してください。

## 個別に設定する

通常の生成では、次の三つの設定を個別に選べます。

| 設定（`ProviderConfig`） | 既定 | `true` にしたときの動き |
|---|---|---|
| `requireIssuerAsClientAssertionAudience` | `false` | クライアントアサーションの `aud` に、issuer の文字列だけを受け付ける |
| `requireSenderConstrainedAccessTokens` | `false` | 鍵にも証明書にも束縛できないアクセストークンを発行しない |
| `requireConfidentialClients` | `false` | パブリッククライアントを受け付けない |

どの設定も既定は `false` で、設定しない OP の動きは変わりません。三つは互いに独立で、一つだけを有効にできます。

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
| クライアント認証に `private_key_jwt` か mTLS を使う（§5.3.2.1） | クライアントを `private_key_jwt` で登録する。mTLS を使うなら、`--enable mtls` で生成し、クライアントを `tls_client_auth` で登録する（[mTLS（拡張）](../mtls/)） |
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
- 通常の PAR は最初の表示で `request_uri` を消費します。`--fapi2` では `parConfig.allowPendingRequestReuse` が有効になり、同意前は期限内の参照を開き直せます。共有ストアに差し替える場合は `read` と、一度だけ取得して削除する `consume` を実装してください。
- FAPI 2.0 Security Profile §5.3.2.1 は、特別な事情がないかぎりリフレッシュトークンをローテーションしないことを求めています。ローテーションする OP（既定）は、使用済みになったリフレッシュトークンを猶予なしに拒否するので、ネットワークの失敗でレスポンスを受け取れなかったクライアントは、認可からやり直すことになります。
- FAPI 2.0 Message Signing（署名付きの認可リクエストとレスポンス、HTTP メッセージ署名）は、この三つの設定の範囲ではありません。
