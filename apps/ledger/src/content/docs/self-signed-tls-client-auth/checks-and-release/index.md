---
title: "テストで確かめ、リリースする"
description: self_signed_tls_client_auth の振る舞いを、どのテストで確かめたかと、確かめていない範囲、リリースの出し方。
status: implemented
focus: [register, match, method, reject]
prs: [305]
---

## このページを読む目的

[方針 1](../auth-method-in-core/) から [方針 3](../registration-and-stores/) が決めた振る舞いを、どのテストがどこまで確かめているかを読むページです。
確かめていない範囲も、ここに書きました。
最後に、変更をどのパッケージのどの版で出すかを示します。

## 判断してほしいこと

- 確かめた範囲で足りるか。とくに、OIDF Conformance Suite の FAPI 2.0 のプランを、クライアント認証が MTLS の組み合わせでは実行していないことを、そのままにしてよいか。
- SQL のデータベースの作り直しを、SQLite でだけ確かめたことでよいか。
- リリースの出し方（core を minor、experimental と google-login の peer の下限を上げる、cli は土台の対応と同じ changeset）でよいか。

## いま見ているところ

この方針は、図の 1 か所ではなく、方針 1 から 3 が扱った部分をまとめて確かめます。
色を付けた箱は、テストが入力と出力を見ている部分です。
登録（保存先と `x5c` のテスト）、照合（照合の関数のテスト）、方法の決定と拒否（core のテストと、エンドポイントへのリクエストのテスト）にあたります。

## 実装

### core のテストは、結果の扱いだけを確かめる

方針 1 で変えた core の 2 つの関数を、関数だけで確かめます。
証明書で認証した結果があれば、その方法が使われた方法になることを、次のテストが確かめます。

```ts title="apps/hono/src/oidc-provider/core/client-auth-steps.test.ts（抜粋）"
    it('should return the method of the certificate authentication for a request with a client_id only', () => {
      expect(
        extractClientCredentials({
          params: { client_id: 'mtls-client' },
          authorizationHeader: '',
          mutualTls: { clientId: 'mtls-client', method: 'self_signed_tls_client_auth' },
        }),
      ).toEqual({ clientId: 'mtls-client', clientSecret: undefined, method: 'self_signed_tls_client_auth' });
    });
```

結果が無いリクエストを拒否することは、次のテストが確かめます。

```ts title="apps/hono/src/oidc-provider/core/client-auth-steps.test.ts（抜粋）"
    // A request of a certificate client that was not authenticated with its certificate presents nothing.
    it('should reject a request without a credential from a client registered with self_signed_tls_client_auth only', () => {
      expect(() => validateClientAuthMethod(selfSignedClient, { method: 'none' })).toThrowError(
        expect.objectContaining({ error: TokenErrorCode.InvalidClient }),
      );
    });
```

`jwks_uri` の取得と動的クライアント登録が `x5c` を残すことは、core の `client-jwks-uri.test.ts` と、experimental の `registration-request.test.ts` で確かめています。

### 照合の関数のテストは、何を同じとするかを確かめる

方針 2 の照合の関数を、`apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts` で確かめます。
登録した証明書と同じ証明書で認証できることを、次のテストが確かめます。

```ts title="apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts（抜粋）"
  // RFC 8705 §2.2: authenticated when the presented certificate matches one of the registered certificates.
  it('should authenticate a client that presents the certificate it registered', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsClient(deps, requestWith(RFC9440_CERTIFICATE), CLIENT_ID);

    expect(mutualTls).toEqual({ clientId: CLIENT_ID, method: 'self_signed_tls_client_auth' });
  });
```

同じファイルで、次のことも確かめています。

- 二つ登録したうちの二つ目の証明書でも認証できる。
- 別の証明書、証明書なし、`x5c` の無い登録では、結果を返さない。
- チェーンを誰も検証していない証明書でも認証する。
- `x5c` の二つ目の証明書とは一致としない。
- 証明書の鍵が JWK の鍵と違っても一致とする。

`jwks_uri` の証明書を入れ替えた直後のための読み直しは、次のテストが確かめます。
一度目に読んだ鍵と一致しないとき、提示された証明書の SHA-256 を `kid` の手がかりにして、同じ用途でもう一度読んでいます。

```ts title="apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts（抜粋）"
  it('should read the keys again with the thumbprint as the kid hint when no certificate matches', async () => {
    const { deps } = await providerDependencies();
    const { resolver, lookups } = recordingKeyResolver((hintKid) => ({
      keys: [certificateJwk(hintKid === undefined ? RFC9440_CERTIFICATE : OTHER_CERTIFICATE)],
    }));

    const presented = await presentsRegisteredCertificate(
      { ...deps, clientKeyResolver: resolver },
      CLIENT_ID,
      OTHER_CERTIFICATE_THUMBPRINT,
    );

    expect(presented).toBe(true);
    expect(lookups).toEqual([
      { clientId: CLIENT_ID, purpose: 'self_signed_tls_client_auth', kid: undefined },
      { clientId: CLIENT_ID, purpose: 'self_signed_tls_client_auth', kid: OTHER_CERTIFICATE_THUMBPRINT },
    ]);
  });
```

### エンドポイントへのリクエストで、応答を確かめる

