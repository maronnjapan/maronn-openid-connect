---
title: "mTLS 用のエンドポイントの別名に対応する"
description: mTLS 用のエンドポイントの別名（mtls_endpoint_aliases）の設定をどこに置き、ディスカバリと、URL を前提にした 2 つの確認がそれをどう読むか。
status: implemented
focus: [discovery, clientAuth, dpop]
prs: [305]
---

## このページを読む目的

ここまでの方針は、証明書の値を読み、トークンを束縛し、束縛を確かめる流れでした。
このページは、その流れとは別の部分を読むページです。
クライアント証明書を求めるホストを、ブラウザがつなぐホストと分けるための、エンドポイントの別名（`mtls_endpoint_aliases`）を扱います。
別名の設定をどこに置いたか、OP のどの関数がそれを読むかを、コードで示します。

## 判断してほしいこと

- 別名の設定を、mTLS の機能の設定ではなく、OP の設定（`ProviderConfig`）に置く形でよいか。その結果、mTLS の機能を持たない OP でも、設定に別名を書けば、2 つの確認は別名の URL を受け付けます。
- 別名を読む関数を、機能に属さない共有のモジュールに置いたことでよいか。
- ディスカバリに出す別名を、クライアントが直接呼ぶ 8 つのエンドポイントに限ることでよいか。

別名に対応することそのものは、「検討事項」のケースで、実装の前に合意しています。

## いま見ているところ

図の 3 つの箱を扱います。
1 つは、別名を知らせる「ディスカバリのメタデータを返す」です。
残りの 2 つは、エンドポイントの URL と比べる確認を持つ箱です。
「クライアントを認証する」は、クライアントアサーションの `aud` を、「DPoP のブロックが束縛を決める」は、DPoP proof の `htu` を、エンドポイントの URL と比べます。
別名のホストへ届いたリクエストでは、クライアントはこれらの値に別名の URL を入れるので、確認が別名の URL も受け付ける必要があります。

## 実装

### 別名の設定を、OP の設定に置く

別名は、設定 `mtlsEndpointAliases` に書きます。
メタデータの名前から、別名の URL への対応です。

```ts title="apps/hono/src/oidc-provider/config.ts（抜粋）"
  /**
   * The aliases of the endpoints for clients of mutual TLS
   * (mtls_endpoint_aliases, RFC 8705 §5), by the name of the metadata of the
   * endpoint: { token_endpoint: 'https://mtls.op.example.com/token' }. Such a
   * client calls the alias instead of the endpoint under the issuer, on a
   * host that asks for a client certificate. The mtls feature publishes the
   * aliases of the endpoints a client calls directly (the names of
   * MTLS_ALIAS_ENDPOINT_PATHS, mtls-endpoint-aliases.ts) in discovery; an
   * alias of any other name, such as authorization_endpoint, is left out.
   * The checks of the URL of an endpoint accept its alias too: the aud of a
   * client assertion and, with the dpop feature, the htu of a DPoP proof.
   * Give an alias only to an endpoint this OP serves, and route the host of
   * the alias to the OP outside it. Default {} (no alias).
   */
  mtlsEndpointAliases: Readonly<Record<string, string>>;
```

既定は空のオブジェクトで、別名はありません。

設定は、mTLS の機能の設定ではなく、OP の設定（`ProviderConfig`）に置きました。
別名を読むのは、mTLS の機能だけではないからです。
クライアントアサーションの `aud` を確かめる `client-auth.ts` は、どの機能にも属しません。
DPoP proof の `htu` を確かめるのは、DPoP の機能です。
設定が mTLS の機能にあると、この 2 つが、mTLS の機能のファイルを import することになります。
機能どうしが互いを import しない、という分け方を保つために、設定と、それを読む関数を、機能の外に置きました。

その結果、mTLS の機能を持たない OP でも、設定に別名を書けば、2 つの確認は別名の URL を受け付けます。
ディスカバリには出ません。
出すのは、mTLS の機能だからです。

