---
title: "証明書の値に DER を足し、SAN を読む"
description: 証明書の値に証明書の DER を足し、そこから SAN の拡張の 4 種類の項目だけを読む読み取りの実装。
status: implemented
focus: [read, names]
prs: [305]
---

## このページを読む目的

証明書の SAN を、OP がどこから、どこまで読んでいるかを読むページです。
`tls_client_auth` は、証明書の SAN を、クライアントの登録した主体と比べます。
比べるには、OP が証明書の中身から SAN を取り出せなければなりません。
このページは、そのために証明書の値に足したメンバーと、SAN だけを読む読み取りを、コードで示します。
読んだ SAN をどう比べるかは、次の [方針 2](../match-subject/) が扱います。

## 判断してほしいこと

- 証明書の値（`ClientCertificate`）に、証明書の DER を、省略できるメンバー `der` として足した形でよいか。`x5tS256` と `chainVerified` は変えていない。
- X.509 のライブラリを足さず、SAN の拡張までだけを辿る読み取りを書いた形でよいか。ライブラリを足さなかった理由は、はじめの記録に書かれていない。
- 読めない証明書と、SAN の拡張を二つ持つ証明書を、エラーにせず「SAN を持たない証明書」として扱うことでよいか。その証明書では、クライアントは認証されない。

## いま見ているところ

図の「リクエストの証明書の値を受け取る」と「証明書の DER から SAN を読む」です。
手前では、クライアントが主体を登録しています（[方針 3](../subject-metadata/) が扱います）。
二つの箱の間には、チェーンを検証済みと伝えられたかの分かれ道があり、SAN を読むのは、伝えられた証明書だけです。
その分かれ道と、読んだ SAN の照合は、方針 2 が扱います。

## 実装

### 証明書の値に、証明書の DER を足す

OP は、TLS 終端が渡す証明書を、証明書の値 `ClientCertificate` として読みます。
この値に、省略できるメンバー `der` を足しました。

```ts title="apps/hono/src/oidc-provider/features/mtls/certificate.ts（ClientCertificate）"
/** The client certificate of a request. A request without a certificate has no value at all. */
export interface ClientCertificate {
  /**
   * The SHA-256 of the DER of the certificate, base64url without padding:
   * the value of the x5t#S256 confirmation method (RFC 8705 §3.1). Always
   * present, for a self-signed certificate as for any other.
   */
  readonly x5tS256: string;
  /**
   * Whether the TLS terminator validated the chain of the certificate
   * against its trusted certificate authorities. The reader of the
   * Client-Cert header always says false, because RFC 9440 has no way to
   * tell; only tls_client_auth reads it (RFC 8705 §2.1).
   */
  readonly chainVerified: boolean;
  /**
   * The DER of the certificate, when the terminator hands the certificate
   * itself over. Only tls_client_auth reads it, for the subject alternative
   * names of the certificate (x509.ts): without it, no client authenticates
   * with tls_client_auth.
   */
  readonly der?: Uint8Array;
}
```

SAN は証明書の中身にあるので、証明書の SHA-256（`x5tS256`）からは読めません。
そこで、証明書そのものを `der` で渡します。
`der` を読むのは、`tls_client_auth` の照合だけです。
`der` を渡さない読み取りに書き換えた OP では、`tls_client_auth` のクライアントは認証できません。

証明書の値の形は、前の対応で人と合意したものです。
そのケース [クライアント証明書の値を受け取るとき](../../certificate-bound-access-tokens/client-certificate/client-certificate-source/) が決めた `x5tS256` と `chainVerified` は、変えていません。

既定の読み取りは、`Client-Cert` ヘッダーから取り出した DER を、そのまま `der` に入れます。

```ts title="apps/hono/src/oidc-provider/features/mtls/certificate.ts（readClientCertificate）"
export async function readClientCertificate(input: MtlsRequestInput): Promise<ClientCertificate | undefined> {
  const der = decodeClientCertHeader(input.clientCert);
  if (der === undefined) return undefined;
  return { x5tS256: await certificateThumbprintOf(der), chainVerified: false, der };
}
```

この対応で足したのは、返す値の最後の `der` だけです。
ヘッダーの値から DER を取り出す `decodeClientCertHeader()` と、`chainVerified` に常に `false` を入れることは、前の対応のときのままです。
読み取りの関数は、これまでどおり証明書の中身を解析しません。
`chainVerified` の既定の値が `false` でよいかは、方針 2 のケースが扱います。

### SAN の拡張まで、証明書の DER を辿る

SAN は、証明書の拡張 `subjectAltName`（OID 2.5.29.17）に入っています。
`features/mtls/x509.ts` に、証明書の DER を、この拡張まで辿る読み取りを書きました。
辿るのに使う DER のタグと、OID の中身は、定数にしてあります。

