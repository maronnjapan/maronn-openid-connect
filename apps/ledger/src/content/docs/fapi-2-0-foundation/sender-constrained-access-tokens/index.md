---
title: "送信者制約のないアクセストークンを発行しない"
description: 設定 requireSenderConstrainedAccessTokens を足し、トークンエンドポイントが束縛の決まらないリクエストを断り、認可エンドポイントがアクセストークンを返す response_type を断る実装。
status: implemented
focus: [bound, authorize, discovery, register]
prs: [305]
---

## このページを読む目的

[方針 1](../client-assertion-audience/) で認証を通ったトークンリクエストを、発行の前にどこで確かめるかを読むページです。
設定 `requireSenderConstrainedAccessTokens` は、OP の 2 つの場所に効きます。
トークンエンドポイントでは、束縛の決まらなかったリクエストを断ります。
認可エンドポイントでは、アクセストークンを返す `response_type` を断ります。
それぞれをどの関数に置いたかと、その置き場所を選んだ理由を、コードで示します。

## 判断してほしいこと

- 束縛を確かめるステップを、DPoP の機能にも mTLS の機能にも置かず、どの機能にも属さないトークンエンドポイントのステップにした形でよいか。
- そのステップが確かめた束縛を返し、後のステップがその値を使う形でよいか。この形では、束縛を読むグラントを、このステップより前へ並べ替えられません。
- `token` を含む `response_type` を、OP が答える `response_type` の一覧から落とす形でよいか。この形では、動的クライアント登録も、同じ `response_types` の登録を断ります。登録の拒否は、提案には書いていなかった点です。
- 束縛が決まる前に応答する WAG のグラントを、このステップの後ろへ動かさず、WAG の引き換えの関数が同じ設定を読んで断る形でよいか。この形では、WAG の機能のコードが、OP の設定 `requireSenderConstrainedAccessTokens` を読みます。

束縛の無いリクエストと、`token` を含む `response_type` を OP がどう扱うかは、「検討事項」の 2 つのケースで決めています。

## いま見ているところ

図の 4 つの箱を扱います。

1 つ目は、「束縛が決まったか」です。
トークンエンドポイントで、クライアントの認証と、「トークンを束縛する値を決める」の後にあります。
その後に、どのグラントの処理も続きます。
この箱は、この対応で足しました。

残りの 3 つは、「認可リクエストを受け付けるか」、「ディスカバリ」、「クライアントを登録する」です。
この 3 つは、OP が答える `response_type` の一覧を、同じ関数から読みます。
その一覧を設定で絞るので、3 つの箱の振る舞いが一緒に変わります。

## 実装

### 設定を OP の設定に足す

```ts title="apps/hono/src/oidc-provider/config.ts（ProviderConfig の抜粋）"
  /**
   * Issue only sender-constrained access tokens, as FAPI 2.0 Security
   * Profile §5.3.2.1 requires. false (the default): a token request that
   * binds its tokens to nothing gets Bearer tokens. true: the token endpoint
   * rejects a request whose tokens no feature bound to a DPoP key or a client
   * certificate with invalid_request, whatever the grant (the
   * [require-sender-constraint] block of endpoints/token/pipeline.ts; the
   * blocks of the wag-draft-02 feature answer before it with a token that is
   * always a Bearer token, so they refuse their grant themselves), and
   * the authorization endpoint does not answer a response_type that returns
   * an access token (one with token: unsupported_response_type), which
   * discovery and dynamic client registration then leave out too
   * (endpoints/authorize/response-type.ts). An unbound access token issued
   * before the setting was turned on stays usable until it expires. An OP
   * generated without a feature that binds tokens (dpop, mtls) issues no
   * token while this is true.
   */
  requireSenderConstrainedAccessTokens: boolean;
```

既定は `false` です。
設定を、DPoP の機能や mTLS の機能の設定ではなく、OP の設定に置いたのは、どちらの機能を持つ OP にも同じ意味で効かせるためです。

### トークンエンドポイントは、束縛を決めるブロックの後で確かめる

トークンエンドポイントの処理は、`token()` に上から順に並んでいます。
クライアントの認証から、最初のグラントまでを抜き出すと、次のようになります。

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

