---
title: "テスト、ディスカバリと登録の設定、ドキュメント、リリース"
description: tls_client_auth の振る舞いを確かめたテストと確かめていない範囲、ディスカバリと動的クライアント登録の設定、ドキュメント、リリース。
status: implemented
focus: [register, read, chain, names, match]
prs: [305]
---

## このページを読む目的

方針 1 から 3 が決めた振る舞いを、何で確かめたかと、何を確かめていないかを読むページです。
この対応のテストには、気を付けて読んでほしい点が一つあります。
チェーンを検証する TLS 終端をテストに置いていないので、証明書の読み取りの関数を差し替えて、その代わりにしています。
ディスカバリと動的クライアント登録の設定、利用者に読み取りの書き換えを求めるドキュメント、リリースも、このページに書きます。

## 判断してほしいこと

- テストで、チェーンを検証する TLS 終端の代わりに、読み取りの関数を差し替える確かめ方でよいか。本物の TLS 終端と認証局を使った確認はしていない。
- `tls_client_auth` のリクエストでのテストが、トークン、PAR、動的クライアント登録だけであることでよいか。イントロスペクション、リボケーション、デバイス認可、CIBA には足していない。
- 読み取りを書き換えていない OP でも、ディスカバリに `tls_client_auth` が出ることでよいか。
- 動的クライアント登録が、設定 `tokenEndpointAuthMethods` に `tls_client_auth` を挙げた OP でだけ、この方法の登録を受け付けることでよいか。既定では受け付けない。

## いま見ているところ

図の 5 つの箱を、テストの側から見ます。
「登録する主体は、SAN の 4 種類のどれか一つか」「リクエストの証明書の値を受け取る」「チェーンを検証済みと伝えられたか」「証明書の DER から SAN を読む」「SAN に、登録した主体と同じ項目があるか」の 5 つです。
それぞれの実装は、[方針 1](../read-subject-alternative-names/)、[方針 2](../match-subject/)、[方針 3](../subject-metadata/) がコードで示しています。

## 実装

### SAN の読み取りを、作った証明書と、組み立てたバイト列で確かめる

SAN の読み取り（方針 1）は、関数のテストで確かめました。
4 種類の項目を読めることは、テスト用の証明書で確かめます。

```ts title="apps/hono/src/oidc-provider/features/mtls/x509.test.ts（抜粋）"
  // RFC 5280 §4.2.1.6: dNSName [2], uniformResourceIdentifier [6], iPAddress [7] and rfc822Name [1].
  it('should read the four kinds of name of a certificate', () => {
    const names = readSubjectAlternativeNames(derOf(OTHER_CERTIFICATE));

    expect(names).toEqual({
      dns: ['client.example.com', 'alt.example.com'],
      uri: ['https://client.example.com/id'],
      ip: [Uint8Array.of(192, 0, 2, 10), Uint8Array.of(0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1)],
      email: ['client@example.com'],
    });
  });
```

`OTHER_CERTIFICATE` は、4 種類の SAN を持つ証明書です。openssl で作り、DER を base64 にして `apps/hono/src/test-support/mtls.ts` に置いています。
SAN の拡張が critical の証明書は、RFC 9440 の例の証明書で確かめました。

読めない証明書と、SAN の拡張を二つ持つ証明書は、テストの中で組み立てたバイト列で確かめます。

```ts title="apps/hono/src/oidc-provider/features/mtls/x509.test.ts（抜粋）"
  // RFC 5280 §4.2: a certificate must not have the same extension twice; which one to read is not defined.
  it('should give no names for a certificate with two subjectAltName extensions', () => {
    const certificate = certificateWith(
      subjectAltName(element(0x82, ascii('client.example.com'))),
      subjectAltName(element(0x82, ascii('other.example.com'))),
    );

    expect(readSubjectAlternativeNames(certificate)).toEqual(NO_NAMES);
  });
```

壊れた DER は、同じファイルの `should give no names for %s` が、途中で切れた証明書、後ろに余りのバイトがある証明書、長さを決めない形の長さ、複数バイトのタグなど 15 通りで確かめています。

### 照合の関数を確かめる

照合（方針 2）は、`features/mtls/subject.test.ts` で確かめました。
チェーンを検証済みかどうかの扱いは、同じ証明書を、検証済みと伝えたときと伝えなかったときで比べます。

