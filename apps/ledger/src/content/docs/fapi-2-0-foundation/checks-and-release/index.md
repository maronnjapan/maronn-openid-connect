---
title: "FAPI 2.0 のプランとサンプルで確かめ、ドキュメントを揃える"
description: 3 つの設定を、どのテストと適合性テストのプランで確かめるか、プランを動かすサンプルをどう起動するか、まだ確かめていない範囲と、ドキュメントとリリースの出し方。
status: implemented
focus: [discovery, register, authorize, clientAuth, bound]
prs: [305]
---

## このページを読む目的

[方針 1](../client-assertion-audience/)、[方針 2](../sender-constrained-access-tokens/)、[方針 3](../confidential-clients/) が足した 3 つの設定を、どの検査がどこまで確かめているかを読むページです。
3 つの設定をまとめて有効にした OP を、OIDF Conformance Suite の FAPI 2.0 のプランで確かめられるように、適合性テストとサンプルを変えました。
そのプランは、この実装ではまだ実行していません。
確かめた範囲と、確かめていない範囲を、ここに分けて書きました。

## 判断してほしいこと

- 人の返事「フロントも DPOP を出して使うようにして、」（返事はここで途切れていました）を、`samples/hono-cloudflare` を `--enable dpop` で生成して FAPI 2.0 のプランに使う、と読んで進めました。この読みで合っているか。この読みは人に確かめられていないので、合意として記録していません。2026-12-12 に、会話でこの読みを尋ねました。その人は、この話をよく覚えていないと言い、先にリフレッシュトークンの束縛だけを進めるよう求めました。読みは、確かめられないままです。
- FAPI 2.0 のプランを、この実装ではまだ Suite で実行していません。実行する前に、この対応を実装済みとしておいてよいか。最初の実行で確かめることは、下の「プランは、この実装ではまだ Suite で実行していない」に挙げました。
- OP の前の TLS 終端の、TLS 1.2 の暗号スイートを 4 つに絞りました。この変更は、FAPI 2.0 のプランのほかの、8 つのプランの実行にも掛かります。絞った後に、その 8 つのプランを実行して確かめてはいません。これでよいか。
- プランのクライアントに `dpop_bound_access_tokens` を登録しない形でよいか。束縛の無いトークンリクエストを、クライアントの登録ではなく、OP の設定が断ることを検査させるためです。
- OP は、PAR の `request_uri` を、認可エンドポイントで最初に受け取ったときに使用済みにします。プランのモジュールの 1 つが、このために警告になる見込みです。この振る舞いを、この対応で変えないことでよいか。

## いま見ているところ

この方針は、図の 1 か所ではなく、方針 1 から 3 が変えた 5 つの箱をまとめて確かめます。
Hono のテストは、5 つの箱のすべてで、入力と出力を見ています。
Next.js のテストは、「クライアントを登録する」を除く 4 つの箱で、同じことを確かめます。
FAPI 2.0 のプランは、静的に登録した機密クライアントで OP を使います。
そのため、プランは「クライアントを登録する」を通らず、パブリッククライアントの拒否も検査しません。
登録を確かめているのは Hono のテストだけで、パブリッククライアントの拒否を確かめているのは Hono と Next.js のテストだけです。

## 実装

### 3 つの設定は、Hono と Next.js のテストで確かめる

