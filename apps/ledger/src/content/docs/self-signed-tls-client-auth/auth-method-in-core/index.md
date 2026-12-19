---
title: "core が、証明書での認証の結果を受け取る"
description: core の認証の方法に mTLS の二つを足し、呼び出し側が証明書で認証を済ませた結果を、クライアント認証の関数が受け取るようにした実装。
status: implemented
focus: [method, reject]
prs: [305]
---

## このページを読む目的

証明書で認証したクライアントを、core のクライアント認証がどう扱うかを読むページです。
core は証明書を受け取らず、照合もしません。
呼び出し側が照合を済ませた結果だけを受け取ります。
この分け方を先に読むと、次の [方針 2](../match-registered-certificate/) が、どんな結果を作ればよいのかが分かります。

## 判断してほしいこと

- 証明書の照合を core に置かず、照合の結果だけを core に渡す、という分け方でよいか。
- この対応で認証できるのは `self_signed_tls_client_auth` だけだが、core の型には `tls_client_auth` も一緒に足した。この足し方でよいか。
- 証明書の方法だけを登録したクライアントの、結果の無いリクエストを、いまある検査の `invalid_client` で拒否する形でよいか。新しいエラーは足していない。

## いま見ているところ

図の「使われた方法を決め、登録した方法と照らす」と、その先の「invalid_client で拒否する」です。
ここは、6 つのエンドポイントのクライアント認証のステップが呼ぶ、core の 2 つの関数にあたります。
手前では、方針 2 のブロックが証明書を登録と比べ、同じだったときだけ結果を作っています。
後には、エンドポイントごとの処理が続きます。

## 実装

### 認証の方法に、mTLS の二つを足す

core の `ClientAuthMethod` は、クライアントが登録できる認証の方法の型です。
ここに、証明書で認証する二つの方法を足しました。

```ts title="apps/hono/src/oidc-provider/core/token-request.ts（抜粋）"
export type ClientAuthMethod =
  | 'client_secret_basic'
  | 'client_secret_post'
  | 'private_key_jwt'
  | MutualTlsClientAuthMethod
  | 'none';

/**
 * TLS のクライアント証明書で認証するクライアント認証方式（RFC 8705 §2）。
 *
 * - `tls_client_auth`: 認証局が発行した証明書で認証する。証明書のサブジェクトを、クライアントが登録した値と照合する（RFC 8705 §2.1）
 * - `self_signed_tls_client_auth`: 自己署名の証明書で認証する。提示された証明書を、クライアントが登録した証明書と照合する（RFC 8705 §2.2）
 *
 * core は証明書を受け取らず、照合もしない。
 * TLS の終端から証明書を受け取る方法が環境ごとに違うので、照合は呼び出し側が行い、core はその結果（`MutualTlsClientAuthentication`）だけを受け取る。
 */
export type MutualTlsClientAuthMethod = 'tls_client_auth' | 'self_signed_tls_client_auth';
```

この対応で照合を実装したのは `self_signed_tls_client_auth` だけです。
`tls_client_auth` も一緒に型へ入れたのは、後の対応 [PKI の証明書でクライアントを認証する](../../tls-client-auth/) で、core の型をもう一度変えずに済ませるためです。
この対応の変更には、`tls_client_auth` で認証するコードはありません。

### 照合の結果だけを受け取る

クライアント認証の関数に渡すコンテキスト（`ClientAuthContext`）に、証明書で認証した結果を入れるメンバー `mutualTls` を足しました。

```ts title="apps/hono/src/oidc-provider/core/client-auth.ts（抜粋）"
export interface ClientAuthContext {
  /** リクエストボディのパラメータ（application/x-www-form-urlencoded） */
  params: Record<string, string | undefined>;
  /** Authorization ヘッダーの値（無ければ空文字） */
  authorizationHeader: string;
  /**
   * 呼び出し側が、リクエストの TLS のクライアント証明書でクライアントを認証した結果（RFC 8705 §2）。
   * 証明書で認証していないリクエストでは省略する。
   */
  mutualTls?: MutualTlsClientAuthentication | undefined;
}

/**
 * TLS のクライアント証明書で認証を済ませたクライアント（RFC 8705 §2）。
 *
 * 呼び出し側が、リクエストの証明書を `clientId` のクライアントの登録と照合し、一致したときだけ作る。
 * core は証明書を見ないので、この値があることを、そのクライアントが `method` の方式で認証された証拠として扱う。
 * 照合していない値や、リクエストから読んだだけの値を入れてはならない。
 */
export interface MutualTlsClientAuthentication {
  /** 証明書で認証したクライアントの `client_id` */
  clientId: string;
  /** 照合に使った認証方式 */
  method: MutualTlsClientAuthMethod;
}
```

