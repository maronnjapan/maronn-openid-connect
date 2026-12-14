---
title: "パブリッククライアントを受け付けない"
description: 設定 requireConfidentialClients を足し、登録、ディスカバリ、クライアントを認証するエンドポイント、認可エンドポイントが、パブリッククライアントを断る実装。
status: implemented
focus: [discovery, register, authorize, clientAuth]
prs: [305]
---

## このページを読む目的

3 つ目の設定 `requireConfidentialClients` を、コードのどこで読むかを読むページです。
パブリッククライアントは、OP の 4 つの場所に現れます。
登録、ディスカバリ、クライアントを認証するエンドポイント、認可エンドポイントです。
場所によって、パブリッククライアントの見分け方が違います。
その違いと、設定を読む関数の置き場所を、コードで示します。

## 判断してほしいこと

- 設定を読む関数と、`none` という値を、どの機能にも属さない 1 つのファイル（`confidential-clients.ts`）に置き、4 つの場所から読む形でよいか。
- パブリッククライアントを、クライアントを認証するエンドポイントでは「使われた認証方式が `none`」で、認可エンドポイントでは「登録した認証方式に `none` があるか、`clientType` が `public`」で見分ける形でよいか。この形では、`none` とほかの方式の両方を登録したクライアントは、認可エンドポイントでは断られ、ほかの方式で認証したトークンリクエストは断られません。

- 実験的な機能 `wag-draft-02` の Workload Authorization Grant は、クライアントの認証の無いリクエストでも引き換えられ、この設定はそのリクエストに何もしません。設定が断るのは、登録したパブリッククライアントだからです。機密クライアントだけを受ける OP で、このグラントも断るべきか。

パブリッククライアントをどこで、どのエラーで断るかは、「検討事項」のケースで決めています。

## いま見ているところ

図の 4 つの箱を扱います。
「ディスカバリ」、「クライアントを登録する」、「認可リクエストを受け付けるか」の 3 つは、[方針 2](../sender-constrained-access-tokens/) が `response_type` の一覧で扱った箱と同じです。
この方針は、同じ箱の、クライアントの認証方式の側を扱います。
「クライアントを認証できたか」は、[方針 1](../client-assertion-audience/) がクライアントアサーションの `aud` で扱った箱と同じです。
この方針は、その箱の入口に、もう一つの検査を足します。

## 実装

### 設定を OP の設定に足す

```ts title="apps/hono/src/oidc-provider/config.ts（ProviderConfig の抜粋）"
  /**
   * Support only confidential clients, as FAPI 2.0 Security Profile §5.3.2.1
   * requires. A public client is one registered with the
   * token_endpoint_auth_method none (RFC 6749 §2.1). false (the default):
   * public clients are served. true: discovery leaves none out of
   * token_endpoint_auth_methods_supported, dynamic client registration
   * rejects a registration with none (invalid_client_metadata), and a
   * registered public client is rejected with invalid_client at the endpoints
   * that authenticate clients (client-auth.ts) and with unauthorized_client
   * at the authorization endpoint (confidential-clients.ts).
   */
  requireConfidentialClients: boolean;
```

既定は `false` です。

### none という値と、設定を読む関数を、1 つのファイルに置く

パブリッククライアントの認証方式の名前（`none`）と、設定を読む 2 つの関数を、新しいファイルに置きました。

```ts title="apps/hono/src/oidc-provider/confidential-clients.ts"
/** The token_endpoint_auth_method of a public client (RFC 6749 §2.1, OIDC Core 1.0 §9). */
export const PUBLIC_CLIENT_AUTH_METHOD = 'none';

// …

export function acceptedClientAuthMethods<Method extends string>(
  config: Pick<ProviderConfig, 'requireConfidentialClients'>,
  methods: readonly Method[],
): Method[] {
  return config.requireConfidentialClients ? methods.filter((method) => method !== PUBLIC_CLIENT_AUTH_METHOD) : [...methods];
}

// …

export function isPublicClientRejected(
  config: Pick<ProviderConfig, 'requireConfidentialClients'>,
  client: { readonly clientType?: string | undefined; readonly tokenEndpointAuthMethods?: readonly string[] | undefined },
): boolean {
  if (!config.requireConfidentialClients) return false;
  return client.clientType === 'public' || client.tokenEndpointAuthMethods?.includes(PUBLIC_CLIENT_AUTH_METHOD) === true;
}
```

`acceptedClientAuthMethods()` は、認証方式の一覧から、OP が受け付けるものを返します。
設定が `true` のときに `none` を除き、`false` のときは一覧をそのまま返します。
`isPublicClientRejected()` は、登録済みのクライアントが、OP の受け付けないパブリッククライアントかどうかを返します。
認証方式を登録していないクライアントは、既定の `client_secret_basic` のクライアントなので、パブリッククライアントとして扱いません。

