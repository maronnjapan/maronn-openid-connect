---
title: "主体のメタデータを登録する"
description: tls_client_auth のクライアントが主体を登録するメンバーと、動的クライアント登録での検証、保存先の扱いの実装。
status: implemented
focus: [register, refuse, store]
prs: [305]
---

## このページを読む目的

`tls_client_auth` のクライアントが、主体をどこに、どういう形で登録するかを読むページです。
[方針 2](../match-subject/) の照合は、クライアントが登録した主体を読みます。
このページは、その主体を登録する側です。
設定やデータベースに登録するクライアントのためのメンバーと、動的クライアント登録（`POST /register`）での検証を、コードで示します。

## 判断してほしいこと

- 主体の検証を、新しいブロックにせず、前からある mTLS のメタデータのブロック（`[validate-mtls-client-metadata]`）に足した形でよいか。
- 動的クライアント登録で、値の形（空でない文字列、IP アドレスとして読めること）も検査することでよいか。実装のときに足した。
- `token_endpoint_auth_method` が `tls_client_auth` でない登録では、主体のメタデータを読まず、登録にも残さないことでよいか。実装のときに足した。
- 保存先（SQL のスキーマ、KV のレコードの形）を変えず、主体を `payload` に入れることでよいか。
- 設定やデータベースに直接登録するクライアントの主体は、登録のときには検査しないことでよいか。主体がちょうど一つでなければ、認証のときに通らない。

主体がちょうど一つでない登録と、DN での登録をどう扱うかは、「検討事項」の 2 つのケースが決めています。

## いま見ているところ

図の最初の分かれ道「登録する主体は、SAN の 4 種類のどれか一つか」と、その先の「登録を拒否する」「クライアントを登録する」です。
ここで登録した主体を、後の「SAN に、登録した主体と同じ項目があるか」が読みます（方針 2）。
図の分かれ道は、動的クライアント登録の流れです。
設定やデータベースに直接登録するクライアントは、この分かれ道を通らずに「クライアントを登録する」へ進みます。

## 実装

### 主体を登録するメンバーを、RegisteredClient に足す

設定やデータベースに登録するクライアントは、主体を `RegisteredClient` のメンバーで登録します。
機能 `mtls` の `config.ts` が、`RegisteredClient` の宣言に、4 つのメンバーを足します。

```ts title="apps/hono/src/oidc-provider/features/mtls/config.ts（抜粋）"
    /**
     * EXTENSION (mtls): the tls_client_auth_san_dns client metadata
     * (RFC 8705 §2.1.2): the dNSName subject alternative name expected in the
     * certificate of a client that authenticates with tls_client_auth, such
     * as 'client.example.com'. Compared as the same string, letter case
     * included. A client of tls_client_auth registers exactly one of the four
     * tlsClientAuthSan… members: with none, or with more than one, it does
     * not authenticate (invalid_client). The subject distinguished name
     * (tls_client_auth_subject_dn) is not supported. The memory database
     * keeps the member with the client, the SQL and key-value databases in
     * the payload of the client. A client registered through POST /register
     * (dynamic-client-registration) has it as tls_client_auth_san_dns in
     * registrationMetadata instead.
     */
    tlsClientAuthSanDns?: string;
    /**
     * EXTENSION (mtls): the tls_client_auth_san_uri client metadata
     * (RFC 8705 §2.1.2): the uniformResourceIdentifier subject alternative
     * name expected in the certificate, such as
     * 'https://client.example.com/id'. Compared as the same string. See
     * tlsClientAuthSanDns.
     */
    tlsClientAuthSanUri?: string;
    /**
     * EXTENSION (mtls): the tls_client_auth_san_ip client metadata
     * (RFC 8705 §2.1.2): the iPAddress subject alternative name expected in
     * the certificate, in dotted decimal notation for IPv4 ('192.0.2.10') or
     * colon-delimited hexadecimal for IPv6 ('2001:db8::1'). Compared in
     * binary, so another spelling of the same address is the same. See
     * tlsClientAuthSanDns.
     */
    tlsClientAuthSanIp?: string;
    /**
     * EXTENSION (mtls): the tls_client_auth_san_email client metadata
     * (RFC 8705 §2.1.2): the rfc822Name subject alternative name expected in
     * the certificate, such as 'client@example.com'. Compared as the same
     * string. See tlsClientAuthSanDns.
     */
    tlsClientAuthSanEmail?: string;
```

4 つのメンバーは、RFC 8705 §2.1.2 のメタデータ（`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email`）に対応します。
RFC 8705 §2.1.2 は、メタデータを、次の文に続けて定めています。