```ts title="apps/hono/src/oidc-provider/features/mtls/x509.ts（定数）"
/** The tag of a SEQUENCE. */
const SEQUENCE = 0x30;
/** The tag of an OBJECT IDENTIFIER. */
const OBJECT_IDENTIFIER = 0x06;
/** The tag of an OCTET STRING. */
const OCTET_STRING = 0x04;
/** The tag of the extensions of a TBSCertificate: [3] EXPLICIT (RFC 5280 §4.1). */
const EXTENSIONS = 0xa3;
/** The content of the OBJECT IDENTIFIER of subjectAltName, 2.5.29.17 (RFC 5280 §4.2.1.6). */
const SUBJECT_ALT_NAME = [0x55, 0x1d, 0x11] as const;
/** The tags of the GeneralName choices read (RFC 5280 §4.2.1.6): [1] rfc822Name, [2] dNSName, [6] uniformResourceIdentifier, [7] iPAddress. */
const RFC822_NAME = 0x81;
const DNS_NAME = 0x82;
const UNIFORM_RESOURCE_IDENTIFIER = 0x86;
const IP_ADDRESS = 0x87;
```

`subjectAltNameOf()` が、証明書の先頭から SAN の拡張までを辿り、拡張の中の項目を返します。

```ts title="apps/hono/src/oidc-provider/features/mtls/x509.ts（subjectAltNameOf）"
function subjectAltNameOf(der: Uint8Array): readonly DerElement[] | undefined {
  const certificate = readDerElement(der, 0, der.length);
  if (certificate === undefined || certificate.tag !== SEQUENCE || certificate.end !== der.length) return undefined;
  const tbsCertificate = readDerElement(der, certificate.start, certificate.end);
  if (tbsCertificate === undefined || tbsCertificate.tag !== SEQUENCE) return undefined;
  const wrapper = childrenOf(der, tbsCertificate)?.find((element) => element.tag === EXTENSIONS);
  if (wrapper === undefined) return undefined;
  const extensions = readDerElement(der, wrapper.start, wrapper.end);
  if (extensions === undefined || extensions.tag !== SEQUENCE || extensions.end !== wrapper.end) return undefined;

  const values: DerElement[] = [];
  for (const extension of childrenOf(der, extensions) ?? []) {
    const members = extension.tag === SEQUENCE ? childrenOf(der, extension) : undefined;
    const identifier = members?.[0];
    const value = members?.[members.length - 1];
    if (identifier === undefined || value === undefined || identifier.tag !== OBJECT_IDENTIFIER) continue;
    if (!sameBytes(der.subarray(identifier.start, identifier.end), SUBJECT_ALT_NAME)) continue;
    if (value.tag !== OCTET_STRING) return undefined;
    values.push(value);
  }
  const [value, ...others] = values;
  if (value === undefined || others.length > 0) return undefined;

  const generalNames = readDerElement(der, value.start, value.end);
  if (generalNames === undefined || generalNames.tag !== SEQUENCE || generalNames.end !== value.end) return undefined;
  return childrenOf(der, generalNames);
}
```

証明書（Certificate）の最初の要素が、署名される本体（TBSCertificate）です。
その中から、`[3]` のタグが付いた拡張の並びを探し、OID が 2.5.29.17 の拡張を集めます。
拡張の値は OCTET STRING で、その中身が、項目（GeneralName）の並びです。

この関数は、次のときに `undefined` を返します。

- 証明書の全体が、一つの SEQUENCE でない。後ろに余りのバイトがある証明書も、ここで外れます（`certificate.end !== der.length`）。
- 拡張の並びが無い。
- `subjectAltName` の拡張が無い、または二つ以上ある（`others.length > 0`）。
- 拡張の値が OCTET STRING でない、またはその中身が一つの SEQUENCE でない。

拡張を二つ以上持つ証明書を読まないのは、証明書の拡張を定める RFC 5280 §4.2 が同じ拡張を二つ持つことを禁じていて、どちらを読むかで結果が変わるためです。

> A certificate MUST NOT include more
> than one instance of a particular extension.
>
> — RFC 5280 §4.2

辿るのは SAN の拡張までです。
署名、有効期限、主体の DN、ほかの拡張は読みません。
証明書を検証するのは OP の前の TLS 終端で、OP は、その証明書から名前を読み出すだけだからです。

X.509 のライブラリを足して、証明書の全体を解析する形は採りませんでした。
はじめの記録には「X.509 のライブラリは足さず、Web 標準の API だけで書きました」とあり、理由は書かれていません。
このファイルが使うのは、型付き配列だけです。

### DER の要素を一つ読む

`subjectAltNameOf()` が呼ぶ `readDerElement()` は、要素のタグと長さを読み、中身の始まりと終わりの位置を返します。