### 別名を読む 2 つの関数を、共有のモジュールに置く

設定を読む関数は、`mtls-endpoint-aliases.ts` に置きました。

```ts title="apps/hono/src/oidc-provider/mtls-endpoint-aliases.ts（抜粋）"
export const MTLS_ALIAS_ENDPOINT_PATHS: Readonly<Record<string, string>> = {
  token_endpoint: '/token',
  userinfo_endpoint: '/userinfo',
  introspection_endpoint: '/introspect',
  revocation_endpoint: '/revoke',
  pushed_authorization_request_endpoint: '/par',
  device_authorization_endpoint: '/device_authorization',
  backchannel_authentication_endpoint: '/backchannel_authentication',
  registration_endpoint: '/register',
};

// …

export function publishedMtlsEndpointAliases(config: Pick<ProviderConfig, 'mtlsEndpointAliases'>): Record<string, string> {
  const aliases: Record<string, string> = {};
  for (const name of Object.keys(MTLS_ALIAS_ENDPOINT_PATHS)) {
    const alias: unknown = config.mtlsEndpointAliases[name];
    if (typeof alias === 'string' && alias !== '') aliases[name] = alias;
  }
  return aliases;
}

// …

export function mtlsEndpointAliasOf(config: Pick<ProviderConfig, 'mtlsEndpointAliases'>, path: string): string | undefined {
  const aliases = publishedMtlsEndpointAliases(config);
  for (const [name, endpointPath] of Object.entries(MTLS_ALIAS_ENDPOINT_PATHS)) {
    if (endpointPath === path && aliases[name] !== undefined) return aliases[name];
  }
  return undefined;
}
```

`MTLS_ALIAS_ENDPOINT_PATHS` は、クライアントが直接呼ぶエンドポイントの一覧です。
認可エンドポイントとログアウトのエンドポイントは、ブラウザが開くエンドポイントで、ブラウザはクライアント証明書を提示しないので、入れていません。

`publishedMtlsEndpointAliases()` は、設定のうち、この一覧にある名前の、空でない文字列の値だけを返します。
設定に `authorization_endpoint` の別名を書いても、返しません。

`mtlsEndpointAliasOf()` は、issuer の下のパス（`/token` など）から、そのエンドポイントの別名の URL を返します。
返すのは、呼ばれたエンドポイントの別名だけです。
そのため、確認は、別のエンドポイントの別名を受け付けません。

### ディスカバリには、mTLS の機能が出す

機能の定義が、`publishedMtlsEndpointAliases()` の返す値を、ディスカバリのメタデータに出します。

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

別名が一つも無ければ、`mtls_endpoint_aliases` そのものを出しません。

### クライアントアサーションの `aud` に、別名の URL を受け付ける

クライアントアサーションを検証する関数は、`aud` に受け付ける値を、次の関数から受け取ります。

```ts title="apps/hono/src/oidc-provider/client-auth.ts（抜粋）"
export function clientAssertionAudiencesOf(
  config: Pick<ProviderConfig, 'issuer' | 'mtlsEndpointAliases' | 'requireIssuerAsClientAssertionAudience'>,
  endpointPath: string,
): string[] {
  if (config.requireIssuerAsClientAssertionAudience) return [config.issuer];
  const alias = mtlsEndpointAliasOf(config, endpointPath);
  return [`${config.issuer}${endpointPath}`, config.issuer, ...(alias === undefined ? [] : [alias])];
}
```

これまで受け付けていた、呼ばれたエンドポイントの URL と issuer に、そのエンドポイントの別名の URL を加えます。

