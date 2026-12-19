---
title: "クライアントアサーションの aud を issuer の文字列に限る"
description: 設定 requireIssuerAsClientAssertionAudience を足し、クライアントアサーションを検証する関数が、aud に受け付ける値を issuer の文字列だけに絞る実装。
status: implemented
focus: [clientAuth]
prs: [305]
---

## このページを読む目的

[対応のページ](../) が挙げた 3 つの設定のうち、最初の `requireIssuerAsClientAssertionAudience` を、コードのどこで読み、何を変えるのかを読むページです。
変えたのは、クライアントアサーションを検証する 1 つの関数と、そこから呼ぶ 2 つの小さな関数だけです。
core を変えずに済ませた理由も、コードで示します。

## 判断してほしいこと

- core を変えず、配列の `aud` を断る検査を、生成するコードの側（`requireStringAudienceWhenIssuerOnly()`）に置いた形でよいか。
- 設定を読む場所を、アサーションを検証する 1 つの関数（`verifyPrivateKeyJwtAssertion()`）にまとめ、エンドポイントごとには分けなかった形でよいか。

`aud` が issuer の文字列でないアサーションを OP がどう扱うかは、「検討事項」のケースで決めています。

## いま見ているところ

図の「クライアントを認証できたか」です。
この箱では、クライアントを認証する 6 つのエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）のステップが、同じ順で動きます。
まず、core の `extractClientCredentials()` でリクエストの認証情報を読み、クライアントを引き、使われた認証方式がクライアントの登録した方式であることを確かめます。
その後で、提示された認証情報そのものを確かめる関数 `verifyPresentedClientCredential()` を呼びます。

この方針が扱うのは、その関数の中の、`private_key_jwt` のクライアントアサーションを検証する枝です。
同じ箱のもう一つの検査（パブリッククライアントを断る）は、[方針 3](../confidential-clients/) が扱います。
認証を通ったトークンリクエストがその先でどう確かめられるかは、[方針 2](../sender-constrained-access-tokens/) が扱います。

## 実装

### 設定を OP の設定に足す

設定は、機能の設定ではなく、OP の設定（`ProviderConfig`）に足しました。
クライアントアサーションの検証は、どの機能にも属さない共有のファイル（`client-auth.ts`）にあるからです。

```ts title="apps/hono/src/oidc-provider/config.ts（ProviderConfig の抜粋）"
  /**
   * Accept only the issuer identifier, as a string, as the aud of a client
   * assertion (private_key_jwt), as FAPI 2.0 Security Profile §5.3.2.1
   * requires. false (the default): the aud may be a string or an array, and
   * is accepted when it names the URL of the endpoint called (or its alias
   * for clients of mutual TLS) or the issuer (OIDC Core 1.0 §9, RFC 7523 §3).
   * true: only the string equal to the issuer is accepted; the URL of an
   * endpoint and any array, even one of the issuer alone, are rejected with
   * invalid_client. It holds at every endpoint that verifies a client
   * assertion (client-auth.ts).
   */
  requireIssuerAsClientAssertionAudience: boolean;
```

既定は `false` です。
この対応が足した 3 つの設定は、既定の値を同じ場所に並べています。

```ts title="apps/hono/src/oidc-provider/config.ts（baseProviderConfig の抜粋）"
  // FAPI 2.0 Security Profile §5.3.2.1: off unless the OP is set up for the profile.
  requireIssuerAsClientAssertionAudience: false,
  requireSenderConstrainedAccessTokens: false,
  requireConfidentialClients: false,
```

### 6 つのエンドポイントは、同じ関数でアサーションを検証する

