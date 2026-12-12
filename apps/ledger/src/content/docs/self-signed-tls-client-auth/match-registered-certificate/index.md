---
title: "証明書を登録と照合するブロックを、クライアント認証の前に置く"
description: クライアントを認証する 6 つのエンドポイントに足したブロックと、提示された証明書を登録した証明書と比べる関数の実装。
status: implemented
focus: [request, match]
prs: [305]
---

## このページを読む目的

提示された証明書を、どこで、何と比べているかを読むページです。
[方針 1](../auth-method-in-core/) で、core は照合の結果だけを受け取ると決めました。
このページは、その結果を作る側です。
6 つのエンドポイントに足したブロックと、ブロックが呼ぶ照合の関数を、コードで示します。

## 判断してほしいこと

- 照合のブロックを、クライアント認証のステップの中ではなく、その前の別のブロックにした形でよいか。
- ブロックが、認証できなかったときにエラーを投げず、結果なしで次へ進む形でよいか。拒否は、次のクライアント認証のステップに任せている。
- 証明書を登録する鍵の用途（`self_signed_tls_client_auth`）を新しく足し、照合がこの用途の JWK だけを読む形でよいか。はじめの計画には無く、実装のときに足した。
- `jwks_uri` を取得できないときに、エラーにせず「一致する証明書が無い」として扱うことでよいか。

何を比べて同じ証明書とするかは、「検討事項」のケースで合意しています。

## いま見ているところ

図の「クライアントを認証するエンドポイントがリクエストを受ける」と、その次の「提示された証明書が、登録した証明書のどれかと同じか」です。
手前では、クライアントが証明書を登録しています（[方針 3](../registration-and-stores/) が、登録を残す側を扱います）。
後には、方針 1 の core の関数が続き、ここで作った結果から、使われた方法を決めます。

## 実装

### クライアント認証の前に、証明書を照合するブロックを置く

トークンエンドポイントの処理は、`pipeline.ts` に上から順に並んでいます。
クライアント認証のブロック `[authenticate-client]` の前に、mTLS のブロック `[authenticate-mtls-client]` を足しました。

```ts title="apps/hono/src/oidc-provider/endpoints/token/pipeline.ts（抜粋）"
    // [parse-request] トークンリクエストを解析する — RFC 6749 §4.1.3 / §3.2
    const { params, authorization } = parseTokenRequest(await tokenRequestOf(request));

    // [require-dpop-nonce] (feature: dpop) DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す — RFC 9449 §8 / §8.2 / §11.3
    const dpopNonceCheckedAt = await requireTokenDpopNonce(deps, dpopProofOf(request), responseHeaders);

    // [authenticate-mtls-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsTokenClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] クライアントを認証する — OAuth 2.1 §2.3 / OIDC Core 1.0 §9
    const { tokenClient, authenticatedClientId } = await authenticateTokenClient(deps, params, authorization, mutualTls);
```

ブロックの結果（`mutualTls`）は、次の `[authenticate-client]` のステップが最後の引数で受け取ります。
`mtlsRequestOf()` は、リクエストから `Client-Cert` ヘッダーの値を取り出す関数で、前の対応 [クライアント証明書を受け取り、アクセストークンを証明書に束縛する](../../certificate-bound-access-tokens/) が作りました。

同じ形のブロックを、ほかの 5 つのエンドポイントにも足しました。
どれも `[authenticate-client]` の直前にあり、ステップは `apps/hono/src/oidc-provider/features/mtls/steps/` の下にあります。

| エンドポイント | パイプライン | ブロック | ステップの関数 |
| --- | --- | --- | --- |
| PAR | `features/par/endpoints/par/pipeline.ts` | `[authenticate-mtls-pushing-client]` | `authenticateMtlsPushingClient()` |
| イントロスペクション | `features/introspection/endpoints/introspection/pipeline.ts` | `[authenticate-mtls-introspection-client]` | `authenticateMtlsIntrospectionClient()` |
| リボケーション | `features/revocation/endpoints/revocation/pipeline.ts` | `[authenticate-mtls-revocation-client]` | `authenticateMtlsRevocationClient()` |
| デバイス認可 | `features/device-authorization-grant/endpoints/device-authorization/pipeline.ts` | `[authenticate-mtls-device-client]` | `authenticateMtlsDeviceClient()` |
| CIBA | `features/ciba/endpoints/backchannel-authentication/pipeline.ts` | `[authenticate-mtls-ciba-client]` | `authenticateMtlsCibaClient()` |

