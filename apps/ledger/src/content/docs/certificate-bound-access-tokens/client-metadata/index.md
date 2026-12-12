---
title: "証明書束縛を使うかを、クライアントの登録で決める"
description: 証明書束縛のアクセストークンを使うかどうかのクライアントのメタデータを、どこに持ち、動的クライアント登録のどのブロックがどう受け取るか。
status: implemented
focus: [register, registerError]
prs: [305]
---

## このページを読む目的

[方針 2](../bind-access-token/) のブロックは、クライアントが証明書束縛を登録しているかどうかで、束縛するかを決めました。
このページは、その登録をどこに持ち、動的クライアント登録がどう受け取るかを読むページです。
DPoP の束縛と両方を登録しようとしたときに拒否する場所も、ここで示します。

## 判断してほしいこと

- 登録を、`RegisteredClient` のメンバーと、動的クライアント登録のメタデータの 2 か所に持つ形でよいか。
- 動的クライアント登録の検査を、DPoP のメタデータのブロックの後に置き、機能のステップがエラーのレスポンスを自分で作る形でよいか。
- 設定やデータベースに直接書いたクライアントを、登録の時点では検査しないことでよいか。そのクライアントが両方を `true` にしていても、トークンは発行されません。

両方を登録しようとした登録を拒否することは、「検討事項」のケースで、実装の前に合意しています。

## いま見ているところ

図の上のほう、「動的クライアント登録」の分かれ道と、その先の「400 invalid_client_metadata を返す」です。
ここで登録した値を、トークンエンドポイントの「証明書束縛を登録したクライアントか」が読みます。
読む側のコードは、[方針 2](../bind-access-token/) の `tlsClientCertificateBoundAccessTokensOf()` です。

## 実装

### `RegisteredClient` にメンバーを足す

クライアントの登録に、証明書束縛を使うかどうかのメンバーを足しました。
機能のファイルが、OP の `RegisteredClient` の型を広げます。

```ts title="apps/hono/src/oidc-provider/features/mtls/config.ts（抜粋）"
declare module '../../config.js' {
  interface RegisteredClient {
    /**
     * EXTENSION (mtls): the tls_client_certificate_bound_access_tokens client
     * metadata (RFC 8705 §3.4). true says the client uses certificate-bound
     * access tokens: the token endpoint binds every access token of the
     * client to the client certificate of the token request (cnf x5t#S256)
     * and rejects a token request of the client without a client certificate,
     * or with a DPoP header (invalid_request). When the client is a public
     * client (none), its refresh token is bound to the same certificate too
     * (RFC 8705 §4), and a refresh with it is accepted only with that
     * certificate (invalid_grant otherwise). Omitted means false: the
     * tokens of the client are not bound to a certificate, even when it
     * presents one. Do not set it together with dpopBoundAccessTokens: such a
     * client gets no token. The memory database keeps it with the client,
     * the SQL and key-value databases in the payload of the client. A client
     * registered through POST /register (dynamic-client-registration) has it
     * as tls_client_certificate_bound_access_tokens in registrationMetadata
     * instead.
     */
    tlsClientCertificateBoundAccessTokens?: boolean;
    // …
  }
}
```

機能のファイルで型を広げるのは、DPoP の機能が `dpopBoundAccessTokens` を足すのと同じ形です（`apps/hono/src/oidc-provider/features/dpop/config.ts`）。
機能を有効にしない OP の `RegisteredClient` には、このメンバーが現れません。
省略したときは `false` として扱います。

保存先のスキーマは変えていません。
このメンバーは、メモリの保存先ではクライアントと一緒に、SQL と KV の保存先ではクライアントの `payload` に入ります（`apps/hono/src/oidc-provider/db/sql/clients.ts`、`apps/hono/src/oidc-provider/db/kv/clients.ts`）。
SQL の `clients.payload` は、`RegisteredClient` のうち、列を持たないメンバーを JSON で入れる場所で、機能が足すメンバーもここに入ります。