設定ごとのテストは、設定を読む関数とステップの隣に足しました。
どのテストがどの振る舞いを支えるかは、それぞれのケースの先頭の `tests` 欄と「確かめ方」に書いています。
ここでは、方針 2 のステップのテストを一つ示します。
設定を `true` にした OP（`REQUIRED`）に、DPoP proof もクライアント証明書も無い認可コードのリクエストを送ります。

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts（抜粋）"
it('should reject a token request that binds its tokens to nothing as invalid_request, and leave the code unused', async () => {
  const { stores, exchangeCode } = await provider(REQUIRED);

  const response = await exchangeCode();

  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await answerOf(response)).toEqual([400, UNBOUND]);
  expect((await stores.authCodeStore.get('code-1'))?.used).toBe(false);
});
```

`UNBOUND` は、`invalid_request` と説明文を持つ、期待するレスポンスのボディです。
テストは、400 で断ることに加えて、認可コードが使用済みになっていないことも見ています。
検査が、束縛を受け取るどのグラントよりも前にあるので、断ったリクエストは、認可コードを使用済みにする処理に届きません。

同じファイルに、実験的な機能 `wag-draft-02` の Workload Authorization Grant（WAG）のテストを足しました。
WAG のブロックは、この検査より前で、束縛の無い `Bearer` のトークンを発行します。
そのグラントの引き換えが同じ設定を読んで断ることを、資格情報を送らないリクエスト、資格情報を送ったリクエスト、DPoP proof を付けたリクエストで確かめています。
設定が `false` のときに、これまでどおり WAG を引き換えることも確かめています。
引き換えの関数のテスト（`apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts`）と、Next.js のルートのテスト（`apps/nextjs/src/app/token/route.test.ts`）にも、同じ拒否のテストがあります。
起動した OP に HTTP で WAG を送っての確認は、していません。

テストは、関数やステップを 1 つずつ確かめます。
3 つの設定をまとめて有効にした OP が、FAPI 2.0 のクライアントから見てどう動くかは、次のプランで確かめます。

### 適合性テストに FAPI 2.0 のプランを足す

tests/conformance のハーネスに、プラン `fapi2` を足しました。
Suite の FAPI 2.0 Security Profile のプランを、クライアント認証が `private_key_jwt`、送信者制約が DPoP の組み合わせで実行します。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
export const FAPI2_OP_TEST_PLAN =
  'fapi2-security-profile-final-test-plan[openid=openid_connect][client_auth_type=private_key_jwt][sender_constrain=dpop][fapi_profile=plain_fapi]';

// …

  [
    'fapi2',
    {
      name: 'fapi2',
      displayName: 'FAPI 2.0 Security Profile OP (private_key_jwt + DPoP)',
      testPlan: FAPI2_OP_TEST_PLAN,
      modules: FAPI2_OP_MODULES,
      manualReviewModules: FAPI2_OP_MANUAL_REVIEW_MODULES,
      // The suite skips these: the OP publishes no mtls_endpoint_aliases
      // token endpoint, and the client keys are not RSA keys (the module signs
      // a client assertion with RS256 instead of PS256).
      expectedSkips: [
        'fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint',
        'fapi2-security-profile-final-ensure-signed-client-assertion-with-RS256-fails',
      ],
      defaultAlias: 'maronn-fapi2-op',
      clients: FAPI2_OP_CLIENTS,
      sampleApps: ['hono-cloudflare'],
      // The resource the modules call with the access token: the UserInfo
      // endpoint, which verifies the DPoP proof of a DPoP-bound token.
      resourcePath: '/userinfo',
      // fapi2-security-profile-final-user-rejects-authentication: the user
      // signs in and denies the consent. It is the other development user,
      // who has not approved the clients before: the OP asks a user who
      // already consented (testuser, in the modules before this one) nothing.
      denyConsentModules: ['fapi2-security-profile-final-user-rejects-authentication'],
    },
  ],
```

プランは、`pnpm run conformance:fapi2-op` で実行します。
設定を作るこのスクリプトのテスト（`tests/conformance/scripts/create-op-config.test.mjs`）にも、プランの文字列、モジュールの選び方、実行のスクリプトが渡す値を確かめるテストを足しました。

この組み合わせに当たるモジュールは 53 です。
モジュールの一覧と下の分類は、プランを実行した結果ではなく、Suite のソースを読んで決めたものです。

- 自動で実行するものが 46。
- Suite がスキップするものが 2。上の `expectedSkips` の 2 つです。
- スクリーンショットの提出が要るものが 4。OP がリダイレクトせずにエラーの画面を出すモジュールです。
- 人がログインの画面で待つものが 1。同じ `request_uri` で認可エンドポイントを 2 回開き、1 回目ではログインせず、2 回目でログインするモジュール（`fapi2-security-profile-final-par-ensure-reused-request-uri-prior-to-auth-completion-succeeds`）です。

最後のモジュールは、警告になる見込みです。
OP は、PAR の `request_uri` を、認可エンドポイントで最初に受け取ったときに使用済みにするので、2 回目はエラーの画面になります。
認可コードのフローの要件を定める FAPI 2.0 Security Profile §5.3.2.2 は、注 3 で、この確認の時点について次のように勧めています。

> **NOTE 3**: It is recommended that authorization servers that enforce one-time
> use of `request_uri` values ensure the enforcement takes place at
> the point of authorization, not at the point of loading an authorization page.
> This prevents user software that preloads urls from invalidating the
> `request_uri`.
>
> — FAPI 2.0 Security Profile §5.3.2.2