```ts title="apps/hono/src/oidc-provider/features/mtls/subject.test.ts（抜粋）"
  // RFC 8705 §2.1: authenticated when the subject of a validated certificate is the one the client registered.
  it('should return true for a certificate with a validated chain and the registered subject', () => {
    expect(presentsRegisteredSubject(clientWith({ tlsClientAuthSanDns: 'client.example.com' }), certificate(true))).toBe(true);
  });

  // RFC 8705 §2.1: the method relies on a validated certificate chain.
  it('should return false for a certificate whose chain was not validated, although it has the registered subject', () => {
    expect(presentsRegisteredSubject(clientWith({ tlsClientAuthSanDns: 'client.example.com' }), certificate(false))).toBe(false);
  });
```

IP アドレスをバイト列で比べることは、同じアドレスの違う書き方で確かめます。

```ts title="apps/hono/src/oidc-provider/features/mtls/subject.test.ts（抜粋）"
  // RFC 8705 §2.1.2 / RFC 5952 §8: IP addresses are compared in binary.
  it.each(['2001:DB8::1', '2001:db8:0:0:0:0:0:1', '2001:0db8:0000:0000:0000:0000:0000:0001', '2001:db8::0.0.0.1'])(
    'should match the IPv6 address written as %s',
    (value) => {
      expect(matchesRegisteredSubject({ kind: 'ip', value }, NAMES)).toBe(true);
    },
  );
```

同じファイルで、値が違う証明書、大文字と小文字が違う DNS 名、ワイルドカード、同じ文字列を別の種類の項目に持つ証明書が、どれも同じとされないことも確かめています。
`authenticateMtlsClient()` の分岐は、`features/mtls/client-auth.test.ts` で確かめました。

### エンドポイントへのリクエストでは、読み取りの関数を差し替える

トークンエンドポイントと PAR のエンドポイントは、リクエストを送るテストでも確かめました。
テストには、チェーンを検証する TLS 終端がありません。
その代わりに、`readClientCertificate()` を、どの証明書も検証済みと返す関数に差し替えます。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts（抜粋）"
  /**
   * Stand in for a TLS terminator that validates the chain of every client
   * certificate: readClientCertificate() says chainVerified true, as a
   * project that uses tls_client_auth changes it to.
   */
  function validateEveryChain(): void {
    const read = certificateReader.readClientCertificate;
    vi.spyOn(certificateReader, 'readClientCertificate').mockImplementation(async (input) => {
      const certificate = await read(input);
      return certificate === undefined ? undefined : { ...certificate, chainVerified: true };
    });
  }
```

差し替えたテストと、差し替えないテストの両方があります。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts（抜粋）"
  // RFC 8705 §2.1: the subject of a certificate with a validated chain authenticates the client named by client_id.
  it('should exchange the code of a client whose registered subject is a name of the validated certificate', async () => {
    validateEveryChain();
    const { exchangeCode } = await providerWithPkiClient({ tlsClientAuthSanDns: 'client.example.com' });

    const [status, body] = await answerOf(await exchangeCode(OTHER_CERTIFICATE_HEADER));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['client_id']).toBe(PKI_CERTIFICATE_CLIENT_ID);
    expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
  });

  // RFC 8705 §2.1: the method relies on a validated chain. The reader of the Client-Cert header never says the chain was validated.
  it('should answer invalid_client as generated, although the certificate has the registered subject, and keep the code unused', async () => {
    const { stores, exchangeCode } = await providerWithPkiClient({ tlsClientAuthSanDns: 'client.example.com' });

    const [status, body] = await answerOf(await exchangeCode(OTHER_CERTIFICATE_HEADER));

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
    expect((await stores.authCodeStore.get('code-1'))?.used).toBe(false);
  });
```

一つ目は、検証済みと伝えられた証明書の SAN が登録した主体と同じなら、コードをトークンに換えられることを確かめます。
二つ目は、読み取りを差し替えない、生成したままの OP です。
同じ証明書、同じ登録でも、401 の `invalid_client` になり、認可コードが使われないまま残ることを確かめます。

テストの証明書 `OTHER_CERTIFICATE` は自己署名で、認証局が発行したものではありません。
検証済みと伝えているのは、差し替えた関数だけです。
本物の TLS 終端と認証局を使った確認は、していません。

同じファイルで、主体が違うクライアント、証明書を提示しないリクエスト、主体を登録していないクライアント、主体を二つ登録したクライアントが、401 の `invalid_client` になることも確かめています。
PAR のテストは `features/mtls/steps/authenticate-mtls-pushing-client.test.ts` にあります。
Next.js は、関数のテストのほかに、トークンのルートのテスト（`apps/nextjs/src/app/token/route.test.ts`）で確かめました。

### 動的クライアント登録のテスト