動的クライアント登録で登録したクライアントは、このメンバーを持ちません。
登録したメタデータ（`registrationMetadata`）に、`tls_client_certificate_bound_access_tokens` の名前で値を持ちます。
読む関数が 2 か所を見るのは、このためです。

### 動的クライアント登録のブロックを、DPoP のブロックの後に置く

動的クライアント登録のパイプラインに、mTLS のブロックを足しました。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts（抜粋）"
    // [validate-metadata] メタデータを検証してクライアントを組み立てる — RFC 7591 §2 / §2.1
    const client = validateRegistrationMetadata(deps, metadata);

    // [validate-dpop-client-metadata] (feature: dpop) dpop_bound_access_tokens を検証して登録する — RFC 9449 §5.2 / RFC 7591 §2
    const { dpopClient, dpopRejection } = registerDpopClientMetadata(metadata, client);
    if (dpopRejection) return dpopRejection;

    // [validate-mtls-client-metadata] (feature: mtls) mTLS のクライアントメタデータを検証して登録する — RFC 8705 §2.1.2 / §3.4 / RFC 7591 §2
    const { mtlsClient, mtlsRejection } = registerMtlsClientMetadata(metadata, dpopClient ?? client);
    if (mtlsRejection) return mtlsRejection;

    // [store-client] 登録数の上限を確かめてクライアントを保存する — RFC 7591 §5
    await storeRegisteredClient(deps, mtlsClient ?? dpopClient ?? client);

    // [respond] 201 と登録レスポンスで応答する — RFC 7591 §3.2.1
    return respondRegistration(mtlsClient ?? dpopClient ?? client);
```

DPoP のブロックの後に置いたのは、DPoP のブロックが `dpop_bound_access_tokens` を足したクライアント（`dpopClient`）を受け取るためです。
両方が `true` かどうかは、その値を見て決めます。
DPoP の機能を持たない OP では、`dpopClient` が無いので、`validateRegistrationMetadata()` が組み立てた `client` を受け取ります。

ブロックは、ステップが返した拒否（`mtlsRejection`）があれば、それをそのまま応答にします。
拒否した登録は、`[store-client]` に届かないので、保存されません。

### ステップは、値の形と、DPoP の束縛との組み合わせを確かめる

ブロックが呼ぶステップは、`registerMtlsClientMetadata()` です。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts（抜粋）"
export function registerMtlsClientMetadata<Client extends { readonly metadata: Readonly<Record<string, unknown>> }>(
  metadata: Readonly<Record<string, unknown>>,
  client: Client,
): MtlsClientRegistration<Client> {
  const value = 'tls_client_certificate_bound_access_tokens' in client.metadata
    ? client.metadata['tls_client_certificate_bound_access_tokens']
    : metadata['tls_client_certificate_bound_access_tokens'];
  if (value !== undefined && typeof value !== 'boolean') {
    return { mtlsRejection: invalidClientMetadata('tls_client_certificate_bound_access_tokens must be a boolean') };
  }
  const dpopBound = client.metadata['dpop_bound_access_tokens'] === true || metadata['dpop_bound_access_tokens'] === true;
  if (value === true && dpopBound) {
    return {
      mtlsRejection: invalidClientMetadata(
        'tls_client_certificate_bound_access_tokens and dpop_bound_access_tokens must not both be true',
      ),
    };
  }
  const subject = registeredSubjectMetadataOf(metadata, client.metadata);
  if ('rejection' in subject) return { mtlsRejection: invalidClientMetadata(subject.rejection) };
  return {
    mtlsClient: {
      ...client,
      metadata: { ...client.metadata, tls_client_certificate_bound_access_tokens: value ?? false, ...subject.metadata },
    },
  };
}
```

確かめるのは、次の 2 つです。