`request_uri` を一度だけ使えるようにする認可サーバーは、その確認を、認可のページを読み込む時点ではなく、認可の時点で行うことが勧められています。
OP はページを読み込む時点で使用済みにするので、この勧めに沿っていません。
この振る舞いは、この対応では変えていません。

プランの手順と、モジュールごとの分類の表は、`tests/conformance/README.md` の「FAPI 2.0 Security Profile OP」に書きました。

### プランのクライアントには dpop_bound_access_tokens を登録しない

プランは、静的に登録した 2 つのクライアントを使います。
どちらも `private_key_jwt` で認証する機密クライアントです。

```js title="tests/conformance/scripts/create-op-config.mjs（抜粋）"
/**
 * The static clients of the FAPI 2.0 plan: confidential clients of the
 * Authorization Code Flow that authenticate with private_key_jwt (signingKey
 * is the index of their key in FAPI2_CLIENT_PRIVATE_JWKS) and get ID Tokens
 * signed with ES256. client2 is the client the plan checks the binding of
 * codes, request_uris and refresh tokens against.
 *
 * dpop_bound_access_tokens is not registered, so the run checks the setting
 * of the OP rather than the registration of a client: the OP of the run
 * issues only sender-constrained access tokens
 * (requireSenderConstrainedAccessTokens) and answers a token request without
 * a DPoP proof with invalid_request.
 * fapi2-security-profile-final-ensure-holder-of-key-required accepts
 * invalid_request, invalid_grant and invalid_dpop_proof (each with 400), so
 * a client that registered dpop_bound_access_tokens, which gets
 * invalid_dpop_proof, would pass it too.
 */
const FAPI2_OP_CLIENTS = [
  {
    configKey: 'client',
    clientId: 'oidf-fapi2-client',
    ...CODE_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'private_key_jwt',
    signingKey: 0,
  },
  {
    configKey: 'client2',
    clientId: 'oidf-fapi2-client-2',
    ...CODE_FLOW_CLIENT,
    tokenEndpointAuthMethod: 'private_key_jwt',
    signingKey: 1,
  },
];
```

クライアントに `dpop_bound_access_tokens` を登録すると、DPoP proof の無いトークンリクエストは、設定が無くても、DPoP の機能が `invalid_dpop_proof` で断ります。
モジュール `fapi2-security-profile-final-ensure-holder-of-key-required` は、そのエラーも受け付けます。
2026-12-06 に、設定の無い main と同じコードでプランを 1 回実行したときは、クライアントをそう登録していたので、このモジュールは設定が無くても通りました。
登録しない形にすると、同じモジュールが、方針 2 の設定 `requireSenderConstrainedAccessTokens` の拒否を検査するようになります。

### サンプルを FAPI 2.0 の設定で起動する

プランを動かす OP は、`samples/hono-cloudflare` です。
プランは PAR と DPoP を使うので、サンプルを生成するコマンドに `--enable dpop` を足し、生成し直しました。

```diff lang="json" title="samples/hono-cloudflare/package.json（PR #305 の差分の抜粋）"
-    "generate": "maronn-oidc generate hono --enable par --enable token-exchange --enable jarm --enable device-authorization-grant --enable id-jag --enable ciba --enable jwt-introspection-response --enable rp-initiated-logout --enable dynamic-client-registration --db sql --output ./src/oidc-provider --force",
+    "generate": "maronn-oidc generate hono --enable par --enable dpop --enable token-exchange --enable jarm --enable device-authorization-grant --enable id-jag --enable ciba --enable jwt-introspection-response --enable rp-initiated-logout --enable dynamic-client-registration --db sql --output ./src/oidc-provider --force",
```

人の返事「フロントも DPOP を出して使うようにして、」（返事はここで途切れていました）を、このサンプルを `--enable dpop` で生成して FAPI 2.0 のプランに使う、と読んで進めました。
この読みは、人にまだ確かめていません。

サンプルは、環境変数 `OIDC_FAPI2_SECURITY_PROFILE` が `1` のときだけ、FAPI 2.0 の認可サーバーとして起動します。