このファイルは、どの機能にも属しません。
読む側のディスカバリ、認可エンドポイント、クライアントの認証が、どれも機能に属さないコードだからです。
4 つの場所にそれぞれ設定の分岐を書く形にすると、何をパブリッククライアントと呼ぶかが散らばるので、名前と見分け方をここに集めました。

### ディスカバリと登録は、認証方式の一覧から none を除く

ディスカバリは、`token_endpoint_auth_methods_supported` に出す一覧を、`acceptedClientAuthMethods()` に通します。

```ts title="apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.ts（buildDiscoveryMetadata の抜粋）"
    // `none` は、トークンエンドポイントがパブリッククライアント（`client_secret` を持たないクライアント）を受け付けることを示す（RFC 6749 §2.1、OAuth 2.1 §2.4）。
    // `private_key_jwt` は、クライアントの秘密鍵で署名したクライアントアサーションによる認証である（OIDC Core 1.0 §9、client-auth.ts）。
    // 機密クライアントだけを受ける設定（`requireConfidentialClients`）では、`none` を除く（FAPI 2.0 Security Profile §5.3.2.1）。
    tokenEndpointAuthMethodsSupported: acceptedClientAuthMethods(config, [
      'client_secret_basic',
      'client_secret_post',
      'private_key_jwt',
      'none',
    ]),
```

動的クライアント登録は、登録に受け付ける `token_endpoint_auth_method` の一覧を、同じ関数に通します。
通す前の一覧は、登録の機能の設定 `tokenEndpointAuthMethods` です。

```ts title="apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts（validateRegistrationMetadata の抜粋）"
  const validated = validateClientMetadata(metadata, {
    // 機密クライアントだけを受ける設定（`requireConfidentialClients`）では、`none` の登録を受け付けない（FAPI 2.0 Security Profile §5.3.2.1）。
    tokenEndpointAuthMethods: acceptedClientAuthMethods(providerConfig, config.tokenEndpointAuthMethods),
```

一覧に無い方式の登録は、メタデータの検証が、400 の `invalid_client_metadata` で断ります。
同じ関数を通すので、ディスカバリが出す方式と、登録できる方式が、設定によって食い違うことがありません。

### クライアントを認証するエンドポイントは、使われた方式が none なら断る

登録済みのパブリッククライアントは、登録を断るだけでは止まりません。
設定やデータベースに直接書いたクライアントと、設定を変える前に登録したクライアントが残るからです。
そこで、クライアントを認証する 6 つのエンドポイントが通る関数の最初に、検査を足しました。

```ts title="apps/hono/src/oidc-provider/client-auth.ts（verifyPresentedClientCredential と rejectPublicClient の抜粋）"
export async function verifyPresentedClientCredential(
  deps: VerifyPresentedClientCredentialDependencies,
  client: TokenClientInfo,
  presented: PresentedClientCredentials,
  endpointPath: string,
): Promise<void> {
  // 機密クライアントだけを受ける設定では、パブリッククライアントを受け付けない（FAPI 2.0 Security Profile §5.3.2.1）。
  rejectPublicClient(deps.config, presented);
  // …
}

// …

export function rejectPublicClient(
  config: Pick<ProviderConfig, 'requireConfidentialClients'>,
  presented: Pick<PresentedClientCredentials, 'method'>,
): void {
  if (config.requireConfidentialClients && presented.method === PUBLIC_CLIENT_AUTH_METHOD) {
    throw new TokenError(TokenErrorCode.InvalidClient, 'This authorization server supports confidential clients only');
  }
}
```

ここで見るのは、クライアントの登録ではなく、リクエストで使われた認証方式です。
使われた方式が登録した方式であることは、この関数を呼ぶ前に、core の `validateClientAuthMethod()` が確かめています。
そのため、`none` を使ったクライアントは、`none` を登録したパブリッククライアントです。
6 つのエンドポイントがどれもこの関数を通ることは、[方針 1](../client-assertion-audience/) のコードで示しました。

`rejectPublicClient()` は、クライアントの認証の関数の一部なので、`confidential-clients.ts` ではなく `client-auth.ts` に置きました。
`none` という値だけを、`confidential-clients.ts` から読みます。

### 認可エンドポイントは、登録から見分けて、リダイレクトで断る

認可エンドポイントは、クライアントを認証しません。
使われた認証方式が無いので、クライアントの登録から見分けます。
ここで `isPublicClientRejected()` を呼びます。

