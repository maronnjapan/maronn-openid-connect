---
title: "トークンエンドポイントで、アクセストークンを証明書に束縛する"
description: 証明書束縛を登録したクライアントのアクセストークンを、トークンエンドポイントのどのブロックが証明書に束縛し、決めた束縛を DPoP の束縛とどう合わせて発行のステップへ渡すか。パブリッククライアントのリフレッシュトークンの束縛と、その確認も扱う。
status: implemented
focus: [refreshCheck, grantError, bound, noDpop, hasCert, tokenError, bind, dpop, choose, issue, refresh]
prs: [305]
---

## このページを読む目的

この対応の中心になる、トークンエンドポイントの変更を読むページです。
[方針 1](../client-certificate/) が読んだ証明書の値を受けて、どのブロックが束縛を決め、その束縛がどうやってアクセストークンに届くかを、コードで示します。
束縛を決める機能が DPoP と mTLS の 2 つになったので、2 つの値をどう合わせるかも、ここで決めています。
パブリッククライアントのリフレッシュトークンを同じ証明書に束縛し、使われるときに証明書を確かめる部分も、このページにあります。

## 判断してほしいこと

- 束縛を決める mTLS のブロックを、クライアント認証の後、DPoP のブロックの前に置く並びでよいか。
- 2 つの機能の束縛を、ブロックごとの値で受け取り、後のブロックが先に決まったほうを選ぶ形でよいか。パイプラインの先頭の変数に機能のブロックが入れる形と比べています。
- 発行と保存、イントロスペクションのコードを変えず、DPoP のために作った受け渡しをそのまま使うことでよいか。
- 束縛したリフレッシュトークンを確かめるブロックを、束縛を決めるブロックより前に置く並びでよいか。この並びにしたので、束縛したリフレッシュトークンを証明書なしで提示したリクエストには、`invalid_request` ではなく `invalid_grant` を返します。「検討事項」のケース 5 の「判断してほしいこと」に、もう一方の並びと比べて書きました。
- 束縛したリフレッシュトークンを確かめるかどうかを、クライアントのいまの登録ではなく、リフレッシュトークンのレコードの `cnf` で決めることでよいか。
- 後から main に入った WAG のブロックを、束縛を決めるブロックより前に残す並びでよいか。この並びにしたので、証明書束縛を登録したクライアントが送った Workload Authorization Grant には、証明書を求めず、発行するトークンを証明書に束縛しません。

## いま見ているところ

図の、トークンエンドポイントの部分です。
「証明書に束縛したリフレッシュトークンなら、同じ証明書が提示されたか」から「束縛を一つに決める」までが、この方針で足したか変えた箱です。
手前の「クライアントを認証する」は済んでいて、認証されたクライアントの登録を読めます。
後に続く「アクセストークンを発行して保存する」と「リフレッシュトークンを発行する」は、ステップのコードを変えていません。
変えなくても証明書への束縛がトークンに入る理由も、このページで示します。
「リフレッシュトークンを発行する」に色が付いているのは、パブリッククライアントのリフレッシュトークンのレコードに、証明書の `cnf` が入るようになったからです。

## 実装

### 束縛を決めるブロックを、クライアント認証の後、DPoP のブロックの前に置く

トークンエンドポイントの処理は、`token()` に上から順に並んでいます。
束縛に関わるブロックを抜き出すと、次のようになります。