証明書の照合そのものは core に置いていません。
証明書の受け取り方は TLS 終端ごとに違い、照合の仕方も利用者が方針に合わせて変えるものなので、どちらも利用者が書き換える生成コード（機能 `mtls`）の側に置きました。
core に証明書を渡して照合させる形は採りませんでした。
受け取り方と照合を書き換える利用者が、core に手を入れずに済むようにするためです。
そのため、core は「誰が、どの方法で認証されたか」だけを受け取ります。

### ほかの認証情報が無いリクエストで、結果の方法を使われた方法にする

`extractClientCredentials()` は、リクエストから認証情報を取り出し、実際に使われた方法を決める関数です。
関数の最後で、証明書で認証した結果を読むようにしました。

```ts title="apps/hono/src/oidc-provider/core/client-auth.ts（extractClientCredentials の末尾と、その下の関数）"
  const method = selectPresentedClientAuthMethod({
    hasBasicHeader,
    hasClientSecret: clientSecret !== undefined,
  });

  // ほかの認証情報を何も送っていないリクエストで、呼び出し側がこのクライアントを証明書で認証していれば、その方式を使われた方式とする（RFC 8705 §2）。
  const mutualTlsMethod = method === 'none' ? selectMutualTlsClientAuthMethod(requiredClientId, context.mutualTls) : undefined;

  return { clientId: requiredClientId, clientSecret, method: mutualTlsMethod ?? method };
}

/**
 * 証明書で認証した結果が `clientId` のクライアントのものなら、その認証方式を返す。
 *
 * `mutualTls` が無いとき、または `mutualTls.clientId` が `clientId` と違うときは `undefined` を返す。
 * 証明書で認証するクライアントは、リクエストに `client_id` を入れて自分を示す（RFC 8705 §2）。
 * 別のクライアントの証明書で認証した結果を、リクエストが示したクライアントの認証に使わないために、二つの `client_id` が同じことを確かめる。
 *
 * @spec RFC 8705 §2
 */
export function selectMutualTlsClientAuthMethod(
  clientId: string,
  mutualTls: MutualTlsClientAuthentication | undefined,
): MutualTlsClientAuthMethod | undefined {
  if (mutualTls === undefined || mutualTls.clientId !== clientId) return undefined;
  return mutualTls.method;
}
```

結果を読むのは、ほかの方法が `none` と決まったとき、つまりリクエストが `client_id` だけを持つときです。
クライアントアサーション、`Basic` ヘッダー、`client_secret` を送ったリクエストでは、その認証情報の方法が使われた方法になり、結果は使いません。
クライアントアサーションのあるリクエストは、この行より前で `private_key_jwt` として返ります。
`mutualTls` を渡さない呼び出しでは、返る値はこれまでと同じです。

結果の `clientId` がリクエストの `client_id` と違うときも使いません。
呼び出し側が誤って別のクライアントの結果を渡しても、リクエストが示したクライアントが認証されたことにならないようにするためです。

### 登録した方法であることだけを確かめる

`validateClientAuthMethod()` は、使われた方法を、クライアントが登録した方法と照らす関数です。
証明書の方法のための分岐を足しました。

```ts title="apps/hono/src/oidc-provider/core/client-auth.ts（validateClientAuthMethod の抜粋）"
  // `private_key_jwt` は `client_secret` を使わない。
  // 使われた方式が登録されていることだけを確かめ、アサーションの検証は client-assertion.ts の関数に任せる（OIDC Core 1.0 §9）。
  if (presented.method === 'private_key_jwt') {
    validateClientAuthMethodAllowed(presented.method, registeredMethods);
    return;
  }

  // 証明書で認証する方式も `client_secret` を使わない（RFC 8705 §2）。
  // 使われた方式が登録されていることだけを確かめる。証明書の照合は、呼び出し側が済ませている（`MutualTlsClientAuthentication`）。
  if (isMutualTlsClientAuthMethod(presented.method)) {
    validateClientAuthMethodAllowed(presented.method, registeredMethods);
    return;
  }

  // コンフィデンシャルクライアントが `client_secret` を提示していなければ `invalid_client` を投げる。
  requireClientSecret(presented.clientSecret);

  // 使われた認証方式が登録された方式のどれでもなければ `invalid_client` を投げ、認証方式のダウングレードを防ぐ。
  validateClientAuthMethodAllowed(presented.method, registeredMethods);
```