> In order to convey the expected subject of the certificate, the
> following metadata parameters are introduced for the OAuth 2.0
> Dynamic Client Registration Protocol [RFC7591] in support of the PKI
> method of mutual-TLS client authentication.  A client using the
> "tls_client_auth" authentication method MUST use exactly one of the
> below metadata parameters to indicate the certificate subject value
> that the authorization server is to expect when authenticating the
> respective client.
>
> — RFC 8705 §2.1.2

この文に続く 5 つのメタデータのうち、主体の DN（`tls_client_auth_subject_dn`）を除く 4 つが、上のメンバーにあたります。
メンバーとメタデータの名前の対応は、方針 2 の `CERTIFICATE_SUBJECT_METADATA` が持っています。

主体の DN（`tls_client_auth_subject_dn`）のメンバーは、足していません。
そのため、設定やデータベースに登録するクライアントには、DN を書く場所がありません。

これらのメンバーは、登録のときには検査しません。
主体をちょうど一つ登録していないクライアントは、方針 2 の `registeredCertificateSubjectOf()` が主体を返さないので、認証のときに通りません。

### 動的クライアント登録で、主体のメタデータを検証する

動的クライアント登録のパイプラインには、mTLS のメタデータを検証するブロック `[validate-mtls-client-metadata]` があります。
このブロックは、証明書束縛を使うかどうかのメタデータを登録するために、前の対応が置いたものです。
そのページは [証明書束縛を使うかを、クライアントの登録で決める](../../certificate-bound-access-tokens/client-metadata/) です。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts（抜粋）"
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

この対応は、ブロックを足さず、このブロックのステップ `registerMtlsClientMetadata()` に、主体の検証を足しました。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts（registerMtlsClientMetadata）"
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

足したのは、`registeredSubjectMetadataOf()` の呼び出しと、その次の行、返すメタデータに `subject.metadata` を広げるところです。
登録できない理由があれば、400 の `invalid_client_metadata` のレスポンスにします。
無ければ、主体のメタデータを、`client.metadata` に同じ名前で入れます。
登録エンドポイントは、このクライアントを保存し、201 のレスポンスで、登録したメタデータとして返します。
拒否した登録は、`[store-client]` に進まないので、保存されません。

### 主体がちょうど一つで、DN でないことを確かめる

検証そのものは、同じファイルの `registeredSubjectMetadataOf()` がします。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts（抜粋）"
/** The name of the client metadata of the subject distinguished name (RFC 8705 §2.1.2), which this OP does not compare. */
const SUBJECT_DN_METADATA = 'tls_client_auth_subject_dn';

// …

export function registeredSubjectMetadataOf(
  requested: Readonly<Record<string, unknown>>,
  registered: Readonly<Record<string, unknown>>,
): { metadata: Record<string, string> } | { rejection: string } {
  if (registered['token_endpoint_auth_method'] !== TLS_CLIENT_AUTH_METHOD) return { metadata: {} };
  const valueOf = (name: string): unknown => (name in registered ? registered[name] : requested[name]);
  const names = CERTIFICATE_SUBJECT_METADATA.map((subject) => subject.metadata);
  if (valueOf(SUBJECT_DN_METADATA) !== undefined) {
    return { rejection: `${SUBJECT_DN_METADATA} is not supported: register one of ${names.join(', ')}` };
  }
  const subjects: Record<string, string> = {};
  for (const { kind, metadata: name } of CERTIFICATE_SUBJECT_METADATA) {
    const value = valueOf(name);
    if (value === undefined) continue;
    if (typeof value !== 'string' || value === '') return { rejection: `${name} must be a non-empty string` };
    if (kind === 'ip' && parseIpAddress(value) === undefined) return { rejection: `${name} must be an IPv4 or IPv6 address` };
    subjects[name] = value;
  }
  if (Object.keys(subjects).length !== 1) {
    return { rejection: `A client of ${TLS_CLIENT_AUTH_METHOD} must register exactly one of ${names.join(', ')}` };
  }
  return { metadata: subjects };
}
```

この関数は、`token_endpoint_auth_method` が `tls_client_auth` の登録だけを検査します。
ほかの認証方式の登録では、何も読まずに、空のメタデータを返します。
そのため、ほかの認証方式の登録が送った主体のメタデータと `tls_client_auth_subject_dn` は、知らないメタデータと同じに扱われ、登録に残りません。

`tls_client_auth` の登録では、次の順に確かめます。

1. `tls_client_auth_subject_dn` があれば、SAN のメタデータを数える前に、登録できない理由を返します。SAN のメタデータが一緒にあっても拒否します。
2. 4 つのメタデータのそれぞれについて、値が空でない文字列であることを確かめます。`tls_client_auth_san_ip` は、方針 2 の `parseIpAddress()` で、IPv4 か IPv6 のアドレスとして読めることも確かめます。
3. 検証を通った値が、ちょうど一つであることを確かめます。一つも無い登録と、二つ以上ある登録には、理由を返します。

値の形を登録のときに検査するのは、照合できない値のクライアントが、登録されたままにならないようにするためです。
DN を持つ登録を拒否するのも、同じ理由です。
この OP は主体の DN を比べないので、DN で登録したクライアントは認証できません。

値は、`registered`（前のステップが登録すると決めたメタデータ）に同じ名前があればその値を、無ければリクエストのメタデータ（`requested`）の値を読みます。

### 拒否のレスポンスを組み立てる

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts（invalidClientMetadata）"
function invalidClientMetadata(description: string): EndpointResponse {
  return {
    status: 400,
    body: { error: 'invalid_client_metadata', error_description: description },
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
  };
}
```

