---
title: "チェーンの検証の結果と SAN を、登録した主体と照合する"
description: チェーンを検証済みと伝えられた証明書の SAN を、クライアントが登録した主体と比べる照合の実装。
status: implemented
focus: [chain, match, authenticated, rejected]
prs: [305]
---

## このページを読む目的

提示された証明書を、何を確かめてから、何と比べて認証しているかを読むページです。
[方針 1](../read-subject-alternative-names/) で、証明書の DER から SAN を読めるようにしました。
このページは、その SAN を使う側です。
クライアント認証の前のブロックが呼ぶ関数に足した分岐と、チェーンの検証の結果、登録した主体、SAN を順に確かめる関数を、コードで示します。

## 判断してほしいこと

- `tls_client_auth` の照合を、前の対応が足したブロックの関数（`authenticateMtlsClient()`）の分岐として足し、パイプラインのブロックを増やさなかった形でよいか。
- 認証できないときに、エラーを投げず、結果なしで次へ進む形でよいか。拒否は、後のクライアント認証のステップに任せている。
- IP アドレスの文字列を読む関数（`parseIpAddress()`）が受け付ける書き方でよいか。ゾーン、角括弧、ポート、前後の空白、先頭に余分な 0 を付けた IPv4 の数は読まない。

チェーンを検証済みかどうかの既定の値と、SAN の比べ方は、「検討事項」の 2 つのケースが決めています。

## いま見ているところ

図の「チェーンを検証済みと伝えられたか」から、「SAN に、登録した主体と同じ項目があるか」、その先の「tls_client_auth で認証した結果を、クライアント認証のステップへ渡す」と「結果を渡さない」までです。
手前では、OP が証明書の値を受け取っています（方針 1）。
比べる相手の主体は、クライアントが登録したものです（[方針 3](../subject-metadata/) が、登録する側を扱います）。
後には、クライアント認証のステップと core の関数が続きます。

## 実装

### 前の対応のブロックの関数に、主体を照合する分岐を足す

クライアントを認証する 6 つのエンドポイントには、前の対応が、クライアント認証の前に mTLS のブロックを足しています。
どのブロックのステップも、同じ関数 `authenticateMtlsClient()` を呼びます。
ブロックの置き場所と 6 つのステップは、前の対応の方針のページ [証明書を登録と照合するブロックを、クライアント認証の前に置く](../../self-signed-tls-client-auth/match-registered-certificate/) がコードで示しています。

この対応は、ブロックもステップも足さず、この関数に `tls_client_auth` の分岐を足しました。
パイプラインのブロックの数と順序は、変えていません。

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

`pki` が、この対応で足した分岐です。
クライアントが登録した方法に `tls_client_auth` があるときだけ、`presentsRegisteredSubject()` を呼びます。
証明書が登録した主体を持っていれば、方法 `tls_client_auth` の結果を返します。

証明書の値を読み、`client_id` でクライアントの登録を引くところまでは、自己署名の照合と共通です。
分かれるのは、証明書を何と比べるかだけです。

両方の方法を登録したクライアントでは、`tls_client_auth` を先に確かめます。
自己署名の照合は `jwks_uri` を取得することがあり、先に主体で認証できれば、取得せずに済むためです。
主体が合わなければ、続けて、登録した証明書と比べます。
どちらかに通れば認証します。

どれにも通らなければ、`undefined` を返します。
エラーは投げません。
結果が無いリクエストを拒否するかどうかは、後のクライアント認証のステップと core の関数が決めます。
`tls_client_auth` だけを登録したクライアントのリクエストは、ほかの認証情報を持たないので、`invalid_client`（401）で拒否されます。
どの関数がどう拒否するかは、前の対応の方針のページ [core が、証明書での認証の結果を受け取る](../../self-signed-tls-client-auth/auth-method-in-core/) がコードで示していて、この対応では変えていません。

### チェーンの検証の結果、登録した主体、証明書の DER の順に確かめる

分岐が呼ぶ `presentsRegisteredSubject()` は、`features/mtls/subject.ts` に書きました。