束縛を決めるブロックは 2 つあります。
mTLS の機能の `[bind-client-certificate]` は、クライアント証明書への束縛（`certificateTokenBinding`）を返します。
その前の `[validate-certificate-grant-binding]` は、束縛を決めるブロックではありません。証明書に束縛したリフレッシュトークンが提示されたときに証明書を確かめるブロックで、[証明書束縛のアクセストークン](../../certificate-bound-access-tokens/bind-access-token/) の対応が後から足しました。
DPoP の機能の `[verify-dpop-proof]` は、DPoP の鍵への束縛（`dpopTokenBinding`）を返します。
どちらも、束縛を決めなかったときは `undefined` を返します。
この 2 つのブロックの中身は、この対応ではなく、それぞれの機能のものです。
mTLS のブロックは、後の対応 [クライアント証明書を受け取り、アクセストークンを証明書に束縛する](../../certificate-bound-access-tokens/) が足しました。

トークンエンドポイントは、2 つの値のうち先に決まったほうを選び（`certificateTokenBinding ?? dpopTokenBinding`）、`requireSenderConstraint()` に渡します。
返ってきた値が `tokenBinding` で、その下のグラントは、どれもこの値でアクセストークンを束縛します。
ブロックは、クライアントの認証の後にあります。
そのため、クライアントの認証に失敗したリクエストには、これまでどおり `invalid_client` を先に返します。

抜粋の 2 つ目にある `[dispatch-authenticated-wag-draft-02]` だけは、束縛が決まる前に応答するグラントです。
実験的な機能 `wag-draft-02` のブロックで、この PR に main を取り込んだときに入りました。
このグラントをどう扱ったかは、下の「束縛が決まる前に応答する WAG のグラントは、同じ設定を自分で読む」に書きます。

### ステップは、断らなければ、受け取った束縛をそのまま返す

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.ts（requireSenderConstraint）"
export function requireSenderConstraint(
  deps: Pick<ProviderDependencies, 'config'>,
  tokenBinding: TokenBinding | undefined,
): TokenBinding | undefined {
  if (deps.config.requireSenderConstrainedAccessTokens && tokenBinding === undefined) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'This authorization server issues only sender-constrained access tokens: send a DPoP proof or use a client certificate',
    );
  }
  return tokenBinding;
}
```

設定が `false` のときは、何も確かめずに、受け取った値を返します。
束縛の無いリクエストでは `undefined` が返り、`Bearer` のトークンを発行します。
設定が `true` で値が `undefined` のときだけ、400 の `invalid_request` を投げます。

このステップを、DPoP の機能にも mTLS の機能にも置かなかったのは、束縛を決める機能が 2 つあるからです。
どちらかの機能に置くと、もう一方の機能だけを持つ OP で、設定が効かなくなります。
どの機能にも属さないステップなので、機能を外して生成した OP にも、このブロックは残ります。
ステップの定義は、並べ替え（CLI の `--flow`）でもこのステップを外せないこと（`removable: false`）と、置ける位置を書いています。

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.ts（meta の抜粋）"
  consumes: ['certificateTokenBinding', 'dpopTokenBinding'],
  optional: ['certificateTokenBinding', 'dpopTokenBinding'],
  produces: ['tokenBinding'],
  // The block does nothing while the setting is off, so there is no reason to
  // leave it out; without it the setting would not hold at the token endpoint.
  removable: false,
  // After every block that decides the binding, before every grant that
  // issues an access token it can bind. The ID-JAG issuance issues no access
  // token, so --flow may move it before this step. The two blocks of
  // wag-draft-02 answer before this step with a token that is always a Bearer
  // token, so the redemption of that feature reads the same setting itself.
  after: ['authenticate-client', 'bind-client-certificate', 'verify-dpop-proof'],
  before: [
    'dispatch-client-credentials',
    'dispatch-id-jag-redemption',
    'dispatch-token-exchange',
    'dispatch-device-code',
    'dispatch-ciba',
    'validate-grant-type',
  ],
```

`produces` が `tokenBinding` なので、束縛を読むグラントは、このステップの後でしか値を受け取れません。
そのため、束縛を読むグラントをこのステップより前に置く並べ替えはできません。
`before` に挙げたのが、そのグラントです。
ID-JAG の発行（`dispatch-id-jag-issuance`）は、アクセストークンを発行しないので、`before` に挙げていません。
定義のコメントは、`--flow` でこのステップの前へ移せると書いていますが、その並べ替えを実際に試してはいません。
既定の並びでは、ID-JAG の発行もこのステップの後にあるので、束縛の無いそのリクエストも断ります。

### 束縛が決まる前に応答する WAG のグラントは、同じ設定を自分で読む