最初の行が読む `requireIssuerAsClientAssertionAudience` は、FAPI 2.0 の認可サーバーに要る設定を足した対応 [FAPI 2.0 の土台になる 3 つの設定を足す](../../fapi-2-0-foundation/) が足した設定です。
`requireIssuerAsClientAssertionAudience` が `true` の OP は、issuer だけを返すので、別名の URL の `aud` も拒否します。
その振る舞いは、その対応のケース [クライアントアサーションの aud が issuer の文字列でなかったとき](../../fapi-2-0-foundation/client-assertion-audience/client-assertion-audience-not-issuer/) が決めています。

### DPoP proof の `htu` に、別名の URL を受け付ける

DPoP の機能は、DPoP proof の `htu` と比べる URI を、次の関数で組み立てます。

```ts title="apps/hono/src/oidc-provider/features/dpop/proof.ts（抜粋）"
function endpointUrisOf(config: Pick<ProviderConfig, 'issuer' | 'mtlsEndpointAliases'>, path: string): string[] {
  const issuer = config.issuer;
  const alias = mtlsEndpointAliasOf(config, path);
  const aliases = alias === undefined ? [] : [alias];
  const advertised = `${issuer}${path}`;
  if (!issuer.endsWith('/') || !path.startsWith('/')) return [advertised, ...aliases];
  return [advertised, `${issuer.slice(0, -1)}${path}`, ...aliases];
}
```

この関数は、リクエストの URL ではなく、issuer とエンドポイントのパスから URI を組み立てます。
この対応で、そのエンドポイントの別名の URL も、返す値に加えました。

### OP の外に残したこと

OP がするのは、別名を知らせることと、2 つの確認で別名の URL を受け付けることだけです。
TLS の終端、クライアント証明書の要求、別名のホストから OP へのルーティングは、OP の外で行います。
OP は、別名のホストに届いたリクエストも、元のホストに届いたリクエストと同じエンドポイントで処理します。

Next.js の OP は、同じ関数を `apps/nextjs/src/app/_oidc-provider/mtls-endpoint-aliases.ts`、`apps/nextjs/src/app/_oidc-provider/client-auth.ts`、`apps/nextjs/src/app/_oidc-provider/features/dpop/proof.ts` に、同じ関数名で持ちます。

## 検討事項

別名を定める RFC 8705 §5 は、mTLS の振る舞いを別のエンドポイントに分けることと、それを知らせるメタデータを、次のように書いています。

> Authorization servers supporting both clients using mutual TLS and
> conventional clients MAY chose to isolate the server side mutual-TLS
> behavior to only clients intending to do mutual TLS, thus avoiding
> any undesirable effects it might have on conventional clients.
>
> — RFC 8705 §5

> mtls_endpoint_aliases
>    OPTIONAL.  A JSON object containing alternative authorization
>    server endpoints that, when present, an OAuth client intending to
>    do mutual TLS uses in preference to the conventional endpoints.
>
> — RFC 8705 §5

分けるかどうかは認可サーバーが選べ（MAY）、メタデータ `mtls_endpoint_aliases` は省略できます（OPTIONAL）。

この方針の下にあるケースは 1 つです。

1. [mTLS 用のエンドポイントを別のホストに置くとき](./mtls-endpoint-aliases/)：別名に対応するかどうかと、OP がどこまでを受け持つかを決めたケースです。上に引いた RFC 8705 §5 は、対応を MAY と OPTIONAL にしています。設定した別名をディスカバリに出し、URL の確認で別名も受ける案に、実装の前に合意しました。

## 合意

人の確認はまだです。
設定を OP の設定に置くことと、読む関数を共有のモジュールに置くことは、相談せずに決めました。
相談したのは、ケース 1 だけです。
ケース 1 の合意の言葉は「URL の確認で別名も受ける」です。
DPoP proof の `htu` と、クライアントアサーションの `aud` の 2 つをその確認として扱ったのは、実装での読み方です。

## 経緯

- PR #305 で、設定 `mtlsEndpointAliases` と、それを読む関数を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 11 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、検討事項が言い換えていた RFC 8705 §5 の定めに、原文の引用を足した。実装は変えていない。