レスポンスは、動的クライアント登録のエラーと同じ形の、キャッシュを禁止した JSON です。
その形を定めるのは、RFC 7591 §3.2.2 です。

> When a registration error condition occurs, the authorization server
> returns an HTTP 400 status code (unless otherwise specified) with
> content type "application/json" consisting of a JSON object [RFC7159]
> describing the error in the response body.
>
> — RFC 7591 §3.2.2

動的クライアント登録の機能のエラーの型を使わず、レスポンスの記述を直接返すのは、mTLS の機能が、動的クライアント登録の機能なしでも生成されるためです。
この関数は、前の対応がこのステップを書いたときのままで、この対応では変えていません。

### 保存先は変えていない

SQL のスキーマも、KV のレコードの形も、変えていません。

方法 `tls_client_auth` そのものは、前の対応が、保存先で受け付けるようにしてあります。
そのページは [証明書の登録（JWK の x5c）と、方法の保存先を用意する](../../self-signed-tls-client-auth/registration-and-stores/) です。

主体の 4 つのメンバーは、列やテーブルを持たないメタデータとして保存されます。
SQL では `clients.payload` に、KV ではレコードの `payload` に入ります（`apps/hono/src/oidc-provider/db/sql/clients.ts` と `apps/hono/src/oidc-provider/db/kv/clients.ts` の `otherMetadataOf()`）。
`payload` は、機能が `RegisteredClient` に足すメンバーを入れる場所です。
動的クライアント登録のクライアントは、主体を、登録したメタデータ（`registrationMetadata`）に持ちます。

Next.js は、同じメンバーとステップを `apps/nextjs/src/app/_oidc-provider/features/mtls/config.ts` と `apps/nextjs/src/app/_oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` に持ち、`apps/nextjs/src/app/(dynamic-client-registration)/register/route.ts` の同じブロックから呼びます。

## 検討事項

この方針の下にあるケースは 2 つです。

1. [tls_client_auth のクライアントが、証明書の主体を一つだけ登録していないとき](./subject-not-exactly-one/)：上の `registeredSubjectMetadataOf()` の、値の形の検査と、ちょうど一つであることの検査の振る舞いです。設定やデータベースに登録したクライアントを認証しないことも、このケースが記録しています。上に引いた RFC 8705 §2.1.2 が、主体をちょうど一つ使うことを定めていて、選ぶ余地が無いと見立てたので、合意を待たずに実装しました。人の確認はまだです。
2. [tls_client_auth のクライアントが、証明書の主体を DN で登録しようとしたとき](./subject-dn/)：上の `registeredSubjectMetadataOf()` の最初の検査（`tls_client_auth_subject_dn`）と、DN のメンバーを足していないことから出た検討です。RFC 8705 §2.1.2 は、認可サーバーがどの種類の主体を受け付けるかを書いていません。SAN を先に作って DN を後に回す案と、DN も最初から対応する 2 つの案を比べ、実装の前に、SAN を先に作り、それまで DN での登録を拒否することで合意しました。

検証を前からあるブロックに足したことと、保存先を変えないことは、ケースにしていません。
OP の応答は、2 つのケースが決めたとおり（登録できるか、`invalid_client_metadata` か）で、これらはそこへ至る実装の形だからです。
気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
主体の検証を前からあるブロックに足したこと、値の形の検査、ほかの認証方式の登録で主体のメタデータを読まないこと、保存先を変えないことは、相談せずに決めました。
相談したのは、ケース 2 だけです。

## 経緯

- PR #305 で、`RegisteredClient` に主体の 4 つのメンバーを足し、動的クライアント登録のステップ `registerMtlsClientMetadata()` に、主体のメタデータの検証（`registeredSubjectMetadataOf()`）を足した。保存先は変えなかった。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 5、6、7 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、メンバーの説明に RFC 8705 §2.1.2 の原文を、エラーのレスポンスの説明に RFC 7591 §3.2.2 の原文を引いた。仕様の写しに RFC 7591 を足した。実装は変えていない。