実験的な機能 `wag-draft-02` は、Workload Authorization Grant（WAG）を、その Agent のアクセストークンに引き換えます。
この機能は、この対応と別の PR #304 で main に入り、PR #305 に main を取り込んだときに、トークンエンドポイントにブロックを 2 つ足しました。
1 つ目は、クライアントの認証より前にあり、資格情報を送らないリクエストに応答します。
2 つ目は、上の抜粋にある `[dispatch-authenticated-wag-draft-02]` で、クライアントの認証のすぐ後にあります。
どちらも `[require-sender-constraint]` より前で応答し、発行するアクセストークンは、DPoP や mTLS の機能があっても、いつも束縛の無い `Bearer` です。
この 2 つのブロックの置き場所と、`Bearer` にした理由は、WAG の対応の実装方針 [トークンエンドポイントに、クライアント認証の前と後の WAG のブロックを置く](../../wag-draft-02/token-endpoint-blocks/) と [Agent のアクセストークンを発行する](../../wag-draft-02/issue-access-token/) が決めています。

そのため、main を取り込んだだけでは、設定を `true` にした OP が、このグラントにだけ束縛の無いアクセストークンを発行しました。
ケース 1 で合意した振る舞いは、グラントの種類によらず、束縛の無いトークンリクエストを断ることです。
そこで、WAG の引き換えの関数に、同じ設定を読ませました。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/redemption.ts（redeemPresentedWagDraft02 の抜粋）"
    const presented = readWagDraft02Request(params);
    if (presented === undefined) return undefined;
    const { wagRequest, assertion } = presented;

    const config = deps.config;

    // 送信者制約のあるアクセストークンだけを発行する設定の OP では、WAG を引き換えない（FAPI 2.0 Security Profile §5.3.2.1）。
    // WAG で発行するアクセストークンは、DPoP の鍵にもクライアント証明書にも束縛しない `Bearer` だからである。
    // 設定を決めるのは認可サーバーの管理者なので、対処すべき側は管理者である（draft-02 §7 の SHOULD）。
    if (config.requireSenderConstrainedAccessTokens) {
      throw new WagDraft02Error(
        'invalid_request',
        'administrator',
        'this authorization server issues only sender-constrained access tokens, and the access token of a Workload Authorization Grant is a Bearer token',
      );
    }
```

`redeemPresentedWagDraft02()` は、2 つのブロックのどちらからも呼ばれる関数です。
ここに置いたので、資格情報を送ったリクエストにも、送らないリクエストにも、同じ答えを返します。
検査は、アサーションの `typ` で WAG のリクエストと分かった後、登録の照合と署名の検証より前にあります。
発行できないと分かっているリクエストのために、鍵を取りに行かず、登録の方針も呼びません。
`typ` がほかの値のアサーション（ID-JAG）は、設定が `true` でも、これまでどおり後ろのブロックへ渡します。
そのリクエストの束縛は、`[require-sender-constraint]` が確かめます。

断るときのエラーは、WAG の機能のエラー型 `WagDraft02Error` で投げます。
この型は、`error_description` の先頭に、誰が対処すべきかを書きます。
ここでは、認可サーバーの管理者にしました。
設定を決めるのは管理者で、プラットフォームがアサーションを直しても、このリクエストは通らないからです。
エラーコードは、ケース 1 で合意した `invalid_request` です。
コードのコメントが名指す条文は、ケース 1 の「根拠」に引いてあります。

WAG の 2 つのブロックを `[require-sender-constraint]` の後ろへ動かす形も考えられました。
その形では、1 つ目のブロックをクライアントの認証より後ろへ動かすことになり、クライアントの認証のないリクエストに応答する、という WAG の振る舞いが変わります。
`requireSenderConstraint()` に、WAG のリクエストかどうかを見分けさせる形も考えられました。
その形では、どの機能にも属さないステップが、WAG のアサーションの読み方を知ることになります。
WAG の関数が設定を読む形なら、どちらも起きません。

Next.js の雛形の `apps/nextjs/src/app/_oidc-provider/features/wag-draft-02/redemption.ts` にも、同じ検査を置きました。

### 確かめるだけのステップから、束縛を返すステップに直した

はじめの実装では、このステップは確かめるだけで、値を返していませんでした。
トークンエンドポイントの先頭で `tokenBinding` を宣言し、機能のブロックが `??=` で値を入れていました。

```diff lang="ts" title="apps/hono/src/oidc-provider/endpoints/token/pipeline.ts（PR #305 の中で直した差分の抜粋）"
-  let tokenBinding: TokenBinding | undefined;
   try {
-    tokenBinding ??= await bindClientCertificate(mtlsRequestOf(request), tokenClient);
+    const certificateTokenBinding = await bindClientCertificate(mtlsRequestOf(request), tokenClient);
     const { dpopJkt, dpopTokenBinding } = await verifyDpopTokenRequest(deps, dpopProofOf(request), tokenClient, dpopNonceCheckedAt);
-    tokenBinding ??= dpopTokenBinding;
-    requireSenderConstraint(deps, tokenBinding);
+    const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);
```

この形では、ステップを呼ばない宣言が、地図の上で流れの最初の場面になりました。
その場面から呼び出しの中へ入れず、PR の CI で地図の E2E が落ちました。
そこで、ほかのブロックと同じに、ステップの戻り値を `const` で受け取る形に直しました。
束縛を選ぶ式（`??`）の結果を受け取るステップが要るので、確かめるこのステップが、確かめた値を返すことにしました。
断る条件と応答は変えていません。
束縛を決める側のブロックをどう直したかは、[証明書束縛の対応](../../certificate-bound-access-tokens/) の実装方針にあります。

### 機能を持たない OP では、束縛はいつも undefined になる

DPoP の機能も mTLS の機能も持たない OP では、CLI が 2 つのブロックを取り除きます。
後のコードがまだ読む値は、`undefined` の定数に置き換わります。
どちらの機能も有効にしていないサンプルでは、次のようになっています。

```ts title="samples/express-flyio/src/oidc-provider/endpoints/token/pipeline.ts（CLI が生成したコードの抜粋）"
    const certificateTokenBinding = undefined;

    const dpopTokenBinding = undefined;

    // [require-sender-constraint] 送信者制約のないトークンの発行を断る — FAPI 2.0 Security Profile §5.3.2.1 / RFC 6749 §5.2
    // 発行するトークンを束縛する値（token-binding.ts）は、束縛の方法を持つ機能のブロックのうち、先に決めたものの値である。
    // どのブロックも決めなければ undefined で、Bearer トークンを発行する。
    const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);