```ts title="samples/hono-cloudflare/src/app.ts（抜粋）"
const fapi2SecurityProfile = bindings.OIDC_FAPI2_SECURITY_PROFILE === '1';
if (fapi2SecurityProfile) {
  parConfig.requirePushedAuthorizationRequests = true;
}
const fapi2SecurityProfileConfig = fapi2SecurityProfile
  ? {
      requireIssuerAsClientAssertionAudience: true,
      requireSenderConstrainedAccessTokens: true,
      requireConfidentialClients: true,
      refreshTokenRotationEnabled: false,
    }
  : {};

// …

const signingKeys: Array<Promise<SigningKey>> = [
  generateSigningKey(signingKeyId),
  ...(fapi2SecurityProfile ? [generateEs256SigningKey(`${signingKeyId}-es256`)] : []),
];

// …

applyOidc(app, {
  config: {
    issuer,
    accessTokenExpiresIn: 3600,
    idTokenExpiresIn: 3600,
    refreshTokenAbsoluteLifetime: 7776000,
    accessTokenFormat: 'jwt',
    authorizationCodeTtl: fapi2SecurityProfile ? 60 : 300,
    allowNonPkceAuthorizationCodeFlow:
      bindings.OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW === '1',
    allowUnsignedRequestObject:
      bindings.OIDC_ALLOW_UNSIGNED_REQUEST_OBJECT === '1',
    ...clientJwksUri,
    ...requestUri,
    ...fapi2SecurityProfileConfig,
  },
  // …
});
```

環境変数一つで、次のものをまとめて有効にします。

- 方針 1 から 3 の 3 つの設定。
- PAR を通した認可リクエストだけを受け付けること（`requirePushedAuthorizationRequests`）。
- 60 秒の認可コード。
- ID トークンに署名する ES256 の鍵。RS256 の鍵の隣に足します。
- リフレッシュトークンのローテーションなし（`refreshTokenRotationEnabled: false`）。この対応では、ローテーションに猶予を作らないことにしたので、プランはローテーションなしで実行します。

環境変数を設定しないときは、サンプルの動きは変わりません。
ほかのプラン、E2E、通常の起動は、この環境変数を設定しないので、これまでと同じ設定のサンプルを使います。

実行のスクリプトは、プランが `fapi2` のときだけ、この環境変数を `1` にします。

```bash title="tests/conformance/scripts/run-op.sh（抜粋）"
DEFAULT_ALLOW_UNSIGNED_REQUEST_OBJECT=1
DEFAULT_FAPI2_SECURITY_PROFILE=0

case "${PLAN}" in
# …
  fapi2)
    # The FAPI 2.0 Security Profile plan: every code is exchanged with PKCE,
    # no Request Object is sent, and the sample runs with the settings of the
    # profile (OIDC_FAPI2_SECURITY_PROFILE of samples/hono-cloudflare; README).
    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0
    DEFAULT_ALLOW_UNSIGNED_REQUEST_OBJECT=0
    DEFAULT_FAPI2_SECURITY_PROFILE=1
    ;;
# …
esac

# …
export OIDC_FAPI2_SECURITY_PROFILE="${OIDC_FAPI2_SECURITY_PROFILE:-${DEFAULT_FAPI2_SECURITY_PROFILE}}"
```

このプランを動かせるサンプルは、`hono-cloudflare` だけです。
上の `sampleApps` に無いサンプルを選ぶと、設定を作るスクリプトがエラーにします。

### TLS 終端の TLS 1.2 の暗号スイートを 4 つに絞る

モジュール `fapi2-security-profile-final-ensure-holder-of-key-required` は、OP のエンドポイントに TLS 1.2 で接続し、BCP 195 が勧める暗号スイートのほかを受け付けると失敗にします。
そこで、適合性テストで OP の前に置く TLS 終端の設定に、暗号スイートの指定を足しました。

```nginx title="tests/conformance/nginx/op-tls.conf（抜粋）"
    ssl_protocols TLSv1.2 TLSv1.3;
    # FAPI 2.0 Security Profile §5.2.2: with TLS 1.2, only the cipher suites
    # BCP 195 (RFC 9325 §4.2) recommends. The FAPI 2.0 plan connects with each
    # of the others and fails the run when the proxy accepts one
    # (fapi2-security-profile-final-ensure-holder-of-key-required). The clients
    # of the other plans support these four.
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers on;
```

この TLS 終端は、どのプランの実行でも同じものを使います。
そのため、この変更は、FAPI 2.0 のプランのほかの、8 つのプランの実行にも掛かります。
コードのコメントは、ほかのプランのクライアントもこの 4 つに対応していると書いています。
ただし、絞った後に、その 8 つのプランを実行して確かめてはいません。

### ワークフローにプランを足す

手動の実行で `fapi2` を選べるようにし、`run-conformance` のラベルを付けた PR でも、ほかのプランと並べて実行するようにしました。

