---
title: mTLS（拡張）
description: CLI の --enable mtls で、アクセストークンをクライアント証明書に束縛する mTLS（RFC 8705）を OP に足す。
---

`--enable mtls` は、生成される OP に OAuth 2.0 Mutual-TLS（[RFC 8705](https://www.rfc-editor.org/rfc/rfc8705)）の証明書束縛のアクセストークンを足す**拡張機能**です。既定では無効です。

いま対応しているのは、アクセストークンをクライアント証明書に束縛すること（RFC 8705 §3）と、mTLS 用のエンドポイントの別名（§5）です。証明書でクライアントを認証すること（§2 の `tls_client_auth` と `self_signed_tls_client_auth`）には、まだ対応していません。

コードはすべて生成コードの `features/mtls/`（Next.js は `_oidc-provider/features/mtls/`）に入り、Web Crypto だけで動きます。

## OP は証明書を検証しません

生成される OP は、TLS を終端しません。クライアント証明書も検証しません。

OP の前に置いた TLS 終端（リバースプロキシやロードバランサーなど）が、TLS のハンドシェイクでクライアント証明書を受け取り、リクエストごとに OP へ渡します。クライアントが秘密鍵を持っていることの確認、証明書のチェーンの検証、失効の確認は、TLS 終端と、それを構成するあなたの責任です（RFC 8705 §6.5）。

既定の受け取り方は、[RFC 9440](https://www.rfc-editor.org/rfc/rfc9440) の `Client-Cert` ヘッダーだけです。値は、証明書の DER を base64 にして両側をコロンで囲んだものです。

```http
Client-Cert: :MIIBqDCCAU6gAwIBAgIBBzAKBggqhkjOPQQDAjA6MRswGQYDVQQKDBJMZXQncyBBdXRoZW50aWNhdGUxGzAZBgNVBAMMEkxBIEludGVybWVkaWF0ZSBDQTAeFw0yMDAxMTQyMjU1MzNaFw0yMTAxMjMyMjU1MzNaMA0xCzAJBgNVBAMMAkJDMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE8YnXXfaUgmnMtOXU/IncWalRhebrXmckC8vdgJ1p5Be5F/3YC8OthxM4+k1M6aEAEFcGzkJiNy6J84y7uzo9M6NyMHAwCQYDVR0TBAIwADAfBgNVHSMEGDAWgBRm3WjLa38lbEYCuiCPct0ZaSED2DAOBgNVHQ8BAf8EBAMCBsAwEwYDVR0lBAwwCgYIKwYBBQUHAwIwHQYDVR0RAQH/BBMwEYEPYmRjQGV4YW1wbGUuY29tMAoGCCqGSM49BAMCA0gAMEUCIBHda/r1vaL6G3VliL4/Di6YK0Q6bMjeSkC3dFCOOB8TAiEAx/kHSB4urmiZ0NX5r5XarmPk0wmuydBVoU4hBVZ1yhk=:
```

:::caution
OP は `Client-Cert` ヘッダーの値を信じます。クライアントが自分で送った `Client-Cert` ヘッダーを、TLS 終端が消すか上書きする構成にしてください（RFC 9440 §4）。そうしないと、誰でも他人の証明書を名乗れます。OP へ TLS 終端を通らずに届く経路も塞いでください。
:::

ヘッダーが無いとき、値がこの形でないときは、エラーにせず、証明書が提示されなかったものとして扱います。

### ほかの受け取り方に変える

TLS 終端が証明書を別の方法で渡す環境では、生成コードの二つの関数を書き換えます。

| 関数 | すること |
|---|---|
| `mtlsRequestOf()`（`features/mtls/request.ts`） | リクエストから、検査が読む値を取り出す |
| `readClientCertificate()`（`features/mtls/certificate.ts`） | 取り出した値から、証明書の値を作る |

`readClientCertificate()` が返す値は、次の形です。証明書が提示されていないときは `undefined` を返します。

| 項目 | 内容 |
|---|---|
| `x5tS256` | 証明書の DER の SHA-256 を、パディングのない base64url にした値。証明書があるときは必ず入れる |
| `chainVerified` | TLS 終端がチェーンを検証したか。既定の関数は常に `false` を返す（RFC 9440 には伝える方法がない）。いまの OP に、この値を読む処理はない |

nginx が渡す URL エンコードした PEM、Cloudflare Workers の `request.cf.tlsClientAuth`、Node.js の TLS ソケットなどのための読み取りは、OP に入っていません。

## 対応する仕様

| RFC 8705 | 生成 OP での対応 |
|---|---|
| §2 mTLS のクライアント認証 | 対応していない |
| §3 証明書束縛のアクセストークン | 束縛を登録したクライアントのアクセストークンを、トークンリクエストの証明書に束縛する。UserInfo エンドポイントが束縛を確かめる |
| §3.1 JWT の確認方法 | JWT のアクセストークンの `cnf` に `x5t#S256` を入れる |
| §3.2 イントロスペクション | イントロスペクション（`introspection` 機能）のレスポンスに `cnf` を返す |
| §3.3 認可サーバーのメタデータ | Discovery の `tls_client_certificate_bound_access_tokens: true` |
| §3.4 クライアントのメタデータ | `tls_client_certificate_bound_access_tokens`（`RegisteredClient.tlsClientCertificateBoundAccessTokens`。`--enable dynamic-client-registration` のときは `POST /register` でも登録できる） |
| §4 パブリッククライアントのリフレッシュトークン | 束縛しない（どのクライアントのリフレッシュトークンも、証明書に束縛しない） |
| §5 エンドポイントの別名 | 設定 `mtlsEndpointAliases` を Discovery の `mtls_endpoint_aliases` に出し、別名の URL を検査で受け付ける |

## 生成する

```bash
maronn-oidc generate hono --enable mtls
pnpm add hono @maronn-openid-connect/core
```

`dpop` と一緒に有効にできます。どちらに束縛するかは、クライアントの登録で決まります（[DPoP と一緒に使うとき](#dpop-と一緒に使うとき)）。

## クライアントを登録する

証明書束縛を使うクライアントは、`tlsClientCertificateBoundAccessTokens: true` で登録します。

```typescript
{
  clientId: 'my-client',
  clientSecret: '...',
  redirectUris: ['https://client.example.com/callback'],
  tlsClientCertificateBoundAccessTokens: true,
}
```

省略すると `false` です。登録していないクライアントのトークンは、クライアントが証明書を提示していても、証明書に束縛しません。

`dpopBoundAccessTokens: true` と一緒に登録しないでください。両方を `true` にしたクライアントには、トークンを発行しません。

## エンドポイントごとの動き

### トークンエンドポイント

束縛を登録したクライアントのトークンリクエストを、クライアントの認証の後、どのグラントよりも前に確かめます。

| リクエスト | 応答 |
|---|---|
| 証明書がある | アクセストークンを証明書に束縛して発行する |
| 証明書がない | 400 の `invalid_request` |
| `DPoP` ヘッダーがある（証明書があってもなくても） | 400 の `invalid_request` |

束縛したアクセストークンは、次の形になります。

- JWT のアクセストークンのペイロードに、`cnf` として `{ "x5t#S256": "<証明書の SHA-256>" }` が入ります。
- 保存するアクセストークンのレコードにも、同じ `cnf` が入ります。
- トークンレスポンスの `token_type` は `Bearer` のままです。RFC 8705 は新しい `token_type` を定めていません。

認可コード、リフレッシュトークン、client_credentials など、どのグラントのアクセストークンも束縛します。リフレッシュトークンで求めたアクセストークンは、そのリクエストの証明書に束縛します。

リフレッシュトークンそのものは、証明書に束縛しません。

### UserInfo エンドポイント

証明書に束縛したアクセストークンは、同じ証明書を提示したリクエストだけが使えます。証明書がないリクエストと、別の証明書のリクエストは、401 の `invalid_token` で拒否します（`WWW-Authenticate` の `Bearer` のチャレンジに `error="invalid_token"`）。

束縛していないトークンには、何も確かめません。

### イントロスペクション

`introspection` 機能のレスポンスは、束縛したアクセストークンに、保存した `cnf` と `token_type` の `Bearer` を返します。

### Discovery

`tls_client_certificate_bound_access_tokens: true` を返します。設定に別名があれば、`mtls_endpoint_aliases` も返します。

### 動的クライアント登録（--enable dynamic-client-registration と組み合わせたとき）

`POST /register` は、`tls_client_certificate_bound_access_tokens`（真偽値。省略すると `false`）を検証して登録し、201 のレスポンスで返します。

次の登録は、400 の `invalid_client_metadata` で拒否します。

- 値が真偽値でない（文字列の `"true"` など）
- `dpop_bound_access_tokens` と両方が `true` である

## DPoP と一緒に使うとき

一つのトークンに付ける束縛は一つだけです。どちらに束縛するかは、クライアントの登録で決まります。

| クライアントの登録 | リクエスト | 発行するトークン |
|---|---|---|
| 証明書束縛 | 証明書だけ | 証明書に束縛する |
| 証明書束縛 | 証明書なし | 発行しない（`invalid_request`） |
| 証明書束縛 | DPoP proof がある | 発行しない（`invalid_request`） |
| どちらも登録していない | 証明書だけ | 束縛しない（`Bearer`） |
| どちらも登録していない | 証明書と DPoP proof | DPoP の鍵に束縛する |
| 両方 | — | 登録を拒否する（動的クライアント登録） |

## エンドポイントの別名（mtls_endpoint_aliases）

ブラウザが開くホストがクライアント証明書を求めると、ブラウザは証明書を選ぶ画面を出します。これを避けるために、mTLS のクライアントが呼ぶエンドポイントだけを別のホストに置けます（RFC 8705 §5）。

別名は、設定 `mtlsEndpointAliases` に、メタデータの名前から URL への対応で書きます。

```typescript
config: {
  issuer: 'https://op.example.com',
  mtlsEndpointAliases: {
    token_endpoint: 'https://mtls.op.example.com/token',
    userinfo_endpoint: 'https://mtls.op.example.com/userinfo',
  },
}
```

OP がすることは、二つです。

- 設定した別名を、Discovery の `mtls_endpoint_aliases` に出します。出すのは、クライアントが直接呼ぶエンドポイント（トークン、UserInfo、イントロスペクション、失効、PAR、デバイス認可、CIBA、登録）だけです。認可エンドポイントの別名は、設定に書いても出しません。
- エンドポイントの URL と比べる検査で、そのエンドポイントの別名の URL も受け付けます。クライアントアサーションの `aud` と、DPoP proof の `htu` がこれに当たります。

別名のホスト、その TLS、OP への経路は、OP の外で用意します。OP は、別名のホストに届いたリクエストを、元のホストに届いたリクエストと同じエンドポイントで処理します。

`mtlsEndpointAliases` は、`mtls` の機能ではなく OP の設定（`ProviderConfig`）にあります。`mtls` を有効にしていない OP でも、設定に別名を書けば、二つの検査は別名の URL を受け付けます。Discovery には出ません。

## 生成されるもの

`features/mtls/`（Next.js は `_oidc-provider/features/mtls/`）に、次のファイルができます。

| ファイル | 内容 |
|---|---|
| `request.ts` | リクエストから、検査が読む値（`Client-Cert` ヘッダー、`DPoP` ヘッダーがあるか）を取り出す |
| `certificate.ts` | `Client-Cert` ヘッダーの読み取りと、証明書の SHA-256 |
| `binding.ts` | トークンの証明書への束縛（`cnf` の `x5t#S256`、登録の読み取り、提示された証明書との照合） |
| `errors.ts`、`error-responses.ts` | 検査の失敗（`MtlsError`）と、トークンエンドポイント、UserInfo エンドポイントのエラーレスポンス |
| `config.ts` | `RegisteredClient` に足すメタデータ |
| `feature.ts` | 機能の登録（Discovery のメタデータ） |
| `steps/` | トークン、UserInfo、動的クライアント登録の各エンドポイントで、上のファイルの検査を呼ぶステップ |

設定で変えられない方針（証明書の受け取り方、束縛の規則、エラーの応答）は、これらのファイルを直して変えます。

## 制限と注意点

- 証明書でクライアントを認証しません。束縛を登録したクライアントも、`client_secret_basic` や `private_key_jwt` など、ほかの方式で認証します。
- リフレッシュトークンを証明書に束縛しません。パブリッククライアントのリフレッシュトークンは、漏れると、証明書を持たない者にも使えます（RFC 8705 §4 は束縛を SHOULD としています）。パブリッククライアントで使うときは、リフレッシュトークンのローテーションを有効のままにしてください。
- OP が束縛を確かめるのは、UserInfo エンドポイントだけです。あなたのリソースサーバーは、アクセストークンの `cnf` の `x5t#S256`（JWT か、イントロスペクションのレスポンス）と、リクエストの証明書の SHA-256 を、自分で比べてください。
- OP は証明書の中身（発行者、主体、期限）を読みません。有効でない証明書を弾くのは、TLS 終端です。
- `--db sql` と `--db kv` は、`tlsClientCertificateBoundAccessTokens` をクライアントの `payload` に保存します。