```ts title="apps/hono/src/oidc-provider/features/mtls/subject.ts（presentsRegisteredSubject）"
export function presentsRegisteredSubject(client: TokenClientInfo, certificate: ClientCertificate): boolean {
  if (certificate.chainVerified !== true) return false;
  const subject = registeredCertificateSubjectOf(client);
  if (subject === undefined || certificate.der === undefined) return false;
  return matchesRegisteredSubject(subject, readSubjectAlternativeNames(certificate.der));
}
```

最初に確かめるのは、証明書の値の `chainVerified` です。
`true` でなければ、主体も SAN も読まずに `false` を返します。
`tls_client_auth` は、検証済みのチェーンに頼る方法だからです。
PKI の方法を定める RFC 8705 §2.1 が、次のように書いています。

> It relies on a validated
> certificate chain [RFC5280] and a single subject distinguished name
> (DN) or a single subject alternative name (SAN) to authenticate the
> client.  Only one subject name value of any type is used for each
> client.
>
> — RFC 8705 §2.1

OP はチェーンを自分では検証しないので、証明書の値を渡す側（`readClientCertificate()`）が `true` と伝えた証明書だけを比べます。

既定の読み取りは、常に `false` を返します（方針 1 のコード）。
そのため、生成したままの OP では、ここで必ず `false` になり、`tls_client_auth` で認証できるクライアントはありません。
使う利用者は、TLS 終端がチェーンを検証できた証明書にだけ `true` を返すように、読み取りの関数を書き換えます。

次に、クライアントが登録した主体と、証明書の値の `der` を確かめます。
主体をちょうど一つ登録していないクライアントと、`der` の無い証明書の値には、`false` を返します。
最後に、方針 1 の `readSubjectAlternativeNames()` で SAN を読み、登録した主体と比べます。

自己署名の照合（`presentsRegisteredCertificate()`）は、`chainVerified` を読みません。

### 登録した主体を読む

主体の種類、`RegisteredClient` のメンバー、メタデータの名前の対応は、一つの表にしてあります。

```ts title="apps/hono/src/oidc-provider/features/mtls/subject.ts（主体の種類）"
/** The kinds of subject alternative name a client registers its subject as (RFC 8705 §2.1.2). */
export type CertificateSubjectKind = 'dns' | 'uri' | 'ip' | 'email';

/** The subject a client registered: the kind of subject alternative name, and the value expected in the certificate. */
export interface CertificateSubject {
  readonly kind: CertificateSubjectKind;
  readonly value: string;
}

/**
 * The subject of each kind: the member of RegisteredClient (config.ts) and
 * the name of the client metadata (RFC 8705 §2.1.2) it is registered with.
 */
export const CERTIFICATE_SUBJECT_METADATA = [
  { kind: 'dns', member: 'tlsClientAuthSanDns', metadata: 'tls_client_auth_san_dns' },
  { kind: 'uri', member: 'tlsClientAuthSanUri', metadata: 'tls_client_auth_san_uri' },
  { kind: 'ip', member: 'tlsClientAuthSanIp', metadata: 'tls_client_auth_san_ip' },
  { kind: 'email', member: 'tlsClientAuthSanEmail', metadata: 'tls_client_auth_san_email' },
] as const satisfies readonly { kind: CertificateSubjectKind; member: keyof RegisteredClient; metadata: string }[];
```

`registeredCertificateSubjectOf()` が、この表の種類ごとに、クライアントの登録から値を集めます。

```ts title="apps/hono/src/oidc-provider/features/mtls/subject.ts（registeredCertificateSubjectOf）"
export function registeredCertificateSubjectOf(client: TokenClientInfo): CertificateSubject | undefined {
  const registered = client as RegisteredClient & { registrationMetadata?: Readonly<Record<string, unknown>> };
  const subjects: { kind: CertificateSubjectKind; value: unknown }[] = [];
  for (const { kind, member, metadata } of CERTIFICATE_SUBJECT_METADATA) {
    const value: unknown = registered[member] ?? registered.registrationMetadata?.[metadata];
    if (value !== undefined && value !== null) subjects.push({ kind, value });
  }
  const [subject, ...others] = subjects;
  if (subject === undefined || others.length > 0) return undefined;
  return typeof subject.value === 'string' && subject.value !== '' ? { kind: subject.kind, value: subject.value } : undefined;
}
```