```diff lang="yaml" title=".github/workflows/conformance.yml（PR #305 の差分の抜粋）"
-        plan: ${{ fromJSON(github.event_name == 'workflow_dispatch' && format('["{0}"]', inputs.plan) || '["basic","implicit","hybrid","dynamic","config","formpost-basic","formpost-implicit","formpost-hybrid"]') }}
+        plan: ${{ fromJSON(github.event_name == 'workflow_dispatch' && format('["{0}"]', inputs.plan) || '["basic","implicit","hybrid","dynamic","config","formpost-basic","formpost-implicit","formpost-hybrid","fapi2"]') }}
```

### プランは、この実装ではまだ Suite で実行していない

**このプランは、この実装ではまだ Suite で実行していません。**
作業した環境で Docker が動かず、Suite を起動できなかったためです。

代わりに確かめたのは、次の 2 つです。

- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` に HTTP でリクエストを送り、PAR、`private_key_jwt`、DPoP の一連の流れと、3 つの設定の拒否を確かめました。設定ごとに何を送って何が返ったかは、それぞれのケースの「確かめ方」に書いています。
- 2026-12-06 に、設定の無い main と同じコードの OP に、同じ組み合わせのプランを 1 回実行しています。53 のモジュールのうち 43 が通り、OP の振る舞いで落ちたのは `fapi2-security-profile-final-ensure-invalid-client-assertions-fail` だけでした。方針 1 の設定が、この失敗に対応します。

最初の CI の実行で確かめることは、`tests/conformance/README.md` の「FAPI 2.0 Security Profile OP」の節に書きました。
この対応のときに挙げたのは、次の 3 つです。

- 53 のモジュールの分類が、実行の結果と合うこと。
- `fapi2-security-profile-final-test-claims-parameter-identity-claims` の WARNING が `CheckForUnexpectedClaimsInIdToken` の 1 つだけで、Suite が知らないクレームとして挙げるのが `sid` だけであること。
- 暗号スイートを絞った TLS 終端で、ほかの 8 つのプランがこれまでどおり通ること。

2 つ目は、この対応では、`testuser` のクレームで警告を出さないことを確かめる、としていました。
後の対応 [ログアウトの4つの認定プロファイルに対応する](../../logout-profiles/) は、サンプル `samples/hono-cloudflare` を、Front-Channel Logout と Back-Channel Logout の機能を有効にして生成し直しました。
そのため、このサンプルがブラウザのセッションで発行する ID Token には、`sid` が入ります。
Suite は `sid` を知らないクレームとして扱うので、このモジュールは `CheckForUnexpectedClaimsInIdToken` で WARNING を出します。
その対応で、`tests/conformance/scripts/create-op-config.mjs` は、FAPI 2.0 のプランの実行がこの WARNING を予期するように、`expected-failures.json` を書くようになりました。
`scripts/run-suite-runner.sh` は、そのファイルを `run-test-plan.py` の `--expected-failures-file` に渡します。
`tests/conformance/README.md` の FAPI 2.0 Security Profile OP の節も、その対応で上の 2 つ目の形に書き換えました。

その対応の PR で、2026-12-15 に、ログアウトの機能を有効にした `samples/hono-cloudflare` に、このプランを手元で 1 回実行しました。
Docker Hub の image を取得できない環境だったので、`run-op.sh` と `docker-compose.yml` は使わず、Suite のサーバーと nginx をコンテナで、MongoDB、OP、runner をホストで動かしました。
`CONFORMANCE_SKIP_MANUAL_REVIEW=1` で manual review の 5 つを除いた 48 のモジュールの結果は、PASSED が 44、想定どおりの SKIPPED が 2、WARNING が 1、FAILED が 1 でした。
モジュールの分類（自動 46、想定どおりの SKIPPED 2）は、実行の結果と合いました。

- WARNING は `fapi2-security-profile-final-test-claims-parameter-identity-claims` の `CheckForUnexpectedClaimsInIdToken` の 1 つだけで、Suite が知らないクレームとして挙げたのは `sid` だけでした。`run-test-plan.py` は、これを予期した WARNING として扱いました。
- FAILED は `fapi2-security-profile-final-ensure-other-scope-order-succeeds` で、`scope` の値の並びを逆にする Suite の手順（`ReverseScopeOrderInAuthorizationEndpointRequest`）が、OP に要求を送る前に失敗しました。このモジュールは 2 つ以上の scope を求めますが、`create-op-config.mjs` が Suite のクライアントに設定する `scope` は `openid` だけだからです。OP の振る舞いによる失敗ではありません。この設定はログアウトの対応の前からあり、ログアウトの対応では変えていません。

この FAILED があるので、`run-test-plan.py` は 0 以外で終わります。
Suite のクライアントの `scope` を直すかは、まだ決めていません。
CI での実行と、暗号スイートを絞った TLS 終端でほかの 8 つのプランが通るかは、まだ確かめていません。

### サンプルを生成し直し、ドキュメントと変更メモを揃える

設定を足すと、CLI が生成するコードが変わります。
4 つのサンプルを CLI で生成し直しました。
`samples/hono-cloudflare` は `--enable dpop` を足したので、`features/dpop/` が増えています。

3 つの設定の使い方は、ライブラリのドキュメント（`docs/library-document/src/content/docs/guides/fapi-2-0.md`）と、CLI の README（`packages/cli/README.md`）に書きました。
ドキュメントにも、3 つの設定を入れた実装でプランを実行していないことを書いています。
関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にあります。

changeset は、cli の minor です。
生成する OP に、3 つの設定を加えたことを書いています。

```md title=".changeset/cli-fapi-2-0-settings-and-mtls.md（先頭）"
---
'@maronn-openid-connect/cli': minor
---
```

この changeset は、同じ PR の mTLS の対応と共有しています。
この対応は core を変えていないので、この対応の分の changeset は、これだけです。

## 検討事項

この方針の下にケースはありません。
テスト、プラン、サンプルは、方針 1 から 3 のケースが決めた振る舞いを確かめるだけで、OP の振る舞いを新しく決めないからです。
PAR の `request_uri` を使用済みにする時点は、OP の振る舞いですが、この対応では変えていないので、ケースにしていません。
確かめていない範囲や、プランの組み方に気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
このページに書いたことは、どれも合意として記録していません。
プランを動かす OP については、人の返事「フロントも DPOP を出して使うようにして、」（返事はここで途切れていました）を受けて、`samples/hono-cloudflare` を `--enable dpop` で生成して FAPI 2.0 のプランに使う、と読んで進めました。
2026-12-12 に会話で尋ねましたが、その人は、この話をよく覚えていないと言いました。
読みは確かめられないままなので、合意にはしていません。

## 経緯

- PR #305 で、適合性テストに FAPI 2.0 のプランを足し、`samples/hono-cloudflare` を FAPI 2.0 の設定で起動できるようにし、4 つのサンプルを生成し直し、ドキュメント、変更メモ、changeset を足した。プランは、まだ Suite で実行していない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 5 から 7 と「実装」から、このページを書き起こした。実装は変えていない。
- 2026-12-12 に、会話で、サンプルを DPoP で生成してプランに使うという読みを尋ねた。その人は、この話をよく覚えていないと言い、先にリフレッシュトークンの束縛だけを進めるよう求めた。読みは確かめられないままで、合意として記録していない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、`request_uri` を使用済みにする時点の説明に、FAPI 2.0 Security Profile §5.3.2.2 の注 3 の原文を引いた。実装は変えていない。
- 2026-12-12 に、実験的な機能 `wag-draft-02`（PR #304）の入った main を PR #305 に取り込み、設定 `requireSenderConstrainedAccessTokens` が `true` の OP では WAG を断るようにした。そのテストを、`require-sender-constraint.test.ts`、`redemption.test.ts`、Next.js の `token/route.test.ts` に足した。FAPI 2.0 のプランとサンプルの起動の手順は変えていない。
- 後の対応 [ログアウトの4つの認定プロファイルに対応する](../../logout-profiles/) の PR #320 で、サンプル `hono-cloudflare` の ID Token に `sid` が入るようになったので、`fapi2-security-profile-final-test-claims-parameter-identity-claims` で確かめることを、警告を出さないことから、`sid` の WARNING だけを出すことに書き換えた。FAPI 2.0 のプランの実行は、その WARNING を予期するようになった。
- 後の対応 [ログアウトの4つの認定プロファイルに対応する](../../logout-profiles/) の PR #320 で、2026-12-15 に、このプランを手元で 1 回実行した結果を書き足した。`sid` の WARNING は予期したとおりに扱われ、Suite のクライアントの `scope` が `openid` だけなので `fapi2-security-profile-final-ensure-other-scope-order-succeeds` が落ちた。