```ts title="apps/hono/src/oidc-provider/endpoints/token/pipeline.ts（抜粋）"
    // [authenticate-client] クライアントを認証する — OAuth 2.1 §2.3 / OIDC Core 1.0 §9
    const { tokenClient, authenticatedClientId } = await authenticateTokenClient(deps, params, authorization, mutualTls);

    // [dispatch-authenticated-wag-draft-02] (feature: wag-draft-02) クライアントを認証したリクエストの Workload Authorization Grant を引き換える — WAG draft-02 §5 / RFC 7523 §3.1
    const authenticatedWagDraft02Redemption = await redeemAuthenticatedWagDraft02(deps, params);
    if (authenticatedWagDraft02Redemption) return authenticatedWagDraft02Redemption;

    // [validate-certificate-grant-binding] (feature: mtls) リフレッシュトークンを束縛した証明書を確かめる — RFC 8705 §4
    await validateCertificateGrantBinding(deps, mtlsRequestOf(request), params, authenticatedClientId);

    // [bind-client-certificate] (feature: mtls) クライアント証明書を確かめ、トークンを束縛する証明書を決める — RFC 8705 §3 / §3.1 / §3.4 / §4
    const certificateTokenBinding = await bindClientCertificate(mtlsRequestOf(request), tokenClient);

    // [verify-dpop-proof] (feature: dpop) DPoP proof を検証し、トークンを束縛する鍵を決める — RFC 9449 §4.3 / §5 / §5.2
    const { dpopJkt, dpopTokenBinding } = await verifyDpopTokenRequest(deps, dpopProofOf(request), tokenClient, dpopNonceCheckedAt);

    // [validate-dpop-grant-binding] (feature: dpop) 認可コードとリフレッシュトークンを束縛した鍵を確かめる — RFC 9449 §5 / §10
    await validateDpopGrantBinding(deps, params, authenticatedClientId, dpopJkt);

    // [require-sender-constraint] 送信者制約のないトークンの発行を断る — FAPI 2.0 Security Profile §5.3.2.1 / RFC 6749 §5.2
    // 発行するトークンを束縛する値（token-binding.ts）は、束縛の方法を持つ機能のブロックのうち、先に決めたものの値である。
    // どのブロックも決めなければ undefined で、Bearer トークンを発行する。
    const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);

    // [dispatch-client-credentials] (feature: client-credentials) client_credentials グラントに応答する — RFC 6749 §4.4 / OAuth 2.1 §4.2
    const clientCredentialsResponse = await issueClientCredentialsToken(deps, params, tokenClient, tokenBinding);
    if (clientCredentialsResponse) return clientCredentialsResponse;
```

この対応で足したブロックは、`[validate-certificate-grant-binding]` と `[bind-client-certificate]` です。
先に、束縛を決める `[bind-client-certificate]` を説明します。
`[validate-certificate-grant-binding]` は、束縛したリフレッシュトークンが使われるときの確認で、このページの後ろの節で説明します。

`[bind-client-certificate]` をクライアント認証の後に置いたのは、束縛するかどうかを、認証されたクライアントの登録（`tokenClient`）で決めるためです。
認証に失敗したリクエストは、このブロックに届く前に `invalid_client` で終わります。

束縛を受け取るどのグラントよりも前に置いたので、機能が答えるグラント（client_credentials、トークン交換、デバイスコード、CIBA）のアクセストークンも、同じ束縛を受け取ります。
リフレッシュトークンで新しいアクセストークンを求めるリクエストも、このブロックを通るので、そのリクエストで提示された証明書に束縛されます。

### WAG のブロックは、束縛を決めるブロックより前で応答する

抜粋の `[dispatch-authenticated-wag-draft-02]` は、この対応のブロックではありません。
実験的な機能 `wag-draft-02`（PR #304）のブロックで、PR #305 に main を取り込んだときに入りました。
資格情報を送ってクライアントの認証を通ったリクエストの Workload Authorization Grant（WAG）を、その Agent のアクセストークンに引き換えます。

取り込むときに、このブロックを、main と同じく `[authenticate-client]` のすぐ後に残し、この対応の 2 つのブロックをその後ろにしました。
そのため、証明書束縛を登録したクライアントが資格情報と一緒に WAG を送ったときは、証明書が無くても拒否せず、発行するアクセストークンを証明書に束縛しません。
WAG のアクセストークンが表すのは Agent で、認証したクライアントの登録を読まない、と WAG の対応の実装方針 [トークンエンドポイントに、クライアント認証の前と後の WAG のブロックを置く](../../wag-draft-02/token-endpoint-blocks/) が決めているからです。
その方針は、同じ理由で、クライアントが登録したグラントタイプも確かめず、DPoP proof も検証しません。

逆の順にして、WAG のブロックを `[bind-client-certificate]` の後ろに置く形も考えられました。
その形では、証明書束縛を登録したクライアントが送った WAG だけが、証明書が無いと `invalid_request` で拒否されます。
資格情報を送らない WAG のリクエストには、クライアントの認証より前にある 1 つ目の WAG のブロックが応答するので、同じ WAG への答えが、資格情報を付けたかどうかで分かれます。
証明書があっても、WAG のトークンは束縛されないので、守れるものも増えません。