6 つのステップは、どれもリクエストの `client_id` と証明書の値を、同じ関数 `authenticateMtlsClient()` に渡すだけです。
トークンエンドポイントのステップを示します。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.ts（関数の本体）"
export async function authenticateMtlsTokenClient(
  deps: AuthenticateMtlsClientDependencies,
  input: MtlsRequestInput,
  params: Readonly<Record<string, string | undefined>>,
): Promise<MutualTlsClientAuthentication | undefined> {
  return authenticateMtlsClient(deps, input, params['client_id']);
}
```

照合を、クライアント認証のステップの中ではなく、前の別のブロックにしたのは、機能を持たない OP からコードを取り除けるようにするためです。
`--enable mtls` を付けずに生成した OP では、CLI がこのブロックを取り除き、`mutualTls` は常に `undefined` になります。
クライアント認証のステップは機能に属さないので、その中で機能 `mtls` のファイルを import すると、機能を持たない OP でも mTLS のコードが残ってしまいます。

Next.js では、同じブロックを `apps/nextjs/src/app/token/route.ts`、`(par)/par/route.ts`、`(introspection)/introspect/route.ts`、`(revocation)/revoke/route.ts`、`(device-authorization-grant)/device_authorization/route.ts`、`(ciba)/backchannel_authentication/route.ts` に足し、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls/` に置きました。

### ブロックは、認証できたときだけ結果を返す

`authenticateMtlsClient()` は、`client_id` でクライアントを引き、登録した方法ごとに証明書を照合します。

```ts title="apps/hono/src/oidc-provider/features/mtls/client-auth.ts（authenticateMtlsClient）"
export async function authenticateMtlsClient(
  deps: AuthenticateMtlsClientDependencies,
  input: MtlsRequestInput,
  clientId: string | undefined,
): Promise<MutualTlsClientAuthentication | undefined> {
  if (clientId === undefined || clientId === '') return undefined;
  const client = await deps.tokenClientResolver.findClient(clientId);
  if (client === null) return undefined;
  const methods = selectRegisteredClientAuthMethods(client);
  const pki = methods.includes(TLS_CLIENT_AUTH_METHOD);
  const selfSigned = methods.includes(SELF_SIGNED_TLS_CLIENT_AUTH_METHOD);
  if (!pki && !selfSigned) return undefined;

  const certificate = await readClientCertificate(input);
  if (certificate === undefined) return undefined;

  // 認証局が発行した証明書は、チェーンが検証済みで、SAN が登録した主体と同じかどうかを確かめる（RFC 8705 §2.1）。
  if (pki && presentsRegisteredSubject(client, certificate)) {
    return { clientId, method: TLS_CLIENT_AUTH_METHOD };
  }
  // 自己署名の証明書は、登録した証明書と同じものかどうかだけを確かめる。チェーンの検証の結果（`chainVerified`）は読まない（RFC 8705 §2.2）。
  if (selfSigned && (await presentsRegisteredCertificate(deps, clientId, certificate.x5tS256))) {
    return { clientId, method: SELF_SIGNED_TLS_CLIENT_AUTH_METHOD };
  }
  return undefined;
}
```

上のコードは、いまのファイルです。
`pki` の分岐（`tls_client_auth`）は、後の対応 [PKI の証明書でクライアントを認証する](../../tls-client-auth/) が足したもので、この対応で書いたのは `selfSigned` の分岐です。

この関数は、認証できなかったときにエラーを投げません。
`client_id` が無い、クライアントが無い、証明書の方法を登録していない、証明書が無い、照合に合わない、のどれでも `undefined` を返します。
拒否するかどうかは、次のクライアント認証のステップが決めます。
ここでエラーを投げる形にしなかったのは、証明書の方法と一緒に `private_key_jwt` なども登録したクライアントが、証明書なしでも、その方法の認証情報で認証できるようにするためです。
失敗のエラー（`invalid_client`）の形も、前からあるステップのものをそのまま使えます。

自己署名の分岐は、証明書の値のうち `x5tS256`（証明書の SHA-256）だけを読みます。
チェーンを検証済みかどうか（`chainVerified`）は読みません。

### 登録した証明書を、鍵の用途から読む

クライアントの鍵は、用途ごとに引きます（core の `ClientKeyResolver`）。
証明書を登録する用途 `self_signed_tls_client_auth` を足し、照合はこの用途の JWK だけを読むようにしました。