主体の登録（方針 3）は、`POST /register` へのリクエストで確かめました（`features/mtls/steps/validate-mtls-client-metadata.test.ts`）。
4 種類の主体のそれぞれを登録できること、主体が無い登録、二つある登録、四つある登録、DN を持つ登録、値の形が合わない登録を 400 の `invalid_client_metadata` で拒否し、何も保存しないことを確かめています。
登録したクライアントが、検証済みと伝えられた証明書で PAR のエンドポイントに認証できることも、同じファイルで確かめました。
Next.js は、登録のルートのテスト（`apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts`）で確かめました。

### ディスカバリに tls_client_auth を出す

機能 `mtls` が、ディスカバリの `token_endpoint_auth_methods_supported` に `tls_client_auth` を足します。

```ts title="apps/hono/src/oidc-provider/features/mtls/feature.ts（抜粋）"
  discovery: (_issuer, config) => {
    const aliases = publishedMtlsEndpointAliases(config);
    return {
      tls_client_certificate_bound_access_tokens: true,
      token_endpoint_auth_methods_supported: [TLS_CLIENT_AUTH_METHOD, SELF_SIGNED_TLS_CLIENT_AUTH_METHOD],
      ...(Object.keys(aliases).length === 0 ? {} : { mtls_endpoint_aliases: aliases }),
    };
  },
```

この対応で足したのは、一覧の `TLS_CLIENT_AUTH_METHOD` です。
読み取りの関数を書き換えていない OP でも、`tls_client_auth` が出ます。
OP は、読み取りの関数が書き換えられたかどうかを知らないためです。
使わない利用者は、この一覧から外します（ドキュメントに書きました）。

`introspection_endpoint_auth_methods_supported` と `revocation_endpoint_auth_methods_supported` には、足していません。

### 動的クライアント登録の設定は、既定に足さない

動的クライアント登録は、設定 `tokenEndpointAuthMethods` に挙げた方法の登録だけを受け付けます。
既定の一覧に、`tls_client_auth` は入れていません。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/config.ts（抜粋）"
export const dynamicClientRegistrationConfig = shared<DynamicClientRegistrationConfig>(
  'dynamicClientRegistrationConfig',
  () => ({
    maxRegisteredClients: 100,
    maxRegistrationBodyBytes: 16384,
    tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none'],
    grantTypes: ['authorization_code', 'refresh_token', 'implicit'],
    jwksPurposes: ['request_object', 'private_key_jwt', 'dpop', 'self_signed_tls_client_auth'],
    acceptJwksUri: true,
    verifyInitialAccessToken: undefined,
    verifySoftwareStatement: undefined,
    customClientMetadata: {},
  }),
);
```

使う利用者は、`createApp()` か `applyOidc()` の `dynamicClientRegistration` オプションで、一覧に `tls_client_auth` を足します。
足していない OP が、`tls_client_auth` の登録を拒否することは、テストで確かめました。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts（抜粋）"
  // The registration settings accept tls_client_auth only once it is added to tokenEndpointAuthMethods.
  it('should refuse tls_client_auth while the registration settings do not name it', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, tlsClientAuthRegistration({ tls_client_auth_san_dns: 'client.example.com' })));

    expect(status).toBe(400);
    expect(body['error']).toBe('invalid_client_metadata');
    expect(String(body['error_description'])).toContain('token_endpoint_auth_method must be one of');
  });
```

既定の一覧と、機能 `mtls` の方法を既定に足さなかった理由は、前の対応の方針のページが、自己署名の方法と一緒に書いています。
そのページは [証明書の登録（JWK の x5c）と、方法の保存先を用意する](../../self-signed-tls-client-auth/registration-and-stores/) です。

### ドキュメントに、読み取りの書き換え方を書く

生成したままでは認証できないことと、読み取りの関数の書き換え方を、ドキュメントの mTLS のガイドに書きました。

```md title="docs/library-document/src/content/docs/guides/mtls.md（抜粋）"
### 生成したままでは認証できません

この方式は、証明書のチェーンが検証済みであることに頼ります。OP はチェーンを検証しないので、検証したかどうかを TLS 終端から聞く必要があります。ところが、既定の受け取り方（RFC 9440 の `Client-Cert` ヘッダー）には、それを伝える方法がありません。

そのため、`readClientCertificate()` は `chainVerified` に常に `false` を返し、`tls_client_auth` のクライアントは、主体が合っていても 401 の `invalid_client` になります。使うには、`readClientCertificate()`（`features/mtls/certificate.ts`）を、TLS 終端がチェーンを検証できた証明書にだけ `true` を返すように書き換えます。
```

ガイドには、この後に、書き換えた関数の例と、自己署名証明書も通す TLS 終端の後ろで、すべての証明書に `true` を返してはいけないという注意を書いています。
主体の登録のしかたは、同じガイドの「主体を登録する」の節に書きました。

### 確かめていない範囲