クライアント認証のステップは、エンドポイントごとにあります。
どのステップも、最後に `verifyPresentedClientCredential()` を、自分のエンドポイントのパスと一緒に呼びます。
トークンエンドポイントのステップでは、次の行です。

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.ts（authenticateTokenClient の抜粋）"
  // 使われた認証方式が、クライアントの登録した方式のどれかであることを確かめる（OIDC Core 1.0 §9）。
  // 認証方式のダウングレードや、パブリッククライアントとの取り違えを防ぐ。
  validateClientAuthMethod(tokenClient, presentedCredentials);

  // `client_secret` を定数時間で比較するか、`private_key_jwt` のクライアントアサーションを検証する（OAuth 2.1 §7.4.1、OIDC Core 1.0 §9）。
  await verifyPresentedClientCredential(deps, tokenClient, presentedCredentials, '/token');
```

`verifyPresentedClientCredential()` は、使われた方式が `private_key_jwt` のときに、アサーションを検証する関数へ進みます。

```ts title="apps/hono/src/oidc-provider/client-auth.ts（verifyPresentedClientCredential）"
export async function verifyPresentedClientCredential(
  deps: VerifyPresentedClientCredentialDependencies,
  client: TokenClientInfo,
  presented: PresentedClientCredentials,
  endpointPath: string,
): Promise<void> {
  // 機密クライアントだけを受ける設定では、パブリッククライアントを受け付けない（FAPI 2.0 Security Profile §5.3.2.1）。
  rejectPublicClient(deps.config, presented);
  if (presented.method === 'private_key_jwt') {
    await verifyPrivateKeyJwtAssertion(deps, client, presented.clientAssertion ?? '', endpointPath);
    return;
  }
  // 証明書で認証したクライアントの証明書は、呼び出し側が照合を済ませている（RFC 8705 §2）。
  if (isMutualTlsClientAuthMethod(presented.method)) return;
  // `client_secret` を定数時間で比較する（OAuth 2.1 §7.4.1）。
  await verifyClientSecret(client, presented.clientSecret);
}
```

ほかの 5 つのエンドポイント（PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）のステップも、この関数を呼びます。
そのため、設定を読む場所をこの先の 1 つの関数に置けば、6 つのエンドポイントに同じように効きます。
最初の行の `rejectPublicClient()` は、[方針 3](../confidential-clients/) で足した検査です。

### アサーションを検証する関数が、aud の検査の前に設定を読む

`verifyPrivateKeyJwtAssertion()` は、core の関数を順に呼んで、アサーションを検証します。
`aud` を確かめるのは、core の `validateClientAssertionClaims()` です。
この対応は、その呼び出しの前に 1 行を足し、渡す `audiences` を関数から受け取るようにしました。

```ts title="apps/hono/src/oidc-provider/client-auth.ts（verifyPrivateKeyJwtAssertion の抜粋）"
  // JWS のコンパクト形式を分解し、`alg` を確かめる。
  const decoded = decodeClientAssertion(clientAssertion);
  validateClientAssertionAlg(decoded.alg, {
    supportedAlgs: config.tokenEndpointAuthSigningAlgValuesSupported,
    ...(client.tokenEndpointAuthSigningAlg === undefined ? {} : { registeredAlg: client.tokenEndpointAuthSigningAlg }),
  });

  // `aud` には、呼ばれたエンドポイントの URL と issuer のどちらかがあればよい（OIDC Core 1.0 §9、RFC 7523 §3）。
  // OP の URL は、リクエストの URL ではなく issuer から作る（リバースプロキシの後ろでも、ディスカバリーが公開する URL と同じにする）。
  // そのエンドポイントに mTLS 用の別名（`mtls_endpoint_aliases`、RFC 8705 §5）を設定していれば、別名の URL も受け付ける。
  // 設定の `requireIssuerAsClientAssertionAudience` が `true` のときは、issuer の文字列だけを受け付ける（FAPI 2.0 Security Profile §5.3.2.1）。
  requireStringAudienceWhenIssuerOnly(config, decoded.claims);
  const { jti, replayWindowEndsAt } = validateClientAssertionClaims(decoded.claims, {
    clientId: client.clientId,
    audiences: clientAssertionAudiencesOf(config, endpointPath),
    now: Math.floor(Date.now() / 1000),
  });

  // クライアントが `private_key_jwt` の用途に登録した鍵（`jwks_uri` を含む）で署名を検証する。
  const jwks = await loadClientAssertionKeys(getClientKeyResolver(deps), client.clientId, decoded.kid);
  await verifyClientAssertionSignature(decoded, jwks);

  // 同じアサーションの再利用を拒否する（RFC 7523 §3）。
  await consumeClientAssertionJti(jtiStore, { clientId: client.clientId, jti, replayWindowEndsAt });