- 値が真偽値であること。文字列の `"true"` や `null` は拒否します。
- `tls_client_certificate_bound_access_tokens` と `dpop_bound_access_tokens` の両方が `true` でないこと。`dpop_bound_access_tokens` は、登録するクライアントのメタデータと、リクエストのメタデータの両方で見ます。

どちらも通れば、値を登録するメタデータに入れたクライアントを返します。
省略した登録には、`false` を入れます。
登録エンドポイントは、そのクライアントを保存し、201 のレスポンスで、登録したメタデータとして返します。

値は、前のステップが同じ名前のメタデータを登録していれば、その値を読みます。
動的クライアント登録の設定の `customClientMetadata` に、その名前の検証関数を置いた OP のための分かれ道です。

`registeredSubjectMetadataOf()` を呼ぶ 2 行は、この対応のものではありません。
後の対応 [PKI の証明書でクライアントを認証する](../../tls-client-auth/) が、`tls_client_auth` のクライアントの主体のメタデータを登録するために足しました。

拒否のレスポンスは、同じファイルの関数が作ります。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts（抜粋）"
function invalidClientMetadata(description: string): EndpointResponse {
  return {
    status: 400,
    body: { error: 'invalid_client_metadata', error_description: description },
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
  };
}
```

動的クライアント登録の機能が持つエラーの型は、使いませんでした。
mTLS の機能は、動的クライアント登録の機能なしでも生成されるので、その機能のファイルを import できないからです。
そのため、ステップは、動的クライアント登録のエラーと同じ形のレスポンスを自分で作り、ブロックがそれを返します。
動的クライアント登録の機能を持たない OP でも、このファイルは生成されますが、登録エンドポイントが無いので、どこからも呼ばれません。

### 直接書いたクライアントは、登録の時点では検査しない

設定やデータベースに直接書いたクライアントは、このステップを通りません。
`tlsClientCertificateBoundAccessTokens` と `dpopBoundAccessTokens` の両方を `true` にしたクライアントも、登録の時点では拒否されません。

ただし、そのクライアントにトークンは発行されません。
dpop の機能も有効にした OP では、DPoP proof のあるリクエストは [方針 2](../bind-access-token/) の `rejectDpopProofOfCertificateBoundClient()` が拒否し、DPoP proof の無いリクエストは DPoP の機能が拒否するからです。
上の `RegisteredClient` のメンバーの説明にも、両方を `true` にしないことを書いています。

直接書いたクライアントを、登録の時点や起動のときに確かめる処理は、足していません。
この判断は、相談せずに決めました。

Next.js の OP は、同じステップを `apps/nextjs/src/app/_oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` に持ち、`apps/nextjs/src/app/(dynamic-client-registration)/register/route.ts` の同じ位置に、同じブロックを足しました。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [DPoP の束縛と証明書束縛の両方を登録しようとしたとき](./both-sender-constraints/)：上のステップの 2 つ目の確認です。二つのメタデータは別々の仕様が定めていて、両方を `true` にした登録の扱いは、どちらの仕様も書いていません。登録を拒否する案に、実装の前に合意しました。

## 合意

人の確認はまだです。
登録を持つ場所、ブロックの位置、エラーのレスポンスの作り方、直接書いたクライアントを登録の時点で検査しないことは、相談せずに決めました。
相談したのは、ケース 1 だけです。

## 経緯

- PR #305 で、`RegisteredClient` のメンバーと、ブロック `[validate-mtls-client-metadata]` を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 同じ PR の、[PKI の証明書でクライアントを認証する対応](../../tls-client-auth/) で、同じステップに、証明書の主体のメタデータの検証を足した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 9 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 2026-12-12 に、パブリッククライアントのリフレッシュトークンを証明書に束縛する実装（[ケース](../bind-access-token/certificate-bound-refresh-token-of-public-client/)）に合わせて、`tlsClientCertificateBoundAccessTokens` のコメントにその扱いを足した。メンバーの型と、登録の検証は変えていない。このページのコードの抜粋を、そのコメントに合わせた。