この並びは、apps/hono の `bind-client-certificate.test.ts` と apps/nextjs の `token/route.test.ts` で確かめています。
証明書束縛を登録したクライアントが、証明書なしで（apps/hono では証明書ありでも）WAG を送ると、`cnf` の無い `Bearer` のアクセストークンが、Agent を表す `client_id` で発行されます。

### ステップは、登録、DPoP ヘッダー、証明書の順に確かめる

ブロックが呼ぶステップは、`bindClientCertificate()` です。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts（抜粋）"
export async function bindClientCertificate(
  input: MtlsRequestInput,
  tokenClient: TokenClientInfo,
): Promise<TokenBinding | undefined> {
  // 証明書に束縛するのは、束縛を登録したクライアントのトークンだけである（RFC 8705 §3.4）。
  if (!tlsClientCertificateBoundAccessTokensOf(tokenClient)) return undefined;
  try {
    rejectDpopProofOfCertificateBoundClient(input.dpop);
    const certificate = requireClientCertificate(await readClientCertificate(input));
    const cnf = buildCertificateConfirmation(certificate.x5tS256);

    // パブリッククライアントのリフレッシュトークンは、アクセストークンと同じ証明書に束縛する（RFC 8705 §4）。
    const refreshTokenCnf = selectCertificateRefreshTokenConfirmation(isPublicTokenClient(tokenClient), cnf);
    return {
      cnf,
      tokenType: BEARER_TOKEN_TYPE,
      ...(refreshTokenCnf === undefined ? {} : { refreshTokenCnf }),
    };
  } catch (error) {
    throw tokenEndpointErrorOf(error);
  }
}
```

最初の行が、図の「証明書束縛を登録したクライアントか」です。
登録していないクライアントには、証明書も `DPoP` ヘッダーも読まずに `undefined` を返します。
そのクライアントの束縛は、後の DPoP のブロックがこれまでどおり決めます。

登録したクライアントのリクエストは、`try` の中の確認を順に通ります。
`DPoP` ヘッダーの確認、証明書の値の確認、束縛の値を作る処理の 3 つです。
それぞれが呼ぶ関数は、同じ機能の `binding.ts` にあります。

```ts title="apps/hono/src/oidc-provider/features/mtls/binding.ts（抜粋）"
export function buildCertificateConfirmation(x5tS256: string): CertificateConfirmation {
  return { [CERTIFICATE_THUMBPRINT_MEMBER]: x5tS256 };
}

// …