```ts title="apps/hono/src/oidc-provider/features/mtls/client-auth.ts（抜粋）"
/**
 * The purpose of the keys a client registers its self-signed certificates
 * with (ClientKeyResolver of core): the x5c of each JWK of the purpose holds
 * a certificate the client may present.
 */
export const SELF_SIGNED_CERTIFICATE_KEY_PURPOSE = 'self_signed_tls_client_auth';

// …

export async function presentsRegisteredCertificate(
  deps: GetClientKeyResolverDependencies,
  clientId: string,
  x5tS256: string,
): Promise<boolean> {
  const resolver = getClientKeyResolver(deps);
  try {
    if (await matchesRegisteredCertificate(await resolver.findClientKeys(clientId, SELF_SIGNED_CERTIFICATE_KEY_PURPOSE), x5tS256)) {
      return true;
    }
    const refreshed = await resolver.findClientKeys(clientId, SELF_SIGNED_CERTIFICATE_KEY_PURPOSE, { kid: x5tS256 });
    return await matchesRegisteredCertificate(refreshed, x5tS256);
  } catch (error) {
    // クラスではなく形で見分ける。プロセスで共有するキャッシュは、別に読み込まれた core の複製が作ったものかもしれない（isClientJwksUriError）。
    if (isClientJwksUriError(error)) return false;
    throw error;
  }
}
```

用途を分けたので、`private_key_jwt` の用途だけに登録した JWK は、`x5c` を持っていても読みません。
署名の鍵として登録した証明書を、クライアントが知らないうちに TLS の認証にも使わせないためです。
`jwks_uri` を登録したクライアントでは、`getClientKeyResolver()`（`apps/hono/src/oidc-provider/client-jwks-uri.ts`）が、取得した JWK Set の鍵を返します。
そのために、設定 `clientJwksUriPurposes` の既定にこの用途を足しました（設定は方針 3 に示します）。

鍵は二度読みます。
一度目でどの証明書とも一致しないときは、提示された証明書の SHA-256 を `kid` の手がかりにして、もう一度読みます。
`jwks_uri` のキャッシュは、見慣れない `kid` を、`jwks_uri` を取り直す合図にします。
取り直す間隔は、設定 `clientJwksUriRefetchIntervalSeconds` で抑えます。
これで、クライアントが `jwks_uri` の証明書を入れ替えた直後でも認証できます。
値で登録した鍵では、二度目も同じ鍵が返ります。

`jwks_uri` を取得できないとき（宛先の方針で拒否した、応答しない、JWK Set 以外を返した）は、エラーにせず、一致する証明書が無いものとして `false` を返します。
それ以外の例外は、そのまま投げます。

### x5c の最初の証明書の SHA-256 を比べる

照合は、JWK ごとに、`x5c` の最初の証明書の SHA-256 を求め、提示された証明書の SHA-256 と同じ文字列かを比べます。

```ts title="apps/hono/src/oidc-provider/features/mtls/client-auth.ts（抜粋）"
export async function matchesRegisteredCertificate(jwks: JwkSet, x5tS256: string): Promise<boolean> {
  for (const key of jwks.keys) {
    if ((await registeredCertificateThumbprintOf(key)) === x5tS256) return true;
  }
  return false;
}

// …

export async function registeredCertificateThumbprintOf(key: Jwk): Promise<string | undefined> {
  const certificate = key.x5c?.[0];
  if (certificate === undefined) return undefined;
  let binary: string;
  try {
    binary = atob(certificate);
  } catch {
    return undefined;
  }
  if (binary === '') return undefined;
  return certificateThumbprintOf(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}
```

`x5c` を持たない JWK と、`x5c[0]` を base64 として読めない JWK は、照らし合わせる証明書を持たないものとして飛ばします。
エラーにしないのは、署名用の鍵と証明書の鍵を同じ JWK Set に並べたクライアントを、認証できるようにするためです。
`x5c` の二つ目より後の証明書（発行者の証明書）は読みません。
証明書の中身（X.509）は解析しないので、`x5c[0]` の公開鍵が JWK のほかのメンバーの鍵と同じかどうかも確かめません。
SHA-256 で比べることと、鍵の一致を確かめないことは、下のケースで選んだ案です。

`certificateThumbprintOf()` は、証明書束縛のアクセストークンの `cnf` に入れる値（`x5t#S256`）を求めるのと同じ関数です（`features/mtls/certificate.ts`）。
提示された証明書の側の `x5tS256` も、同じ関数で求めています。

### クライアント認証のステップが、結果を core へ渡す