設定やデータベースに登録したクライアントは、主体を `RegisteredClient` のメンバー（`tlsClientAuthSanDns` など）で持ちます。
動的クライアント登録のクライアントは、登録したメタデータ（`registrationMetadata`）に、メタデータの名前（`tls_client_auth_san_dns` など）で持ちます。
この関数は、種類ごとに、メンバーの値を先に読み、無ければ登録したメタデータの値を読みます。

値を持つ種類がちょうど一つでないときと、その値が空でない文字列でないときは、`undefined` を返します。
主体のメタデータを定める RFC 8705 §2.1.2 が、主体をちょうど一つ使うことを求めているためです。

> A client using the
> "tls_client_auth" authentication method MUST use exactly one of the
> below metadata parameters to indicate the certificate subject value
> that the authorization server is to expect when authenticating the
> respective client.
>
> — RFC 8705 §2.1.2

主体の DN（`tls_client_auth_subject_dn`）は、この表に無いので、登録したメタデータにあっても読みません。

### SAN を、登録した主体と比べる

```ts title="apps/hono/src/oidc-provider/features/mtls/subject.ts（matchesRegisteredSubject）"
export function matchesRegisteredSubject(subject: CertificateSubject, names: SubjectAlternativeNames): boolean {
  if (subject.kind === 'ip') {
    const address = parseIpAddress(subject.value);
    return address !== undefined && names.ip.some((entry) => sameBytes(entry, address));
  }
  return names[subject.kind].includes(subject.value);
}
```

登録した種類と同じ種類の項目だけを比べます。
`dns`、`uri`、`email` は、証明書のその種類の項目に、登録した値と完全に同じ文字列があるか（`includes()`）を見ます。
大文字と小文字の違いは、違う値として扱います。
ワイルドカード（`*.example.com`）も展開しません。
同じ文字列が別の種類の項目にあっても、同じとしません。
証明書が同じ種類の項目を複数持つときは、どれか一つが同じなら、同じとします。

`ip` だけは、文字列ではなくバイト列で比べます。
登録した文字列を `parseIpAddress()` でバイト列に直し、証明書の `iPAddress` のバイト列と、`features/mtls/x509.ts` の `sameBytes()` で比べます。
RFC 8705 §2.1.2 が、`tls_client_auth_san_ip` の定義のなかで、IP アドレスをバイナリで比べると定めているためです。

> Per Section 8 of [RFC5952], the
> IP address comparison of the value in this parameter and the SAN
> entry in the certificate is to be done in binary format.
>
> — RFC 8705 §2.1.2

### IP アドレスの文字列を、バイト列に直す

`parseIpAddress()` は、コロンを含む文字列を IPv6 として、含まない文字列を IPv4 として読みます。

```ts title="apps/hono/src/oidc-provider/features/mtls/subject.ts（parseIpAddress、parseIpv4Address）"
export function parseIpAddress(text: string): Uint8Array | undefined {
  return text.includes(':') ? parseIpv6Address(text) : parseIpv4Address(text);
}

/**
 * IPv4 のアドレスの文字列（ドットで区切った 4 つの 10 進数）を 4 バイトに直して返す。読めないときは `undefined` を返す。
 */
function parseIpv4Address(text: string): Uint8Array | undefined {
  const parts = text.split('.');
  if (parts.length !== 4) return undefined;
  const bytes = new Uint8Array(4);
  for (const [index, part] of parts.entries()) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255) return undefined;
    bytes[index] = Number(part);
  }
  return bytes;
}
```

IPv4 は、ドットで区切った 4 つの 10 進数（0〜255）を、4 バイトに直します。
先頭に余分な 0 を付けた数（`01` など）は読みません。