export function tlsClientCertificateBoundAccessTokensOf(client: TokenClientInfo): boolean {
  const { tlsClientCertificateBoundAccessTokens, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  return (
    tlsClientCertificateBoundAccessTokens === true ||
    registrationMetadata?.tls_client_certificate_bound_access_tokens === true
  );
}

// …

export function rejectDpopProofOfCertificateBoundClient(dpop: string | null): void {
  if (dpop !== null) {
    throw new MtlsError('invalid_request', 'This client is registered for certificate-bound access tokens and must not send a DPoP proof');
  }
}

// …

export function requireClientCertificate(certificate: ClientCertificate | undefined): ClientCertificate {
  if (certificate === undefined) {
    throw new MtlsError('invalid_request', 'This client must present its client certificate with every token request');
  }
  return certificate;
}
```

`tlsClientCertificateBoundAccessTokensOf()` は、登録を 2 か所で見ます。
設定やデータベースに書いたクライアントは `tlsClientCertificateBoundAccessTokens` に、動的クライアント登録のクライアントは `registrationMetadata` の `tls_client_certificate_bound_access_tokens` に、値を持つからです。
真偽値の `true` だけを数え、文字列の `"true"` は数えません。
この登録をどこに持つかは、[方針 4](../client-metadata/) で扱います。

`rejectDpopProofOfCertificateBoundClient()` は、`DPoP` ヘッダーがあるかどうかだけを見ます。
値は、[方針 1](../client-certificate/) の `mtlsRequestOf()` が取り出したもので、DPoP の機能のファイルは import しません。
そのため、DPoP の機能を持たない OP でも、同じに拒否します。
証明書より先に確かめるので、証明書も無いリクエストには、`DPoP` ヘッダーのエラーを先に返します。

`requireClientCertificate()` は、[方針 1](../client-certificate/) の `readClientCertificate()` が `undefined` を返したリクエストを拒否します。
ヘッダーが無いリクエストも、形の正しくないヘッダーのリクエストも、ここで同じに拒否されます。

確認を通ったリクエストには、`cnf` が `{ "x5t#S256": "<証明書の SHA-256>" }` で、`token_type` が `Bearer` の束縛を返します。
`CERTIFICATE_THUMBPRINT_MEMBER` は、同じファイルの定数で、値は `'x5t#S256'` です。
パブリッククライアントのときは、同じ `cnf` を、リフレッシュトークンを束縛する値（`refreshTokenCnf`）としても持たせます。
この部分は、後ろの節「パブリッククライアントのリフレッシュトークンも、同じ証明書に束縛する」で説明します。

### 検査の失敗は、ステップがエンドポイントのエラーに変える

`binding.ts` の関数は、機能のエラー（`MtlsError`、`apps/hono/src/oidc-provider/features/mtls/errors.ts`）を投げます。
ステップは、それを `catch` し、トークンエンドポイントのエラーに変えて投げ直します。

```ts title="apps/hono/src/oidc-provider/features/mtls/error-responses.ts（抜粋）"
export function tokenEndpointErrorOf(error: unknown): unknown {
  if (!isMtlsError(error) || error.error === 'invalid_token') return error;
  return new TokenEndpointError({
    status: 400,
    body: { error: error.error, error_description: error.errorDescription },
  });
}
```

`TokenEndpointError` は、トークンエンドポイントがもともと持つエラーの型です。
パイプラインの `catch` が呼ぶ `respondTokenError()` が、ほかのエラーと同じに 400 の応答にします。
そのため、パイプラインに mTLS のための `catch` は足していません。
束縛を返さずに投げるので、拒否したリクエストではトークンを発行しません。

`MtlsError` の説明文は、このディレクトリの検査が決めた固定の文言だけです。
クライアントが送った値を含めないので、`error_description` に使えない文字が入ることはありません。

### 束縛を、ブロックごとの値で受け取り、後のブロックが一つ選ぶ

この対応の前は、束縛（`tokenBinding`）を、DPoP のブロックの結果として受け取っていました。
束縛を決める機能が 2 つになったので、機能のブロックごとに値を受け取る形に変えました。
mTLS のブロックの値が `certificateTokenBinding`、DPoP のブロックの値が `dpopTokenBinding` です。
そのために、DPoP のステップが返す値の名前を変えています。

```diff lang="ts" title="apps/hono/src/oidc-provider/features/dpop/steps/verify-dpop-proof.ts（PR #305 の差分の抜粋）"
-): Promise<{ dpopJkt: string | undefined; tokenBinding: TokenBinding | undefined }> {
+): Promise<{ dpopJkt: string | undefined; dpopTokenBinding: TokenBinding | undefined }> {
   try {
     // `DPoP` ヘッダーは一つだけでなければならない（RFC 9449 §4.3）。
     const proof = readDpopProofHeader(input.dpop);
 
     // `dpop_bound_access_tokens` を登録したクライアントは、常に DPoP を使う（RFC 9449 §5.2）。
     requireDpopProofForClient(dpopBoundAccessTokensOf(tokenClient), proof);
-    if (proof === undefined) return { dpopJkt: undefined, tokenBinding: undefined };
+    if (proof === undefined) return { dpopJkt: undefined, dpopTokenBinding: undefined };
```

2 つの値から一つを選ぶのは、最初のコードの `certificateTokenBinding ?? dpopTokenBinding` です。
mTLS のブロックが決めた値が先で、それが `undefined` のときだけ、DPoP の値を使います。
どちらも決めなければ `undefined` で、`Bearer` のトークンを発行します。
機能どうしは、互いを import しません。

選んだ値を受け取るのは、ステップ `[require-sender-constraint]` です。
このステップは、[FAPI 2.0 の土台](../../fapi-2-0-foundation/) の対応が足したもので、束縛の無いリクエストを設定に応じて拒否し、拒否しなければ受け取った値をそのまま返します。
返った値が `tokenBinding` として、後のグラントと、発行と保存のステップへ渡ります。
ステップの中身は、その対応の実装方針 [送信者制約のないアクセストークンを発行しない](../../fapi-2-0-foundation/sender-constrained-access-tokens/) が扱います。

はじめは、別の形にしていました。
パイプラインの先頭で `let tokenBinding` を宣言し、機能のブロックが `??=` で値を入れる形です。
その形では、ステップを呼ばない宣言が、流れの最初の場面になりました。
地図は、流れの場面から呼び出しの中へ入れるように作ってあり、その最初の場面から中へ入れなくなったので、地図の E2E が落ちました。
そこで、ほかのブロックと同じ、ステップの戻り値を `const` で受け取る形に直しました。
OP の応答は、どちらの形でも同じです。

`--enable mtls` を付けずに生成した OP では、mTLS のブロックが消えます。
後のブロックが `certificateTokenBinding` を読むので、CLI は、消えたブロックの値の代わりに `const certificateTokenBinding = undefined;` を置きます。
これは、CLI がもともと持つ仕組みで、ステップの `meta` の `produces` から値の名前を知ります。
CLI の生成のコード（`packages/cli/src/generate.ts`）は変えていません。
生成した結果は、CLI のテストで確かめています。

```ts title="packages/cli/src/__tests__/cli.test.ts（抜粋）"
    it('should leave features/mtls/ and its blocks out by default, and decide the token binding from no binding', () => {
      const outputDir = generatedInto(['hono']);
      const tokenPipeline = readFileSync(join(outputDir, 'endpoints', 'token', 'pipeline.ts'), 'utf-8');

      expect(existsSync(join(outputDir, 'features', 'mtls'))).toBe(false);
      expect(readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8')).not.toContain('mtls');
      expect(tokenPipeline).not.toContain('bindClientCertificate');
      expect(tokenPipeline).not.toContain('validateCertificateGrantBinding');
      expect(tokenPipeline).not.toContain('authenticateMtlsTokenClient');
      expect(tokenPipeline).toContain('const certificateTokenBinding = undefined;');
      expect(tokenPipeline).toContain('const dpopTokenBinding = undefined;');
      expect(tokenPipeline).toContain('const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);');
      expect(JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8')).features.mtls).toBe(false);
    });
```

### トークンへ入れる処理は、DPoP のために作ったものをそのまま使う

`tokenBinding` をトークンへ入れるのは、機能に属さない `token-binding.ts` の関数です。
DPoP のために作ってあったモジュールで、この対応では、関数の中身を変えていません（コメントに RFC 8705 §4 を足しただけです）。

```ts title="apps/hono/src/oidc-provider/token-binding.ts（抜粋）"
export function tokenTypeOf(binding: TokenBinding | undefined): string {
  return binding?.tokenType ?? BEARER_TOKEN_TYPE;
}

// …

export function accessTokenClaimsOf(binding: TokenBinding | undefined): { cnf?: Readonly<Record<string, string>> } {
  return binding === undefined ? {} : { cnf: binding.cnf };
}

// …

export function accessTokenRecordOf(binding: TokenBinding | undefined): TokenBindingRecord {
  return binding === undefined ? {} : { cnf: binding.cnf, tokenType: binding.tokenType };
}
```

どの関数も、束縛の `cnf` と `tokenType` を、中身を見ずにそのまま使います。
そのため、束縛が証明書のものでも、DPoP の鍵のものでも、同じに動きます。
呼ぶ場所は、次の 3 つで、どれも変えていません。

- `apps/hono/src/oidc-provider/endpoints/token/steps/issue-access-token.ts` が、`accessTokenClaimsOf()` の返す `cnf` を、署名する前のアクセストークンのペイロードに入れます。
- `apps/hono/src/oidc-provider/endpoints/token/steps/persist-access-token.ts` が、`accessTokenRecordOf()` の返す `cnf` と `tokenType` を、保存するアクセストークンのレコードに入れます。
- `apps/hono/src/oidc-provider/features/introspection/endpoints/introspection/steps/build-response.ts` が、同じモジュールの `withTokenBinding()` で、保存したレコードの `cnf` と `token_type` を、イントロスペクションのレスポンスに加えます。

保存するレコードの形も、変えていません。
`cnf` と `tokenType` は、DPoP の束縛のために、すでにレコードに入れていた項目です。

### パブリッククライアントのリフレッシュトークンも、同じ証明書に束縛する

リフレッシュトークンのレコードに `cnf` を入れるのは、同じモジュールの次の関数です。
これも、DPoP のために作ってあったものです。

```ts title="apps/hono/src/oidc-provider/token-binding.ts（抜粋）"
export function refreshTokenRecordOf(binding: TokenBinding | undefined): TokenBindingRecord {
  return binding?.refreshTokenCnf === undefined ? {} : { cnf: binding.refreshTokenCnf };
}
```

束縛が `refreshTokenCnf` を持つときだけ、リフレッシュトークンを束縛します。
`bindClientCertificate()` は、次の関数が値を返したときに、束縛へ `refreshTokenCnf` を入れます。

```ts title="apps/hono/src/oidc-provider/features/mtls/binding.ts（抜粋）"
export function selectCertificateRefreshTokenConfirmation(
  publicClient: boolean,
  confirmation: CertificateConfirmation,
): CertificateConfirmation | undefined {
  return publicClient ? confirmation : undefined;
}
```

パブリッククライアントのときは、アクセストークンと同じ `cnf` を返し、コンフィデンシャルクライアントのときは `undefined` を返します。
パブリッククライアントかどうかは、core の `isPublicTokenClient()` が、クライアントの登録した認証方式（`none`）で決めます。
DPoP の機能がパブリッククライアントのリフレッシュトークンを鍵に束縛するときも、同じ関数で決めています。

コンフィデンシャルクライアントのリフレッシュトークンを束縛しないのは、クライアント認証で送り手が限られているためです。
パブリッククライアントは認証をしないので、束縛しなければ、盗まれたリフレッシュトークンを、別の証明書を持つ者が使えます。

リフレッシュトークンを発行するステップ（`apps/hono/src/oidc-provider/features/refresh-token/steps/issue-refresh-token.ts`）は、`refreshTokenRecordOf()` の返す `cnf` を、保存するレコードに入れます。
このステップのコードは変えていません。
デバイスコードと引き換えにリフレッシュトークンを発行するステップも、同じ関数を呼ぶので、同じに束縛します。
リフレッシュトークンで新しいトークンを求めたリクエストでは、ローテーションで発行する次のリフレッシュトークンを、そのリクエストの証明書に束縛します。

束縛するかどうかには、選ぶ余地がありました。
証明書束縛のトークンを使うパブリッククライアントの扱いを述べる RFC 8705 §4 が、リフレッシュトークンの束縛を次のように書いているためです。
引用の「such a client」は、そのパブリッククライアントを指します。

> When the authorization server issues a
> refresh token to such a client, it SHOULD also bind the refresh token
> to the respective certificate and check the binding when the refresh
> token is presented to get new access tokens.  The implementation
> details of the binding of the refresh token are at the discretion of
> the authorization server.
>
> — RFC 8705 §4

束縛と、提示されたときの確認は SHOULD で、束縛の実装の細部は認可サーバーの裁量です。
「検討事項」のケース 5 で、束縛する案に合意してから実装しました。

### 束縛したリフレッシュトークンは、同じ証明書を提示したリクエストだけが使える

束縛したリフレッシュトークンが使われるときに証明書を確かめるのが、ブロック `[validate-certificate-grant-binding]` です。
ブロックが呼ぶステップは、次の関数です。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.ts（抜粋）"
export async function validateCertificateGrantBinding(
  deps: Pick<ProviderDependencies, 'refreshTokenStore'>,
  input: MtlsRequestInput,
  params: TokenRequestBody,
  authenticatedClientId: string,
): Promise<void> {
  if (params.grant_type !== 'refresh_token' || typeof params.refresh_token !== 'string') return;
  const record = (await deps.refreshTokenStore.get(params.refresh_token)) ?? undefined;
  if (record === undefined || record.used || record.clientId !== authenticatedClientId) return;
  const boundThumbprint = readCertificateThumbprint(record);
  if (boundThumbprint === undefined) return;
  try {
    validateCertificateBoundRefreshToken(boundThumbprint, await readClientCertificate(input));
  } catch (error) {
    throw tokenEndpointErrorOf(error);
  }
}
```

上から順に、次のことをします。

- `grant_type` が `refresh_token` でないリクエストには、何もしません。ストアも読みません。
- 提示されたリフレッシュトークンのレコードを読みます。見つからないもの、使用済みのもの、別のクライアントのものは確かめず、後のグラントの検証に任せます。使用済みのリフレッシュトークンの再提示では、グラントの検証（`[validate-refresh-token-grant]`）が、そのグラントのトークンを失効させてから拒否します。ここで先に拒否すると、その失効が働かなくなります。
- レコードの `cnf` から `x5t#S256` を読みます（[方針 3](../verify-at-userinfo/) が UserInfo エンドポイントで使うのと同じ `readCertificateThumbprint()` です）。無ければ、証明書に束縛していないリフレッシュトークンなので、証明書を読まずに終わります。
- 束縛していれば、リクエストの証明書を読み、次の関数で比べます。

```ts title="apps/hono/src/oidc-provider/features/mtls/binding.ts（抜粋）"
export function validateCertificateBoundRefreshToken(
  boundThumbprint: string | undefined,
  certificate: ClientCertificate | undefined,
): void {
  if (boundThumbprint === undefined) return;
  if (certificate === undefined) {
    throw new MtlsError('invalid_grant', 'The refresh token is bound to a client certificate, but no client certificate was presented');
  }
  if (certificate.x5tS256 !== boundThumbprint) {
    throw new MtlsError('invalid_grant', 'The refresh token is bound to a different client certificate');
  }
}
```

証明書の値を受け取れなかったリクエストと、別の証明書のリクエストを、`invalid_grant` で拒否します。
`invalid_grant` は、この機能のエラー（`MtlsError`）に足したコードです。
上の `tokenEndpointErrorOf()` が、`invalid_request` と同じに 400 の応答に変えます。

確かめるかどうかは、クライアントのいまの登録ではなく、リフレッシュトークンのレコードの `cnf` で決めます。
束縛して発行したリフレッシュトークンは、クライアントが証明書束縛の登録をやめた後も、束縛した証明書を提示したリクエストだけが使えます。
束縛していない古いリフレッシュトークンは、確かめずに通します。

このブロックを置いた位置には、理由が 2 つあります。

グラントを検証するステップより前に置いたのは、拒否したリクエストで、リフレッシュトークンを使用済みにしないためです。
拒否された後も、束縛した証明書を持つクライアントは、同じリフレッシュトークンを使えます。
DPoP の鍵に束縛したリフレッシュトークンを確かめるブロック `[validate-dpop-grant-binding]` も、同じ理由で、グラントの検証より前にあります。

`[bind-client-certificate]` より前に置いたのは、エラーコードのためです。
証明書束縛を登録したクライアントが、束縛したリフレッシュトークンを証明書なしで提示すると、2 つのブロックの両方が拒否します。
`[bind-client-certificate]` は `invalid_request` で、このブロックは `invalid_grant` で拒否します。
ケース 5 で合意した案は、証明書が無いときも `invalid_grant` としているので、このブロックを先にしました。
後に置く並びにすると、証明書が無いリクエストは `invalid_request`、別の証明書のリクエストだけが `invalid_grant` になります。
どちらの並びでも、リクエストは拒否され、リフレッシュトークンは使用済みになりません。

テストは、束縛したリフレッシュトークンを保存しておき、証明書なし、読めない `Client-Cert` ヘッダー、別の証明書の 3 つのリクエストを送ります。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/validate-certificate-grant-binding.test.ts（抜粋）"
    it.each([
      ['without a certificate', {}, NO_CERTIFICATE],
      ['with a Client-Cert header that is not a certificate in a Byte Sequence', { 'Client-Cert': RFC9440_CERTIFICATE }, NO_CERTIFICATE],
      ['with another certificate', withCertificate(OTHER_CERTIFICATE), ANOTHER_CERTIFICATE],
    ])('should reject the refresh %s with an uncacheable invalid_grant, and leave the refresh token unused', async (_name, headers, description) => {
      const { stores, refresh } = await provider({ boundThumbprint: RFC9440_CERTIFICATE_THUMBPRINT });

      const response = await refresh(headers);

      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await answerOf(response)).toEqual([400, { error: 'invalid_grant', error_description: description }]);
      expect((await stores.refreshTokenStore.get('refresh-1'))?.used).toBe(false);
    });
```

このテストのクライアントは、証明書束縛を登録したパブリッククライアントです。
証明書なしのリクエストに `invalid_grant` が返ることが、ブロックの順序の確認にもなっています。

### ディスカバリで、証明書束縛に対応することを知らせる

機能を有効にした OP は、ディスカバリのメタデータに `tls_client_certificate_bound_access_tokens: true` を出します。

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

この方針が足したのは、1 行目のメタデータです。
`token_endpoint_auth_methods_supported` は、後のクライアント認証の対応が足しました。
`mtls_endpoint_aliases` は、[方針 5](../endpoint-aliases/) で扱います。

### Next.js の OP にも同じものを置く

Next.js の OP は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls` の下に、同じファイル名と同じ関数名で持ちます。
`apps/nextjs/src/app/token/route.ts` には、同じ位置に同じ 2 つのブロックを足し、束縛も同じ `certificateTokenBinding ?? dpopTokenBinding` で選びます。

## 検討事項

この方針の下にあるケースは 5 つです。
前の 4 つは、上の `bindClientCertificate()` の分かれ道の一つずつにあたります。
5 つ目は、リフレッシュトークンの束縛と、その確認です。

1. [証明書束縛を登録したクライアントが証明書を提示してトークンを求めたとき](./certificate-bound-access-token-issued/)：3 行をすべて通ったリクエストに、束縛をどう表して返すかです。`cnf` の `x5t#S256`、イントロスペクション、ディスカバリのメタデータは、RFC 8705 が一つに決めていると見立て、相談せずに実装しました。人の確認はまだです。
2. [証明書束縛を登録したクライアントが証明書を提示しなかったとき](./certificate-bound-client-without-certificate/)：`requireClientCertificate()` の拒否です。RFC 8705 は、エラーを返すか束縛していないトークンを発行するかを認可サーバーの裁量としています。`invalid_request` で拒否する案に、実装の前に合意しました。
3. [証明書束縛を登録したクライアントが DPoP proof を送ったとき](./certificate-bound-client-with-dpop-proof/)：`rejectDpopProofOfCertificateBoundClient()` の拒否です。どちらの仕様もこの組み合わせを書いていません。`invalid_request` で拒否する案に、実装の前に合意しました。
4. [証明書束縛を登録していないクライアントが証明書を提示したとき](./certificate-from-client-without-binding-registration/)：最初の行で `undefined` を返す分かれ道です。証明書の提示だけでは束縛しない案に、実装の前に合意しました。
5. [証明書束縛を登録したパブリッククライアントにリフレッシュトークンを発行するとき](./certificate-bound-refresh-token-of-public-client/)：リフレッシュトークンを証明書に束縛するかどうかの検討です。上に引いた RFC 8705 §4 は、束縛を SHOULD としています。束縛し、合わないリクエストを `invalid_grant` で拒否する案に、実装の前に合意しました。合意の後に実装で決めた点（ブロックの順序と、登録が変わった後の扱い）は、人の判断を待っています。

## 合意

人の確認はまだです。
ブロックの位置、束縛の受け渡しの形、エラーの変え方、発行と保存のコードを変えないことは、相談せずに決めました。
相談したのは、ケース 2、3、4、5 で、どれも実装の前に合意しています。
ケース 1 は、仕様どおりと見立てて相談していません。
ケース 5 の、リフレッシュトークンを確かめるブロックの位置と、登録が変わった後も確かめることは、合意の後に、相談せずに決めました。

## 経緯

- PR #305 で、ブロック `[bind-client-certificate]` と束縛の受け渡しを実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 同じ PR の CI で地図の E2E が落ちたので、束縛の受け渡しを、先頭の変数に `??=` で入れる形から、ステップの戻り値を `const` で受け取る形に直した。OP の応答は変えていない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 3 から 7 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 2026-12-12 にケース 5 が案 A で合意されたので、PR #305 で、`bindClientCertificate()` がパブリッククライアントに `refreshTokenCnf` を返すようにし、ブロック `[validate-certificate-grant-binding]` を足した。このページの「リフレッシュトークンは束縛しない」の節を、束縛と確認の 2 つの節に書き直し、コードの抜粋を実装に合わせた。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、リフレッシュトークンの束縛の説明に、それが実装する RFC 8705 §4 の原文を引いた。使用済みのリフレッシュトークンの説明は、仕様の節を名指すのをやめ、失効させるステップを名指すようにした。実装は変えていない。
- 2026-12-12 に、実験的な機能 `wag-draft-02`（PR #304）の入った main を PR #305 に取り込んだ。その機能の 2 つ目のブロックを、main と同じく `[authenticate-client]` のすぐ後に残し、この対応のブロックをその後ろにした。パイプラインの抜粋をいまのファイルに合わせ、並びの理由を書き足し、並びを確かめるテストを足した。この対応のステップのコードは変えていない。