`[authenticate-client]` のステップは、ブロックの結果を受け取り、core の `extractClientCredentials()` へ渡します。

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.ts（抜粋）"
export async function authenticateTokenClient(
  deps: Pick<ProviderDependencies, 'tokenClientResolver'> & VerifyPresentedClientCredentialDependencies,
  params: TokenRequestBody,
  authorization: string,
  mutualTls?: MutualTlsClientAuthentication,
): Promise<{ tokenClient: TokenClientInfo; authenticatedClientId: string }> {
  const tokenClientResolver = deps.tokenClientResolver;

  // 提示された認証情報と、実際に使われた認証方式を読み取る。
  const presentedCredentials = extractClientCredentials({
    params,
    authorizationHeader: authorization,
    mutualTls,
  });
```

この後の流れ（クライアントを引く、方法を登録と照らす、認証情報を確かめる）は、前からあるステップのままです。
core が結果をどう使うかは、方針 1 に示しました。
ほかの 5 つのエンドポイントの `authenticate-client.ts` も、同じに変えました。

認証情報を確かめる関数は、使われた方法が証明書の方法のときは、何も確かめずに返ります。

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

使われた方法が証明書の方法になるのは、ブロックが照合を済ませた結果を渡したときだけなので、ここでシークレットもアサーションも確かめません。

## 検討事項

自己署名の証明書の方法を定める RFC 8705 §2.2 は、認証が成功する条件を、次のように書いています。

> The client is
> successfully authenticated if the certificate that it presented
> during the handshake matches one of the certificates configured or
> registered for that particular client.
>
> — RFC 8705 §2.2

この方針の下にあるケースは 2 つです。
1 つ目が証明書の比べ方、2 つ目が、後から main に入った機能と組み合わせたときの扱いです。

1. [self_signed_tls_client_auth のクライアントが証明書を提示したとき](./self-signed-certificate/)：上の「x5c の最初の証明書の SHA-256 を比べる」の振る舞いです。上に引いた RFC 8705 §2.2 は、提示された証明書が登録した証明書と「一致する」ことを求めますが、何を比べて一致とするかは書いていません。証明書の SHA-256 で比べる案と公開鍵で比べる案、`x5c[0]` の鍵と JWK の鍵の一致を確かめる案と確かめない案を比べ、実装の前に、SHA-256 で比べて鍵の一致は確かめないことで合意しました。

2. [mTLS で認証するクライアントが、クライアント証明書と一緒に WAG を送ったとき](./workload-authorization-grant-with-client-certificate/)：上の「クライアント認証の前に、証明書を照合するブロックを置く」のブロック `[authenticate-mtls-client]` から出てきた検討です。実験的な機能 `wag-draft-02` のブロックは、このブロックより前で、資格情報を送らないリクエストに応答します。`client_id` と証明書だけを付けた Workload Authorization Grant のリクエストを、証明書を照らさずに引き換えるか、クライアントの認証へ進めるかを、2 つの案で比べました。まだ決めておらず、人の合意を待っています。それまでは、照らさずに引き換える、いまの振る舞いのままです。

ブロックの置き場所、エラーを投げずに結果なしで進むこと、鍵の用途、`jwks_uri` の読み直しは、ケースにしていません。
OP の応答は、1 つ目のケースが決めたとおり（認証できるか、`invalid_client` か）で、これらはそこへ至る実装の形だからです。
気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
ブロックの置き場所、結果なしで進む形、鍵の用途 `self_signed_tls_client_auth`、`jwks_uri` を取得できないときの扱いは、相談せずに決めました。
相談したのは、ケース 1 だけです。
ケース 2 は、まだ決めておらず、人の合意を待っています。

## 経緯

- PR #305 で、6 つのエンドポイントに照合のブロックを足し、照合の関数（`authenticateMtlsClient()`、`presentsRegisteredCertificate()`、`matchesRegisteredCertificate()`、`registeredCertificateThumbprintOf()`）を書いた。クライアント認証のステップが、ブロックの結果を core へ渡すようにした。
- 同じ PR の後の対応（`tls_client_auth`）で、`authenticateMtlsClient()` に、主体を照合する分岐が足された。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 3、4 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、検討事項が言い換えていた RFC 8705 §2.2 の定めに、原文の引用を足した。実装は変えていない。
- 2026-12-12 に、実験的な機能 `wag-draft-02`（PR #304）の入った main を PR #305 に取り込んだ。その機能のブロックが `[authenticate-mtls-client]` より前で応答するので、証明書を付けた Workload Authorization Grant の扱いを、検討事項のケース 2 として足した。実装は変えていない。