関数のテストだけでは、ブロックの結果がクライアント認証のステップを通って、エンドポイントの応答になることまでは分かりません。
そこで、6 つのエンドポイントのステップのテスト（`apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-*.test.ts`）は、エンドポイントへリクエストを送って確かめます。
トークンエンドポイントでは、認証に失敗したリクエストが 401 の `invalid_client` になり、認可コードが使用済みにならないことを、次のテストが確かめます。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts（抜粋）"
  // RFC 6749 §5.2: a client that fails to authenticate is answered with invalid_client.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
    ['with a Client-Cert header that is not a certificate', { 'Client-Cert': ':bm90IGEgY2VydGlmaWNhdGU=:' }],
  ])('should answer invalid_client to a request %s, and keep the code unused', async (_name, headers) => {
    const { stores, exchangeCode } = await providerWithCertificateClient();

    const [status, body] = await answerOf(await exchangeCode(headers));

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
    expect((await stores.authCodeStore.get('code-1'))?.used).toBe(false);
  });
```

同じファイルで、登録した証明書で認可コードを交換できること、`client_id` の無いリクエストと、ほかのクライアントが登録した証明書のリクエストを拒否することも確かめています。
PAR、イントロスペクション、リボケーション、デバイス認可、CIBA のエンドポイントにも、同じ形のテストがあります。

Next.js は、6 つのルートのテスト（`apps/nextjs/src/app/token/route.test.ts` など）で確かめます。
どのテストがケースを支えるかは、ケースの「確かめ方」と、先頭の `tests` 欄に書きました。

### 保存先のテストと、データベースの作り直し

SQL と KV の保存先が、mTLS の方法をシークレットなしで読み書きすることと、用途 `self_signed_tls_client_auth` の鍵の `x5c` を残すことを、`db/sql/clients.test.ts` と `db/kv/clients.test.ts` で確かめています。

前の CLI で作った SQL のデータベースの作り直しは、`db/sql/schema.test.ts` で確かめています。
古い CHECK 制約のテーブルを作り、mTLS の方法の行が拒否されることを見てから、README の手順でテーブルを作り直します。

```ts title="apps/hono/src/oidc-provider/db/sql/schema.test.ts（抜粋）"
      sqlite.exec(`
        CREATE TABLE client_auths_copy AS SELECT * FROM client_auths;
        CREATE TABLE client_secrets_copy AS SELECT * FROM client_secrets;
        DROP TABLE client_secrets;
        DROP TABLE client_auths;
      `);
      sqlite.exec(SCHEMA_SQL);
      sqlite.exec(`
        INSERT INTO client_auths (id, client_id, client_auth_type) SELECT id, client_id, client_auth_type FROM client_auths_copy;
        INSERT INTO client_secrets (id, client_auth_type, secret) SELECT id, client_auth_type, secret FROM client_secrets_copy;
        DROP TABLE client_auths_copy;
        DROP TABLE client_secrets_copy;
      `);
      insertMutualTls();

      expect(rejectedBefore).toContain('CHECK constraint failed');
```

このテストは、作り直した後に、前からあった行とシークレットが残り、mTLS の方法の行を足せることも確かめます。
テストが使うのは SQLite です。

### 確かめていない範囲

- OIDF Conformance Suite の FAPI 2.0 のプランを、クライアント認証が MTLS の組み合わせでは、まだ tests/conformance で実行していません。その設定は、この対応では足していません。
- SQL のデータベースの作り直しは、Cloudflare D1 と PostgreSQL では確かめていません。
- TLS 終端を置いた環境では確かめていません。テストは、`Client-Cert` ヘッダーを付けたリクエストを、OP に直接送っています。

### リリース

core は minor で出します。
`ClientAuthMethod` の値が増え、`Jwk` に `x5c` が増えるためです。

```md title=".changeset/core-mutual-tls-client-auth.md（先頭）"
---
'@maronn-openid-connect/core': minor
---

クライアント証明書によるクライアント認証（mTLS、RFC 8705 §2）の結果を、クライアント認証の関数が受け取れるようにした。
証明書の読み取りと、登録した証明書との照合は core では行わない。
呼び出す側が照合を済ませ、その結果だけを core に渡す。
```

core の版を上げるので、リリース契約に従い、core と組み合わせてビルドとテストをする experimental と google-login も、peer の下限を上げて patch で出します。

```md title=".changeset/core-0-14-0-peer-compatibility.md（先頭）"
---
'@maronn-openid-connect/experimental': patch
'@maronn-openid-connect/google-login': patch
---
```

```json title="packages/experimental/package.json、packages/google-login/package.json（抜粋）"
  "peerDependencies": {
    "@maronn-openid-connect/core": ">=0.14.0 <1.0.0"
  },
```

experimental には、方針 1 の `resolveParClient()` と、方針 3 の `validateJwk()` の変更が入ります。
cli の変更は、土台の対応と同じ changeset（`.changeset/cli-fapi-2-0-settings-and-mtls.md`、minor）に書き足しました。

## 検討事項

この方針の下にケースはありません。
テストは、方針 2 のケースが決めた振る舞いと、方針 1 と 3 の実装を確かめるだけで、OP の振る舞いを新しく決めないからです。
確かめていない範囲と、リリースの出し方に気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
テストの範囲と、リリースの出し方は、相談せずに決めました。

## 経緯

- PR #305 で、core、照合の関数、6 つのエンドポイントのステップ、保存先のテストを足した。core と、peer の下限の changeset を足し、cli の changeset に書き足した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 9、10 と、PR #305 のテストと changeset から、このページを書き起こした。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
