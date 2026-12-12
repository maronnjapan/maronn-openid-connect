---
title: "テストで確かめ、CLI、サンプル、ドキュメントに載せる"
description: 証明書束縛のアクセストークンの振る舞いを、どのテストで確かめたかと、確かめていない範囲、CLI、サンプル、ドキュメント、リリースへの載せ方。
status: implemented
focus: [readCert, refreshCheck, bind, choose, refresh, userinfo, register, discovery]
prs: [305]
---

## このページを読む目的

ここまでの 5 つの方針が決めた振る舞いを、どのテストがどこまで確かめているかを読むページです。
確かめていない範囲も、ここに書きました。
後半で、機能 `mtls` を CLI、サンプル、ドキュメントにどう載せ、どのパッケージのどの版で出すかを示します。

## 判断してほしいこと

- 確かめた範囲で足りるか。とくに、OIDF Conformance Suite でこの対応の振る舞いを確かめていないことを、そのままにしてよいか。
- Next.js の OP に、ステップごとのテストを持たせず、ルートのテストで確かめる形でよいか。
- リリースの出し方（cli を minor）でよいか。

## いま見ているところ

この方針は、図の 1 か所ではなく、ほかの 5 つの方針が扱った部分をまとめて確かめます。
色を付けた箱は、テストが入力と出力を見ている部分です。
証明書の値の読み取り、束縛したリフレッシュトークンの確認、トークンエンドポイントでの束縛と束縛の選び方、リフレッシュトークンの発行、UserInfo エンドポイントでの確認、動的クライアント登録、ディスカバリにあたります。

## 実装

### 証明書の読み取りは、RFC 9440 の例の証明書で確かめる

`readClientCertificate()` のテストは、RFC 9440 が例に載せている `Client-Cert` ヘッダーの証明書を読ませます。
例は付録 A の Figure 2 にあり、ヘッダーを定める RFC 9440 §2.2 が、次のように指しています。

> Figure 2 in Appendix A has an example of the Client-Cert header
> field.
>
> — RFC 9440 §2.2

返った `x5tS256` が、その証明書の DER の SHA-256 と同じことを確かめます。

```ts title="apps/hono/src/oidc-provider/features/mtls/certificate.test.ts（抜粋）"
describe('readClientCertificate', () => {
  // RFC 9440 §2.2 (its example is Figure 2 of Appendix A) / RFC 8705 §3.1: the SHA-256 of the DER of the certificate, base64url without padding.
  it('should read the certificate of the Client-Cert header of RFC 9440 Figure 2 and give the SHA-256 of its DER as x5tS256', async () => {
    const certificate = await readClientCertificate({ clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null });

    expect(certificate?.x5tS256).toBe(RFC9440_CERTIFICATE_THUMBPRINT);
  });
```

同じファイルで、ヘッダーが無いとき、Byte Sequence の形でないときに証明書を返さないことと、チェーンを検証済みとは決して伝えないことも確かめています。
このテストは、Hono と Next.js の両方にあります。

### Hono のステップのテストは、エンドポイントへリクエストを送って確かめる

ステップの関数を単独で呼ぶだけでは、パイプラインの中の位置と、結果がトークンに届くことまでは分かりません。
そこで、Hono のステップのテストは、アプリを組み立てて、エンドポイントへリクエストを送ります。

