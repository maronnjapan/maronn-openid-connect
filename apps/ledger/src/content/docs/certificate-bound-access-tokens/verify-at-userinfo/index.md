---
title: "UserInfo エンドポイントで束縛を確かめる"
description: 証明書に束縛したアクセストークンが使われるときに、UserInfo エンドポイントのどのブロックが、束縛した証明書と提示された証明書を比べるか。
status: implemented
focus: [userinfo, claims, userinfoError]
prs: [305]
---

## このページを読む目的

[方針 2](../bind-access-token/) が証明書に束縛したアクセストークンが、使われるときにどう確かめられるかを読むページです。
束縛は、発行するだけでは意味を持ちません。
トークンを受け取る側が、同じ証明書を提示したリクエストだけに使わせて、はじめて送信者制約になります。
この OP が自分で持つ保護されたリソースは UserInfo エンドポイントなので、そこに足した検査を、コードで示します。

## 判断してほしいこと

- 検査のブロックを、アクセストークンをストアから取得した後、クレームを決める前に置く並びでよいか。
- 束縛した証明書を、JWT のクレームではなく、保存したレコードの `cnf` から読むことでよいか。
- 証明書に束縛していないトークンには、証明書が提示されていても何も確かめないことでよいか。

拒否するときのステータスとエラーコードは、仕様が決めていると見立てました。
その見立ては、「検討事項」のケースで確かめてください。

## いま見ているところ

図のいちばん下、UserInfo エンドポイントの分かれ道と、その先の 2 つの箱です。
手前では、[方針 2](../bind-access-token/) が、アクセストークンのレコードに `cnf` の `x5t#S256` を保存しています。
この方針は、その値を読み、[方針 1](../client-certificate/) の読み取りで得たリクエストの証明書と比べます。

## 実装

### 検査のブロックを、アクセストークンを取得した後に置く

UserInfo エンドポイントの処理は、`userinfo()` に上から順に並んでいます。
この対応で足したのは、`[verify-certificate-bound-access-token]` のブロックです。

```ts title="apps/hono/src/oidc-provider/endpoints/userinfo/pipeline.ts（抜粋）"
    // [resolve-access-token] アクセストークンを取得して検証する — OIDC Core 1.0 §5.3.1 / RFC 6750 §3.1 / RFC 9068 §4
    const tokenInfo = await resolveUserInfoToken(deps, accessToken);

    // [verify-dpop-access-token] (feature: dpop) トークンを束縛した鍵と提示の仕方を照らし合わせる — RFC 9449 §7.1 / §7.2
    verifyDpopUserInfoAccess(tokenInfo, dpopJkt);

    // [verify-certificate-bound-access-token] (feature: mtls) トークンを束縛した証明書と提示された証明書を照らし合わせる — RFC 8705 §3
    await verifyCertificateBoundUserInfoAccess(tokenInfo, mtlsRequestOf(request));

    // [resolve-claims] トークンで開示できるクレームを決める — OIDC Core 1.0 §5.4 / §5.5
    const claims = await resolveUserInfoResponseClaims(deps, tokenInfo);
```

`tokenInfo` は、`[resolve-access-token]` が取得した、提示されたアクセストークンの情報です。
保存したレコードから取得するので、[方針 2](../bind-access-token/) が保存した `cnf` を持ちます。
束縛した証明書はこの値にあるので、取得した後でなければ確かめられません。
クレームを決める前に置いたのは、束縛に合わないリクエストに、クレームを読む処理をさせないためです。
DPoP の束縛を確かめるブロックの、すぐ後に並べました。

### ステップは、束縛していないトークンには証明書を読まない

ブロックが呼ぶステップは、`verifyCertificateBoundUserInfoAccess()` です。

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts（抜粋）"
export async function verifyCertificateBoundUserInfoAccess(tokenInfo: AccessTokenInfo, input: MtlsRequestInput): Promise<void> {
  const boundThumbprint = readCertificateThumbprint(tokenInfo);
  if (boundThumbprint === undefined) return;
  try {
    validateCertificateBoundAccessToken(boundThumbprint, await readClientCertificate(input));
  } catch (error) {
    throw userInfoEndpointErrorOf(error);
  }
}
```

最初に、`tokenInfo` の `cnf` から、束縛した証明書の SHA-256 を読みます。
値が無ければ、そのトークンは証明書に束縛されていないので、証明書を読まずに戻ります。
束縛していないトークンと、DPoP の鍵に束縛したトークンは、ここを素通りし、これまでどおり扱われます。

値があれば、リクエストの証明書を読んで比べます。
読むのと比べるのは、`binding.ts` の次の 2 つの関数です。

```ts title="apps/hono/src/oidc-provider/features/mtls/binding.ts（抜粋）"
export function readCertificateThumbprint(record: unknown): string | undefined {
  if (typeof record !== 'object' || record === null) return undefined;
  const cnf = (record as { cnf?: unknown }).cnf;
  if (typeof cnf !== 'object' || cnf === null) return undefined;
  const thumbprint = (cnf as Record<string, unknown>)[CERTIFICATE_THUMBPRINT_MEMBER];
  return typeof thumbprint === 'string' ? thumbprint : undefined;
}