```

これまでは、`audiences` に、エンドポイントの URL と issuer の 2 つを、その場で並べていました。
変えた行だけを抜き出すと、次のとおりです。

```diff lang="ts" title="apps/hono/src/oidc-provider/client-auth.ts（PR #305 の差分の抜粋）"
+  requireStringAudienceWhenIssuerOnly(config, decoded.claims);
   const { jti, replayWindowEndsAt } = validateClientAssertionClaims(decoded.claims, {
     clientId: client.clientId,
-    audiences: [`${config.issuer}${endpointPath}`, config.issuer],
+    audiences: clientAssertionAudiencesOf(config, endpointPath),
     now: Math.floor(Date.now() / 1000),
   });
```

`aud` の検査は、鍵を読む前、`jti` を消費する前にあります。
そのため、`aud` で断るアサーションのために、`jwks_uri` を取得することも、`jti` を使用済みにすることもありません。
この順は、この対応の前からのものです。

### 受け付ける値の一覧を、設定で issuer だけにする

`clientAssertionAudiencesOf()` が、`aud` に受け付ける値の一覧を返します。

```ts title="apps/hono/src/oidc-provider/client-auth.ts（clientAssertionAudiencesOf）"
export function clientAssertionAudiencesOf(
  config: Pick<ProviderConfig, 'issuer' | 'mtlsEndpointAliases' | 'requireIssuerAsClientAssertionAudience'>,
  endpointPath: string,
): string[] {
  if (config.requireIssuerAsClientAssertionAudience) return [config.issuer];
  const alias = mtlsEndpointAliasOf(config, endpointPath);
  return [`${config.issuer}${endpointPath}`, config.issuer, ...(alias === undefined ? [] : [alias])];
}
```

設定が `false` のときに返すのは、呼ばれたエンドポイントの URL、issuer、そのエンドポイントの mTLS 用の別名の URL です。
別名は、後の対応 [クライアント証明書を受け取り、アクセストークンを証明書に束縛する](../../certificate-bound-access-tokens/) が足した設定 `mtlsEndpointAliases` から、`mtlsEndpointAliasOf()` が引きます。
設定が `true` のときは、別名も含めて、issuer のほかは何も返しません。

### 配列の aud は、core に渡す前に断る

一覧を issuer だけにしても、それだけでは足りません。
core の `aud` の検査は、文字列の `aud` と配列の `aud` を同じに扱い、受け付ける値を 1 つでも含めば通すからです。

```ts title="apps/hono/src/oidc-provider/core/client-assertion.ts（validateClientAssertionAudience。この対応では変えていない）"
export function validateClientAssertionAudience(claims: Record<string, unknown>, audiences: readonly string[]): void {
  const aud = claims['aud'];
  const values = typeof aud === 'string' ? [aud] : Array.isArray(aud) ? aud : undefined;
  if (values === undefined || values.length === 0 || values.some((value) => typeof value !== 'string')) {
    throw invalidClientAssertion('client_assertion aud must be a string or an array of strings');
  }
  if (!values.some((value) => audiences.includes(value as string))) {
    throw invalidClientAssertion('client_assertion aud does not identify this authorization server');
  }
}
```

この関数に issuer だけを渡すと、issuer だけを入れた配列（`[issuer]`）も、issuer とほかの値を入れた配列も通ります。
FAPI 2.0 は issuer を「文字列として」受け付けることを求めるので、配列は、core に渡す前に断ります。

```ts title="apps/hono/src/oidc-provider/client-auth.ts（requireStringAudienceWhenIssuerOnly）"
export function requireStringAudienceWhenIssuerOnly(
  config: Pick<ProviderConfig, 'requireIssuerAsClientAssertionAudience'>,
  claims: Readonly<Record<string, unknown>>,
): void {
  if (!config.requireIssuerAsClientAssertionAudience) return;
  if (typeof claims['aud'] !== 'string') {
    throw new TokenError(TokenErrorCode.InvalidClient, 'client_assertion aud must be the issuer identifier as a single string');
  }
}
```

設定が `true` のとき、2 つの関数は次のように分担します。
配列の `aud` は、この関数が `invalid_client` で断ります。
文字列の `aud` は、core の検査が、issuer と同じかどうかを確かめます。
エンドポイントの URL やほかの文字列は、core が `invalid_client` で断ります。

配列を断る検査を core の `validateClientAssertionClaims()` に入れる形も考えましたが、採りませんでした。
core を変えなければ、設定が `false` の OP と、core を直接使う利用者の振る舞いが変わらないからです。

### Next.js にも同じ関数を置く

Next.js の雛形は、同じ 4 つの関数（`verifyPresentedClientCredential()`、`verifyPrivateKeyJwtAssertion()`、`clientAssertionAudiencesOf()`、`requireStringAudienceWhenIssuerOnly()`）を `apps/nextjs/src/app/_oidc-provider/client-auth.ts` に持ちます。
設定も、`apps/nextjs/src/app/_oidc-provider/config.ts` に同じ名前で足しました。

## 検討事項

クライアントアサーションの `aud` については、2 つの仕様が違うことを書いています。
`private_key_jwt` を定める OIDC Core 1.0 §9 は、`aud` のクレームを次のように定めます。

> aud
>    REQUIRED.  Audience.  The "aud" (audience) Claim.  Value that
>    identifies the Authorization Server as an intended audience.
>    The Authorization Server MUST verify that it is an intended
>    audience for the token.  The Audience SHOULD be the URL of the
>    Authorization Server's Token Endpoint.
>
> — OIDC Core 1.0 §9

認可サーバーの要件を定める FAPI 2.0 Security Profile §5.3.2.1 は、認可サーバーが次のとおりにすると定めます。

> shall only accept its issuer identifier value (as defined in [@RFC8414]) as a string in the
> `aud` claim received in client authentication assertions;
>
> — FAPI 2.0 Security Profile §5.3.2.1

この方針の下にあるケースは 1 つです。

1. [クライアントアサーションの aud が issuer の文字列でなかったとき](./client-assertion-audience-not-issuer/)：上の `clientAssertionAudiencesOf()` と `requireStringAudienceWhenIssuerOnly()` の振る舞いです。上に引いたとおり、OIDC Core 1.0 は `aud` をトークンエンドポイントの URL にすることを SHOULD とし、FAPI 2.0 は issuer の文字列だけを受け付けることを求めます。どちらを既定にするか、配列をどう扱うかを 3 つの案で比べ、実装の前に、個別の設定にして既定を `false` にする案で合意しました。

## 合意

人の確認はまだです。
設定を OP の設定に置くこと、配列の検査を生成するコードの側に置くこと、設定を読む場所を 1 つの関数にまとめることは、相談せずに決めました。
相談したのは、ケース 1 だけです。

## 経緯

- PR #305 で、設定 `requireIssuerAsClientAssertionAudience` と、`clientAssertionAudiencesOf()`、`requireStringAudienceWhenIssuerOnly()` を足した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 1 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、検討事項が言い換えていた OIDC Core 1.0 §9 と FAPI 2.0 Security Profile §5.3.2.1 の定めに、原文の引用を足した。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