- 本物の TLS 終端と認証局を使った確認はしていません。テストでは、`readClientCertificate()` を「どの証明書も検証済み」と返す関数に差し替えています。
- イントロスペクション、リボケーション、デバイス認可、CIBA の 4 つのエンドポイントには、`tls_client_auth` のリクエストでのテストを足していません。4 つとも、トークンや PAR と同じ関数（`authenticateMtlsClient()`）を呼びます。
- Next.js でリクエストを送って確かめたのは、トークンと登録のルートだけです。
- OIDF Conformance Suite では実行していません。FAPI 2.0 のプランは、クライアント認証が MTLS の組み合わせを `self_signed_tls_client_auth` だけでも通せるので、認定にこの振る舞いは要りません。
- 主体の 4 つのメンバーを名指しして、SQL と KV の保存先に書いて読み戻すテストは、足していません。

### リリース

core は変えていません。
認証の方法 `tls_client_auth` は、自己署名の対応で core に足してあります。
cli の変更は、土台の対応と同じ changeset（`.changeset/cli-fapi-2-0-settings-and-mtls.md`、minor）に書き足しました。

```md title=".changeset/cli-fapi-2-0-settings-and-mtls.md（抜粋）"
- 同じエンドポイントは、`tokenEndpointAuthMethods` に `tls_client_auth` を登録したクライアントを、認証局が発行した証明書で認証する（RFC 8705 §2.1）。OP は、`readClientCertificate()` が `chainVerified: true` を返した証明書の SAN を、クライアントが登録した主体と比べる。主体は `tlsClientAuthSanDns`、`tlsClientAuthSanUri`、`tlsClientAuthSanIp`、`tlsClientAuthSanEmail`（クライアントメタデータの `tls_client_auth_san_dns` など、§2.1.2）のどれか一つで登録する。DNS 名、URI、メールアドレスは文字列が完全に同じときだけ、IP アドレスはバイト列が同じときだけ、同じとする。主体が一つも無いか二つ以上あるクライアント、チェーンを検証済みと伝えられていない証明書、SAN が登録と違う証明書は、401 の `invalid_client` で拒否する。
- 生成したままの `readClientCertificate()`（`features/mtls/certificate.ts`）は、`chainVerified` に常に `false` を返す（RFC 9440 の `Client-Cert` ヘッダーには、チェーンを検証したかを伝える方法が無い）。そのため、`tls_client_auth` のクライアントは、この関数を、TLS 終端がチェーンを検証できた証明書にだけ `true` を返すように書き換えるまで、認証できない。関数が返す値に、証明書の DER（`der`、省略できる）が加わった。SAN はここから読む。
- 主体の DN（`tls_client_auth_subject_dn`）での登録には対応していない。
- `dynamic-client-registration` で `tls_client_auth` を `token_endpoint_auth_method` として登録できるようにするには、設定の `tokenEndpointAuthMethods` に足す（既定では受け付けない）。足すと、`POST /register` は主体のメタデータを検証して登録し、201 で返す。主体が一つも無い、二つ以上ある、値が空でない文字列でない、`tls_client_auth_san_ip` が IP アドレスとして読めない、`tls_client_auth_subject_dn` がある登録は、400 の `invalid_client_metadata` で拒否する。ほかの認証方式の登録では、これらのメタデータを読まない。
```

## 検討事項

この方針の下にケースはありません。
このページは、方針 1 から 3 のケースが決めた振る舞いを確かめる側で、ここで新しく決める振る舞いが無いためです。

ディスカバリに `tls_client_auth` が出ることは、既定の読み取りが `chainVerified` に何を入れるかを選んだケースが、一緒に記録しています。
そのケースは [tls_client_auth のクライアントの証明書が、チェーンを検証済みと伝えられなかったとき](../match-subject/unverified-chain/) です。

テストの確かめ方、動的クライアント登録の既定に足さないこと、ドキュメント、リリースは、ケースにせず、上の「実装」に書きました。

## 合意

人の確認はまだです。
読み取りの関数を差し替える確かめ方、リクエストでのテストを足したエンドポイントの範囲、動的クライアント登録の既定に `tls_client_auth` を足さないことは、相談せずに決めました。
この方針の下に、相談したケースはありません。

## 経緯

- PR #305 で、SAN の読み取り、照合、登録の検査の関数のテストと、トークン、PAR、動的クライアント登録へのリクエストのテストを足した。ディスカバリの一覧に `tls_client_auth` を足し、ドキュメントの mTLS のガイドに書き、cli の changeset に書き足した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 8、9、10 と、対応とケースの「実装」と「確かめ方」、PR #305 のテストから、このページを書き起こした。実装は変えていない。