証明書の方法は、`private_key_jwt` と同じに扱います。
`client_secret` を求めず、クライアントがその方法を登録していることだけを確かめます。

この関数は、証明書で認証されなかったリクエストを拒否する場所でもあります。
証明書の方法だけを登録したクライアントのリクエストが、認証情報を何も持たず、証明書での認証の結果も無いとき、使われた方法は `none` になります。
`none` は上の二つの分岐に当たらないので、`client_secret` を求める行へ進み、`invalid_client` になります。
新しい検査を足したのではなく、シークレットを持たないコンフィデンシャルクライアントを拒否する、前からある行が働きます。
そのため、機能 `mtls` を持たない OP（結果を作る呼び出し側が無い OP）でも、証明書の方法を登録したクライアントは認証に失敗します。
`private_key_jwt` なども登録したクライアントは、その方法の認証情報を送れば、証明書が無くても認証できます。

### PAR のクライアントの解決にも通す

PAR のエンドポイントは、`packages/experimental` の `resolveParClient()` でクライアントを引きます。
この関数も、結果を受け取って core へ渡すようにしました。

```ts title="apps/hono/src/oidc-provider/features/par/par-request.ts"
export async function resolveParClient(context: {
  params: Record<string, string>;
  authorizationHeader: string;
  clientResolver: TokenClientResolver;
  mutualTls?: MutualTlsClientAuthentication | undefined;
}): Promise<{ client: TokenClientInfo; presented: PresentedClientCredentials }> {
  const { params } = context;
  try {
    const presented = extractClientCredentials({
      params: {
        client_id: params['client_id'],
        client_secret: params['client_secret'],
        client_assertion_type: params['client_assertion_type'],
        client_assertion: params['client_assertion'],
      },
      authorizationHeader: context.authorizationHeader,
      mutualTls: context.mutualTls,
    });
    const client = await resolveAuthenticatedTokenClient(presented.clientId, context.clientResolver);
    validateClientAuthMethod(client, presented);
    return { client, presented };
  } catch (error) {
    throw toParError(error);
  }
}
```

ほかの 5 つのエンドポイントは、生成コードのクライアント認証のステップが core の関数を直接呼ぶので、core の変更だけで足ります。
PAR だけは、クライアントの解決を experimental のパッケージが持っているので、そこにも通しました。

## 検討事項

この方針の下にケースはありません。
このページのコードが決める振る舞い（証明書で認証できたリクエストを通すこと、できなかったリクエストを `invalid_client` で拒否すること）は、方針 2 のケース [self_signed_tls_client_auth のクライアントが証明書を提示したとき](../match-registered-certificate/self-signed-certificate/) が、照合の仕方と一緒に決めています。
そのケースは、何を比べて同じ証明書とするかを選び、同じでないときに `invalid_client` を返すことを記録したものです。
`invalid_client` を返すことは、証明書によるクライアント認証を定める RFC 8705 §2 の、次の文によります。

> If no certificate is presented, or that which is
> presented doesn't match that which is expected for the given
> "client_id", the authorization server returns a normal OAuth 2.0
> error response per Section 5.2 of [RFC6749] with the "invalid_client"
> error code to indicate failed client authentication.
>
> — RFC 8705 §2

core の側は、その結果を受け取って、前からある検査に通すだけなので、ここで新しく決める振る舞いがありません。

型の足し方と、照合を core に置かないことは、OP の振る舞いを変えない実装の判断なので、ケースにせず、上の「実装」に理由を書きました。

## 合意

人の確認はまだです。
core に照合を置かないこと、`tls_client_auth` を型に一緒に足したこと、結果の無いリクエストを前からある検査で拒否することは、相談せずに決めました。

## 経緯

- PR #305 で、core の `ClientAuthMethod` に mTLS の二つの方法を足し、`extractClientCredentials()`、`validateClientAuthMethod()`、experimental の `resolveParClient()` が、証明書で認証した結果（`mutualTls`）を扱うようにした。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 1、2、6 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、検討事項が名指していた RFC 8705 §2 の原文を引いた。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