```ts title="apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.ts（validateAuthorizationRequestParams の抜粋）"
  // 機密クライアントだけを受ける設定（`requireConfidentialClients`）では、パブリッククライアントの認可リクエストを拒否する（FAPI 2.0 Security Profile §5.3.2.1）。
  // `redirect_uri` は確かめてあるので、エラーはクライアントへリダイレクトで返す（RFC 6749 §4.1.2.1）。
  if (isPublicClientRejected(config, client)) {
    throw new AuthorizationError(
      AuthorizationErrorCode.UnauthorizedClient,
      'This authorization server supports confidential clients only',
      redirectUri,
      state,
    );
  }
```

この検査は、パラメータの検証の最初にあります。
このステップより前に `redirect_uri` を確かめているので、エラーは、リクエストの `state` と一緒に、クライアントへリダイレクトで返ります。
認可エンドポイントで断らない形にすると、パブリッククライアントの利用者は、認証と同意を済ませた後、トークンエンドポイントで初めて失敗します。

2 つの場所の見分け方が違うので、次のことが起きます。
`none` とほかの方式の両方を登録したクライアントは、認可エンドポイントでは断られます。
同じクライアントが、ほかの方式で認証したリクエストは、クライアントを認証するエンドポイントでは断られません。
使われた方式が `none` ではないからです。
これはコードの読みから言えることで、両方を登録したクライアントを確かめるテストは足していません。

### クライアントの認証の無い WAG のリクエストは、この設定の外にある

実験的な機能 `wag-draft-02`（PR #304）は、PR #305 に main を取り込んだときに入りました。
その機能の 1 つ目のブロックは、トークンエンドポイントで、クライアントの認証より前にあり、資格情報を送らない Workload Authorization Grant（WAG）のリクエストに応答します。
`rejectPublicClient()` は、クライアントの認証の中で、使われた方式が `none` のクライアントを断る関数なので、そのリクエストには届きません。
WAG の引き換えの関数も、この設定を読みません。
そのため、設定を `true` にした OP でも、クライアントの認証の無い WAG のリクエストは、Agent のアクセストークンに引き換えられます。

この設定が断るのは、`token_endpoint_auth_method` が `none` の、登録したクライアントです。
WAG のリクエストは、登録したクライアントを名指しません。`client_id` を送っても、OP は読みません。
そこで、この対応では、WAG の扱いを変えていません。
引き換えの関数がこの設定を読まないことは、`apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts` のテストで確かめています。
設定を `true` にした OP のトークンエンドポイントに WAG を送るテストは、ありません。

FAPI 2.0 の 3 つの設定をすべて `true` にした OP では、WAG は、[方針 2](../sender-constrained-access-tokens/) の設定（`requireSenderConstrainedAccessTokens`）が断ります。
WAG のアクセストークンは、束縛の無い `Bearer` だからです。
この設定だけを `true` にした OP で WAG も断るべきかは、決めていません。「判断してほしいこと」に挙げました。

### Next.js にも同じ関数を置く

Next.js の雛形は、同じファイル `apps/nextjs/src/app/_oidc-provider/confidential-clients.ts` を持ち、`rejectPublicClient()` を `apps/nextjs/src/app/_oidc-provider/client-auth.ts` に持ちます。
ディスカバリ、認可リクエストの検証、動的クライアント登録の検証のステップも、Hono と同じ関数を呼びます。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [機密クライアントだけを受ける設定の OP を、パブリッククライアントが使おうとしたとき](./public-client-when-confidential-required/)：上の 4 つの場所の振る舞いです。FAPI 2.0 は機密クライアントだけに対応することを求めますが、パブリッククライアントをどこで、どのエラーで断るかも、登録済みのパブリッククライアントをどう扱うかも決めていません。3 つの案で比べ、実装の前に、登録、ディスカバリ、登録済みのクライアントのリクエストの三か所で断る案で合意しました。

## 合意

人の確認はまだです。
関数の置き場所と、2 通りの見分け方は、相談せずに決めました。
相談したのは、ケース 1 だけです。

## 経緯

- PR #305 で、設定 `requireConfidentialClients`、`confidential-clients.ts`、`rejectPublicClient()` を足した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 4 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 2026-12-12 に、実験的な機能 `wag-draft-02`（PR #304）の入った main を PR #305 に取り込んだ。クライアントの認証の無い WAG のリクエストにはこの設定が効かないことを、「実装」と「判断してほしいこと」に書いた。実装は変えていない。
- PR #313 で、文章の書き方の規則（`skills/japanese-writing`）に合わせて、「1 つの帰結があります」を「次のことが起きます」に言い換えた。実装は変えていない。