```

この OP で設定を `true` にすると、束縛がいつも決まらないので、トークンを発行できません。
設定の説明にも、そう書いています。

### OP が答える response_type の一覧から、token を含むものを落とす

ここからは、同じ設定の、認可エンドポイントの側です。
認可エンドポイントから返すアクセストークンは、DPoP の鍵にもクライアント証明書にも束縛できません。
そこで、設定が `true` のときは、アクセストークンを返す `response_type` に答えないようにしました。

OP が答える `response_type` は、`supportedResponseTypes()` が返します。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/response-type.ts（supportedResponseTypes）"
export function supportedResponseTypes(
  config: Pick<ProviderConfig, 'requireSenderConstrainedAccessTokens'>,
): AuthorizationResponseType[] {
  const answered: AuthorizationResponseType[] = ['code', ...responseTypesOf(features).flatMap((handler) => handler.names)];
  if (!config.requireSenderConstrainedAccessTokens) return answered;
  return answered.filter((responseType) => !responseTypeIncludes(responseType, 'token'));
}
```

一覧は、`code` と、有効な機能（インプリシットフロー、ハイブリッドフロー）が答える `response_type` からなります。
設定が `true` のときは、`token` を含むもの（`id_token token`、`code token`、`code id_token token`）を落とします。
`code`、`id_token`、`code id_token` は残ります。

### 一覧を読む三か所が、同じように断る

この一覧は、三か所が読みます。
1 つ目は、認可リクエストの検証です。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.ts（validateAuthorizationRequestParams の抜粋）"
  // `response_type` が、OP の応答するレスポンスタイプのどれかで、しかもクライアントに登録されていることを確かめる。
  // OP が応答するのは、`code` と、機能が応答するレスポンスタイプ（`response-type.ts` の `supportedResponseTypes()`）である。
  // 送信者制約のないトークンを発行しない設定（`requireSenderConstrainedAccessTokens`）では、`token` を含むレスポンスタイプに応答しない（FAPI 2.0 Security Profile §5.3.2.1）。
  const responseType = validateResponseType(params, client, redirectUri, state, supportedResponseTypes(config));
```

core の `validateResponseType()` は、渡した一覧に無い `response_type` を、`unsupported_response_type` で断ります。
この検証は `redirect_uri` を確かめた後にあるので、エラーはクライアントへリダイレクトで返ります。

2 つ目は、ディスカバリです。

```ts title="apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.ts（buildDiscoveryMetadata の抜粋）"
    // `code` と、機能が扱うレスポンスタイプ（その機能の feature.ts の `authorize.responseTypes`）を並べる。
    // インプリシットフローは `id_token` と `id_token token` を、ハイブリッドフローは `code id_token`、`code token`、`code id_token token` を加える。
    // 送信者制約のないトークンを発行しない設定（`requireSenderConstrainedAccessTokens`）では、`token` を含むレスポンスタイプを除く。
    responseTypesSupported: supportedResponseTypes(config),