```ts title="apps/hono/src/oidc-provider/features/mtls/subject.ts（parseIpv6Address）"
function parseIpv6Address(text: string): Uint8Array | undefined {
  const halves = text.split('::');
  if (halves.length > 2) return undefined;
  const compressed = halves.length === 2;
  const head = ipv6GroupsOf(halves[0] ?? '', !compressed);
  const tail = compressed ? ipv6GroupsOf(halves[1] ?? '', true) : [];
  if (head === undefined || tail === undefined) return undefined;
  const count = head.length + tail.length;
  if (compressed ? count > 7 : count !== 8) return undefined;
  const groups = [...head, ...new Array<number>(8 - count).fill(0), ...tail];
  const bytes = new Uint8Array(16);
  for (const [index, group] of groups.entries()) {
    bytes[index * 2] = group >> 8;
    bytes[index * 2 + 1] = group & 0xff;
  }
  return bytes;
}
```

IPv6 は、コロンで区切った 16 進数のグループを、16 バイトに直します。
`::` での省略を一か所だけ受け付けます。
グループを読む `ipv6GroupsOf()` は、1〜4 桁の 16 進数を、大文字と小文字を区別せずに読み、アドレスの末尾を IPv4 の形で書く書き方（`::ffff:192.0.2.1`）も受け付けます。
そのため、IPv6 の省略の仕方や大文字と小文字が違っても、同じアドレスなら同じバイト列になります。

IPv4 のアドレス（4 バイト）と、それを IPv6 に写したアドレス（16 バイト）は、長さが違うので、同じとしません。
ゾーン（`%eth0`）、角括弧、ポート、前後の空白を含む文字列は読めず、`undefined` になります。
読めない登録は、どの項目とも同じとしません。

Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls/client-auth.ts` と `apps/nextjs/src/app/_oidc-provider/features/mtls/subject.ts` に持ちます。

## 検討事項

この方針の下にあるケースは 2 つです。

1. [tls_client_auth のクライアントの証明書が、チェーンを検証済みと伝えられなかったとき](./unverified-chain/)：上の `presentsRegisteredSubject()` の最初の行（`chainVerified` の確認）と、既定の読み取りが `chainVerified` に入れる値から出た検討です。上に引いた RFC 8705 §2.1 は、この方法が検証済みのチェーンに頼ると定めますが、RFC 9440 は、TLS 終端が検証の結果を OP に伝える方法を定めていません。既定の読み取りが `false` を入れる案と `true` を入れる案を比べ、実装の前に、`false` を入れることで合意しました。
2. [tls_client_auth のクライアントが証明書を提示したとき](./subject-alternative-name/)：上の `matchesRegisteredSubject()` と、方針 1 の SAN の読み取りの振る舞いです。SAN の比べ方は RFC 8705 §2.1 と §2.1.2 が決めていて、選ぶ余地が無いと見立てたので、合意を待たずに実装しました。両方の方法を登録したクライアントの扱いも、このケースが記録しています。人の確認はまだです。

主体をちょうど一つ登録していないクライアントを認証しないことは、登録のときの扱いと一緒に、方針 3 のケースが RFC 8705 §2.1.2 から決めています。
そのケースは [tls_client_auth のクライアントが、証明書の主体を一つだけ登録していないとき](../subject-metadata/subject-not-exactly-one/) です。

照合を前の対応の関数の分岐として足したことと、認証できないときにエラーを投げずに結果なしで進むことは、ケースにしていません。
OP の応答は、上のケースが決めたとおり（認証できるか、`invalid_client` か）で、これらはそこへ至る実装の形だからです。
気になる点があれば、このページへの指摘として返してください。

## 合意

人の確認はまだです。
照合を前の対応の関数の分岐として足したこと、認証できないときに結果なしで進む形、IP アドレスの読み取りが受け付ける書き方は、相談せずに決めました。
相談したのは、ケース 1 だけです。

## 経緯

- PR #305 で、`authenticateMtlsClient()` に `tls_client_auth` の分岐を足し、`features/mtls/subject.ts` に、主体を照合する関数（`presentsRegisteredSubject()`、`registeredCertificateSubjectOf()`、`matchesRegisteredSubject()`、`parseIpAddress()`）を書いた。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 1、4 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、チェーンの確認、主体が一つであること、IP アドレスの比べ方の説明に、それぞれが実装する RFC 8705 §2.1 と §2.1.2 の原文を引いた。実装は変えていない。