// …

export function validateCertificateBoundAccessToken(
  boundThumbprint: string | undefined,
  certificate: ClientCertificate | undefined,
): void {
  if (boundThumbprint === undefined) return;
  if (certificate === undefined) {
    throw new MtlsError('invalid_token', 'The access token is bound to a client certificate, but no client certificate was presented');
  }
  if (certificate.x5tS256 !== boundThumbprint) {
    throw new MtlsError('invalid_token', 'The access token is bound to a different client certificate');
  }
}
```

`readCertificateThumbprint()` は、レコードの型を信じずに、形を確かめながら読みます。
レコードはストアから読んだ値だからです。
`cnf` が無いとき、`cnf` の `x5t#S256` が文字列でないときは、`undefined` を返します。

`validateCertificateBoundAccessToken()` は、証明書が無いリクエストと、別の証明書を提示したリクエストを、どちらも `invalid_token` で拒否します。
比べるのは、証明書の SHA-256 の文字列です。

この関数は、証明書束縛のアクセストークンを定める RFC 8705 §3 の、次の文にあたります。

> The protected resource MUST obtain, from its TLS implementation
> layer, the client certificate used for mutual TLS and MUST verify
> that the certificate matches the certificate associated with the
> access token.  If they do not match, the resource access attempt MUST
> be rejected with an error, per [RFC6750], using an HTTP 401 status
> code and the "invalid_token" error code.
>
> — RFC 8705 §3

保護されたリソースは、リクエストの証明書がアクセストークンに結び付いた証明書と同じかを確かめ、同じでなければ、401 の `invalid_token` で拒否しなければなりません。

束縛した証明書を保存したレコードから読むので、アクセストークンが JWT でなくても確かめられます。
JWT のクレームを読む形にすると、不透明な文字列のトークンを発行する設定の OP で、束縛を確かめられなくなります。

### 検査の失敗を、UserInfo エンドポイントのエラーに変える

機能のエラー（`MtlsError`）は、ステップが、UserInfo エンドポイントのエラーに変えて投げ直します。

```ts title="apps/hono/src/oidc-provider/features/mtls/error-responses.ts（抜粋）"
export function userInfoEndpointErrorOf(error: unknown): unknown {
  if (!isMtlsError(error) || error.error !== 'invalid_token') return error;
  return new UserInfoEndpointError(
    { status: 401, body: { error: error.error, error_description: error.errorDescription } },
    { error: error.error, errorDescription: error.errorDescription },
  );
}
```

`UserInfoEndpointError` は、UserInfo エンドポイントがもともと持つエラーの型です。
パイプラインの `catch` が呼ぶ `respondUserInfoError()` が、ほかの `invalid_token` と同じに、401 の応答にし、リクエストがトークンを提示したスキームの `WWW-Authenticate` のチャレンジにエラーを入れます。
そのため、パイプラインに mTLS のための `catch` は足していません。
Bearer のスキームで提示されたトークンには、`Bearer` のチャレンジに `error="invalid_token"` が付きます。

Next.js の OP は、同じステップを `apps/nextjs/src/app/_oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts` に持ち、`apps/nextjs/src/app/userinfo/route.ts` の同じ位置に、同じブロックを足しました。

この OP が束縛を確かめるのは、自分の UserInfo エンドポイントだけです。
OP の外のリソースサーバーには、[方針 2](../bind-access-token/) で見たとおり、アクセストークンの `cnf` と、イントロスペクションのレスポンスの `cnf` で束縛を伝えます。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [証明書束縛のアクセストークンが、束縛した証明書なしで使われたとき](./certificate-bound-access-token-without-its-certificate/)：上の `validateCertificateBoundAccessToken()` の拒否です。確かめることと、401 の `invalid_token` で拒否することは、上に引いた RFC 8705 §3 が MUST で決めていると見立て、相談せずに実装しました。人の確認はまだです。

## 合意

人の確認はまだです。
ブロックの位置、束縛をレコードから読むこと、束縛していないトークンに何も確かめないことは、相談せずに決めました。
ケース 1 も、仕様どおりと見立てて相談していません。

## 経緯

- PR #305 で、ブロック `[verify-certificate-bound-access-token]` を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 8 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、照合の関数の説明に、それが実装する RFC 8705 §3 の原文を引いた。実装は変えていない。