次のテストは、証明書束縛を登録したクライアントが、`Client-Cert` ヘッダーを付けて認可コードを交換します。
アクセストークンの JWT の `cnf`、保存したレコードの `cnf`、レスポンスの `token_type` を確かめています。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts（抜粋）"
describe('bindClientCertificate', () => {
  // RFC 8705 §3 / §3.1: the access token is bound to the certificate of the token request, with the x5t#S256 confirmation method.
  describe('a client registered for certificate-bound access tokens', () => {
    it('should issue an access token whose cnf is the x5t#S256 of the certificate of the request, as a Bearer token', async () => {
      const { stores, exchangeCode } = await provider(CERTIFICATE_BOUND);

      const [status, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

      expect(status).toBe(200);
      expect(body.token_type).toBe('Bearer');
      expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
      expect(await stores.accessTokenStore.get(body.access_token)).toMatchObject({
        cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
        tokenType: 'Bearer',
      });
    });
```

同じファイルのまとまりは、次のとおりです。

- `a client registered for certificate-bound access tokens`：束縛したトークンの発行と、証明書の無いリクエスト、`DPoP` ヘッダーのあるリクエストの拒否。
- `a client that did not register certificate-bound access tokens`：証明書を提示しても束縛しないことと、DPoP proof があれば DPoP の鍵だけに束縛すること。
- `a client registered for both certificate-bound and DPoP-bound access tokens`：両方を登録したクライアントのリクエストの拒否。
- `called by itself`：ステップの関数を単独で呼んだときの結果。パブリッククライアントにだけ、リフレッシュトークンを束縛する値を返すことも、ここで確かめます。
- `introspection of an access token bound to a certificate at the token endpoint`：イントロスペクションのレスポンスの `cnf` と `token_type`。

リフレッシュトークンの束縛と確認は、`apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.test.ts` で確かめます。
このファイルのクライアントは、証明書束縛を登録したパブリッククライアントです。
まとまりは、次のとおりです。

- `a refresh token bound to a certificate`：束縛した証明書でのリフレッシュと、証明書なし、読めないヘッダー、別の証明書のリクエストの拒否。拒否したリクエストでリフレッシュトークンを使用済みにしないこと、クライアントの登録が変わった後も確かめることも、ここにあります。
- `a refresh token that is not bound to a certificate`：束縛していないリフレッシュトークンをそのまま通すことと、DPoP の鍵に束縛したリフレッシュトークンを DPoP の機能に任せること。
- `a refresh token the token endpoint issued to a public client registered for certificate-bound access tokens`：認可コードの交換からリフレッシュまでを通した確認。
- `called by itself`：ステップの関数を単独で呼んだときの結果。

UserInfo エンドポイントのステップも、同じ形で確かめます。
束縛した証明書を提示したリクエストには答え、証明書が無いか違うリクエストは、401 の `invalid_token` で拒否します。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts（抜粋）"
  // RFC 8705 §3: "If they do not match, the resource access attempt MUST be rejected with an error,
  // per [RFC6750], using an HTTP 401 status code and the invalid_token error code."
  it.each([
    ['no certificate', {}, NO_CERTIFICATE],
    ['another certificate', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }, ANOTHER_CERTIFICATE],
    ['a Client-Cert header that is not a certificate in a Byte Sequence', { 'Client-Cert': RFC9440_CERTIFICATE }, NO_CERTIFICATE],
  ])('should reject a certificate-bound token presented with %s with 401 invalid_token', async (_name, headers, description) => {
    const app = await setUp(RFC9440_CERTIFICATE_THUMBPRINT);

    const response = await app.request(userInfoRequest(headers));

    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('WWW-Authenticate')).toContain('error="invalid_token"');
    expect(await response.json()).toEqual({ error: 'invalid_token', error_description: description });
  });
```

動的クライアント登録のステップのテストは、`apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts` にあります。
どのテストがどのケースを支えるかは、それぞれのケースの「確かめ方」に書きました。

### Next.js は、共有するモジュールのテストと、ルートのテストで確かめる

Next.js の OP は、ステップごとのテストのファイルを持ちません。
`apps/nextjs/src/app/_oidc-provider/features/mtls/steps/` にあるのは、ステップのファイルだけです。
ステップが呼ぶモジュール（`certificate.ts`、`binding.ts`、`errors.ts`、`error-responses.ts`、`request.ts`、`feature.ts`）のテストは、Hono と同じ名前で Next.js にもあります。
ステップをルートに置いた結果は、`apps/nextjs/src/app/token/route.test.ts` と `apps/nextjs/src/app/userinfo/route.test.ts` で確かめます。

### CLI のテストは、ブロックの有無と順序を確かめる

CLI は、`--enable mtls` を付けたときだけ、`features/mtls/` のファイルと、パイプラインの中のブロックを生成物に残します。
テストは、付けたとき、付けないとき、Next.js の生成物のそれぞれで、ファイルとブロックの有無を確かめます。

次のテストは、`dpop` と `mtls` の両方を有効にした生成物で、mTLS のブロックが DPoP のブロックより前にあることを確かめます。
[方針 2](../bind-access-token/) が決めた、証明書の束縛を DPoP の束縛より先に選ぶ順序が、生成物でも保たれることの確認です。
コメントを付けた 2 行は、束縛したリフレッシュトークンを確かめるブロックが、クライアント認証の後、束縛を決めるブロックの前にあることを確かめます。

```ts title="packages/cli/src/__tests__/cli.test.ts（抜粋）"
    // With both, the certificate of a registered client decides the binding before the DPoP proof.
    it('should place the block of mtls before the block of dpop when both are enabled', () => {
      const outputDir = generatedInto(['hono', '--enable', 'dpop', '--enable', 'mtls']);
      const tokenPipeline = readFileSync(join(outputDir, 'endpoints', 'token', 'pipeline.ts'), 'utf-8');

      expect(tokenPipeline.indexOf('[bind-client-certificate]')).toBeGreaterThan(0);
      expect(tokenPipeline.indexOf('[bind-client-certificate]')).toBeLessThan(tokenPipeline.indexOf('[verify-dpop-proof]'));
      // A refresh token bound to a certificate is refused before the request of a certificate-bound client is checked.
      expect(tokenPipeline.indexOf('[validate-certificate-grant-binding]')).toBeGreaterThan(tokenPipeline.indexOf('[authenticate-client]'));
      expect(tokenPipeline.indexOf('[validate-certificate-grant-binding]')).toBeLessThan(tokenPipeline.indexOf('[bind-client-certificate]'));
      expect(tokenPipeline).toContain('const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);');
    });
```

機能の一覧のテスト（`packages/cli/src/__tests__/features.test.ts`）と、`packages/cli/src/__tests__/flow-catalog.test.ts` にも、`mtls` の場合を足しました。

CLI のコードで変えたのは、機能の一覧（`packages/cli/src/registry.ts`）と、ヘルプの文（`packages/cli/src/index.ts`）です。
生成の処理（`packages/cli/src/generate.ts`）は変えていません。

### サンプルとドキュメント

samples は、CLI から再生成しました。
どのサンプルも `mtls` を有効にしていないので、`features/mtls/` はどのサンプルにもありません。
サンプルに増えたのは、設定と、機能に属さない共有のファイルだけです。
たとえば `mtls-endpoint-aliases.ts` は、4 つのサンプルのすべてにあります。

機能の使い方は、ライブラリのドキュメント（`docs/library-document/src/content/docs/guides/mtls.md`）と、CLI の README（`packages/cli/README.md`）に書きました。

### 確かめていない範囲

- OIDF Conformance Suite では、この対応の振る舞いを確かめていません。`tests/conformance` にある FAPI 2.0 のプランは、private_key_jwt と DPoP の組み合わせだけで、mTLS の組み合わせのプランはありません。ハーネスの nginx も、`Client-Cert` ヘッダーを OP に渡しません。private_key_jwt と DPoP のプランも、この実装ではまだ Suite で実行していません。
- 実際の TLS 終端（リバースプロキシ）を通した確認はしていません。テストは、`Client-Cert` ヘッダーをリクエストに直接付けます。
- `tests/` の e2e と BDD には、この対応のテストを足していません。
- Next.js には、登録エンドポイントが 2 つの束縛の両方を求める登録を拒否することのテストと、DPoP proof の `htu` に別名の URL を受け付けることのテストがありません。どちらも Hono のテストだけで確かめています。
- リフレッシュトークンの束縛は、認可コードと引き換えに発行するリフレッシュトークンで確かめました。デバイスコードと引き換えに発行するリフレッシュトークンを、証明書を提示したリクエストで確かめるテストはありません。束縛を渡されたときにレコードへ `cnf` を入れることは、デバイスコードのステップの既存のテストが確かめています。
- 証明書に束縛したリフレッシュトークンを、ID-JAG の発行（実験的な機能）に `subject_token` として渡すリクエストは、テストしていません。このリクエストでは証明書を確かめません。ID-JAG の発行はパブリッククライアントを拒否するので、この道を通るのは、発行した後でクライアントがコンフィデンシャルクライアントに変わったときだけです。
- Next.js では、束縛したリフレッシュトークンの確認を、認可コードの交換から通したリクエストでだけ確かめています。使用済みのリフレッシュトークンや、登録が変わった後の扱いは、Hono のテストだけで確かめています。
- 実験的な機能 `wag-draft-02` の Workload Authorization Grant は、証明書束縛を登録したクライアントが資格情報と一緒に送ったリクエストでだけ確かめています（Hono は証明書の有無の両方、Next.js は証明書なし）。束縛を決めるブロックより前で応答するので、トークンは証明書に束縛されません。証明書に束縛したリフレッシュトークンと一緒に送る組み合わせは無いので（WAG のリクエストはリフレッシュトークンを運ばない）、テストしていません。

### リリース

変更は、cli の minor で出します。
core は、この対応では変えていません。

```md title=".changeset/cli-fapi-2-0-settings-and-mtls.md（先頭）"
---
'@maronn-openid-connect/cli': minor
---
```

この changeset は、PR #305 のほかの対応（FAPI 2.0 の土台になる 3 つの設定と、証明書によるクライアント認証）と共有しています。
機能 `mtls` は既定で無効なので、`--enable mtls` を付けない生成物は、証明書の値を読みません。

## 検討事項

この方針の下にケースはありません。
テストと、CLI、サンプル、ドキュメントへの反映は、ほかの 5 つの方針のケースが決めた振る舞いを確かめて載せるだけで、OP の振る舞いを新しく決めないからです。
確かめていない範囲と、リリースの出し方に気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
テストの範囲、Next.js にステップのテストを置かないこと、リリースの出し方は、相談せずに決めました。

## 経緯

- PR #305 で、テスト、CLI の機能の一覧、サンプル、ドキュメント、changeset を足した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 12 から 14 と、PR #305 の差分から、このページを書き起こした。実装は変えていない。
- 2026-12-12 に、パブリッククライアントのリフレッシュトークンを証明書に束縛するケースが合意されて実装されたので、そのテスト（`validate-certificate-grant-binding.test.ts`、Next.js のルートのテスト、CLI のテスト）を足し、このページに書き足した。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、例の証明書を指す RFC 9440 §2.2 の原文を引いた。これまで「§2.2 の Figure 2」と書いていたが、Figure 2 があるのは付録 A なので、ページの説明と、テストのコメントを直した。テストの中身は変えていない。
- 2026-12-12 に、実験的な機能 `wag-draft-02`（PR #304）の入った main を PR #305 に取り込んだ。その機能のブロックが束縛を決めるブロックより前で応答することを確かめるテストを、Hono の `bind-client-certificate.test.ts` と Next.js の `token/route.test.ts` に足し、「確かめていない範囲」に書いた。