```

3 つ目は、動的クライアント登録の、メタデータの検証です。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts（validateRegistrationMetadata の抜粋）"
  const responseTypes = supportedResponseTypes(providerConfig);
  const requestObjectSigningAlgs = registrableRequestObjectSigningAlgs(providerConfig);
  const requestUris = requestUriRegistrationPolicyOf(providerConfig);
  const validated = validateClientMetadata(metadata, {
    // 機密クライアントだけを受ける設定（`requireConfidentialClients`）では、`none` の登録を受け付けない（FAPI 2.0 Security Profile §5.3.2.1）。
    tokenEndpointAuthMethods: acceptedClientAuthMethods(providerConfig, config.tokenEndpointAuthMethods),
    grantTypes: registrableGrantTypes(config.grantTypes, responseTypes),
    responseTypes,
```

登録は、一覧に無い `response_types` を、400 の `invalid_client_metadata` で断ります。
`tokenEndpointAuthMethods` の行は、[方針 3](../confidential-clients/) が足したものです。

認可リクエストの検証に、設定を読む分岐を足す形も考えられました。
その形では、一覧は変わらないので、ディスカバリは `token` を含む `response_type` を出し続け、登録もできてしまいます。
一覧から落とす形なら、三か所が食い違いません。
登録の拒否は、提案には書いていなかった点です。
認可エンドポイントが受け付けない `response_type` を登録できる状態を避けるために、同じ一覧に従わせました。

### UserInfo は変えず、Next.js にも同じものを置く

設定を読むのは、発行の側だけです。
UserInfo エンドポイントは変えていないので、設定を `true` にする前に発行した束縛の無いアクセストークンは、期限が切れるまで使えます。

Next.js の雛形は、同じステップを `apps/nextjs/src/app/_oidc-provider/endpoints/token/steps/require-sender-constraint.ts` に、同じ関数を `apps/nextjs/src/app/_oidc-provider/endpoints/authorize/response-type.ts` に持ちます。
トークンエンドポイントのブロックは、`apps/nextjs/src/app/token/route.ts` に、Hono と同じ並びで置きました。

## 検討事項

この方針の下にあるケースは 2 つです。
1 つ目がトークンエンドポイントの側、2 つ目が認可エンドポイントの側です。

1. [送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき](./unbound-request-when-sender-constraint-required/)：上の `requireSenderConstraint()` の振る舞いです。FAPI 2.0 は送信者制約のあるトークンだけを発行することを求めますが、束縛できないリクエストを断るときのエラーコードも、汎用の OP がこの要求をどう有効にするかも決めていません。3 つの案で比べ、実装の前に、個別の設定にして `invalid_request` で断る案で合意しました。合意の後に main へ入った WAG のグラントにも、同じ振る舞いを当てはめています。当てはめたことは、まだ人が確かめていません。
2. [送信者制約のないトークンを発行しない設定の OP に、認可エンドポイントでアクセストークンを返す response_type が届いたとき](./access-token-response-type-when-sender-constraint-required/)：上の `supportedResponseTypes()` の振る舞いです。ケース 1 の設定が、トークンエンドポイントだけを縛るのか、認可エンドポイントから返すアクセストークンまで縛るのかを 3 つの案で比べ、実装の前に、`token` を含む `response_type` を `unsupported_response_type` で断る案で合意しました。

## 合意

人の確認はまだです。
ステップをどの機能にも置かないこと、ステップが束縛を返す形、`response_type` の一覧から落とす形と、それに伴う登録の拒否は、相談せずに決めました。
相談したのは、2 つのケースだけです。

## 経緯

- PR #305 で、設定 `requireSenderConstrainedAccessTokens`、ステップ `[require-sender-constraint]`、`supportedResponseTypes()` の絞り込みを足した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 同じ PR の CI で地図の E2E が落ちたので、ステップが確かめた束縛を返す形に直した。断る条件と応答は変えていない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 2 と 3 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 2026-12-12 に、証明書束縛のアクセストークンの対応が、トークンエンドポイントにブロック `[validate-certificate-grant-binding]` を足した。このページのパイプラインの抜粋を、いまのファイルに合わせた。この方針のステップと設定は変えていない。
- 2026-12-12 に、実験的な機能 `wag-draft-02`（PR #304）が入った main を PR #305 に取り込んだ。その機能の 2 つのブロックは `[require-sender-constraint]` より前で `Bearer` のトークンを発行するので、`redeemPresentedWagDraft02()` に同じ設定を読ませ、設定が `true` の OP では WAG を 400 の `invalid_request` で断るようにした。設定とステップの抜粋を、いまのファイルに合わせた。