```ts title="apps/hono/src/oidc-provider/features/mtls/x509.ts（readDerElement）"
function readDerElement(bytes: Uint8Array, offset: number, limit: number): DerElement | undefined {
  if (offset + 2 > limit) return undefined;
  const tag = bytes[offset] as number;
  if ((tag & 0x1f) === 0x1f) return undefined;
  const first = bytes[offset + 1] as number;
  let start = offset + 2;
  let length = first;
  if (first >= 0x80) {
    const count = first & 0x7f;
    if (count === 0 || count > 4 || start + count > limit) return undefined;
    length = 0;
    for (let index = 0; index < count; index += 1) length = length * 256 + (bytes[start + index] as number);
    start += count;
  }
  const end = start + length;
  if (end > limit) return undefined;
  return { tag, start, end };
}
```

次の要素は、`undefined` にします。

- タグと長さを読むだけのバイトが残っていない。
- タグが複数バイトである（`(tag & 0x1f) === 0x1f`）。
- 長さが、長さを決めない形（0x80）か、4 バイトを超える長さで書かれている。
- 中身が、親の要素の終わり（`limit`）を超える。

同じファイルの `childrenOf()` は、要素の中身をこの関数で順に読み、途中の要素を読めなければ、読めた分も返しません。
そのため、途中で切れた証明書や、長さの合わない証明書は、SAN の拡張に行き着く前に `undefined` になります。

### 4 種類の項目を取り出す

外から呼ぶ関数は `readSubjectAlternativeNames()` です。
`subjectAltNameOf()` が返した項目を、種類ごとに分けて返します。

```ts title="apps/hono/src/oidc-provider/features/mtls/x509.ts（readSubjectAlternativeNames）"
export function readSubjectAlternativeNames(der: Uint8Array): SubjectAlternativeNames {
  const dns: string[] = [];
  const uri: string[] = [];
  const ip: Uint8Array[] = [];
  const email: string[] = [];
  const names = subjectAltNameOf(der);
  for (const name of names ?? []) {
    const content = der.subarray(name.start, name.end);
    if (name.tag === IP_ADDRESS) {
      if (content.length === 4 || content.length === 16) ip.push(content.slice());
      continue;
    }
    const target = name.tag === DNS_NAME ? dns : name.tag === UNIFORM_RESOURCE_IDENTIFIER ? uri : name.tag === RFC822_NAME ? email : undefined;
    if (target === undefined) continue;
    const text = asciiOf(content);
    if (text !== undefined) target.push(text);
  }
  return { dns, uri, ip, email };
}
```

読むのは、`rfc822Name`（メールアドレス）、`dNSName`、`uniformResourceIdentifier`、`iPAddress` の 4 種類です。
クライアントが主体として登録できる SAN の種類が、この 4 つだからです（方針 3）。
ほかの種類の項目（`otherName`、`directoryName` など）は、読み飛ばします。

文字列の 3 種類は、中身をそのままの文字列で返します。
0x7f を超えるバイトを含む項目は、同じファイルの `asciiOf()` が `undefined` を返すので、読み飛ばします。
`iPAddress` は、4 バイト（IPv4）か 16 バイト（IPv6）の項目だけを、バイト列のまま返します。

SAN を辿れなかった証明書（`subjectAltNameOf()` が `undefined`）には、どの種類も空の値を返します。
エラーは投げません。
SAN を持たない証明書は、どの主体とも一致しないので、その証明書ではクライアントは認証されません。
拒否の応答（`invalid_client`）は、照合の結果が無いリクエストとして、後のクライアント認証のステップが返します。

Next.js は、同じ 2 つのファイルを `apps/nextjs/src/app/_oidc-provider/features/mtls/certificate.ts` と `apps/nextjs/src/app/_oidc-provider/features/mtls/x509.ts` に持ちます。

## 検討事項

この方針の下にケースはありません。
提示された証明書の SAN を、登録した主体とどう比べるかは、方針 2 のケースが RFC 8705 の条文から決めています。
このページのコードが決める振る舞い（読めない証明書、SAN の拡張が無い証明書、二つ持つ証明書、ASCII でない項目、4 バイトでも 16 バイトでもない iPAddress を、認証に使わないこと）も、そのケース [tls_client_auth のクライアントが証明書を提示したとき](../match-subject/subject-alternative-name/) が、照合の仕方と一緒に記録しています。
ここで読んだ SAN は、照合で比べられて初めて OP の応答になるので、読み取りだけを切り出したケースは作りませんでした。

## 合意

人の確認はまだです。
`der` を省略できるメンバーとして足したこと、X.509 のライブラリを足さないこと、読めない証明書を SAN を持たないものとして扱うことは、相談せずに決めました。
この方針の下に、相談したケースはありません。

## 経緯

- PR #305 で、証明書の値に `der` を足し、既定の読み取りが `Client-Cert` ヘッダーの DER を入れるようにした。`features/mtls/x509.ts` に、SAN の拡張を読む `readSubjectAlternativeNames()` を書いた。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 2、3 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、拡張を二つ持つ証明書を読まない理由に、RFC 5280 §4.2 の原文を引いた。仕様の写しに RFC 5280 を足した。検討事項は、条文を引いているケースを指すだけにした。実装は変えていない。
