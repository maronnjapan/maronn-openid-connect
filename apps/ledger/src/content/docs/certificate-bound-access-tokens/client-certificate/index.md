---
title: "クライアント証明書の値を受け取る"
description: 機能 mtls を足し、TLS 終端が Client-Cert ヘッダーで渡したクライアント証明書の値を、生成するコードのどの関数がどう読むかと、その形を選んだ理由。
status: implemented
focus: [readCert]
prs: [305]
---

## このページを読む目的

この対応の土台になる、クライアント証明書の値の読み取りを読むページです。
機能 `mtls` をどの段に足したか、TLS 終端が渡した値をどの関数がどう読むかを、コードで示します。
[対応の全体](../) の図では、「クライアント証明書の値を読む」にあたります。
後の方針は、どれもここで読んだ値を使います。

## 判断してほしいこと

- 証明書の読み取りを、パッケージの中ではなく、利用者が書き換える生成コードに置く形でよいか。
- 読み取りを、値を取り出す関数と、値から証明書を読む関数の 2 つに分けたことでよいか。
- 形の正しくない `Client-Cert` ヘッダーを、エラーにせず、証明書が無いものとして扱うことでよいか。
- 証明書の値に、後から `der` を足したことでよいか。`x5tS256` と `chainVerified` は合意した形のままですが、`der` は人の確認がまだです。

どこから証明書を受け取るかの判断は、「検討事項」のケースで、実装の前に合意しています。

## いま見ているところ

図の「クライアント証明書の値を読む」です。
図では、トークンエンドポイントの流れの中に 1 つだけ描きましたが、同じ読み取りを、UserInfo エンドポイントの検査も呼びます。
手前には TLS 終端があり、ハンドシェイクで受け取った証明書を、リクエストのヘッダーに入れて OP へ渡します。
後には、読んだ値を使う 2 つの方針が続きます。
トークンを束縛する [方針 2](../bind-access-token/) と、束縛を確かめる [方針 3](../verify-at-userinfo/) です。

## 実装

### 機能 `mtls` を、拡張の段に足す

CLI の機能の一覧に `mtls` を足しました。
`--enable mtls` を付けたときだけ生成する、拡張の段の機能です。

```ts title="packages/cli/src/registry.ts（抜粋）"
export const EXTENSION_FEATURES = ['google-login', 'dpop', 'mtls'] as const;
```

段は、DPoP と同じ「拡張」にしました。
コードは、パッケージを足さず、すべて生成する OP の `features/mtls/`（Next.js は `_oidc-provider/features/mtls/`）に置きます。
使うのは Web Crypto だけなので、エッジのランタイムでも動きます。

パッケージの中に置く形は採りませんでした。
証明書の受け取り方は TLS 終端ごとに違い、利用者が自分の環境に合わせて書き換える部分だからです。
生成するコードにあれば、利用者はそのファイルを直すだけで済みます。

機能は既定で無効です。
`--enable mtls` を付けずに生成した OP には、`features/mtls/` も、パイプラインの mTLS のブロックもありません。

### リクエストから、ヘッダーの値だけを取り出す

読み取りは 2 つの関数に分けました。
1 つ目の `mtlsRequestOf()` は、リクエストから、mTLS の検査が読む値を取り出すだけの関数です。

```ts title="apps/hono/src/oidc-provider/features/mtls/request.ts（抜粋）"
export function mtlsRequestOf(request: Request): MtlsRequestInput {
  return { clientCert: request.headers.get('Client-Cert'), dpop: request.headers.get('DPoP') };
}
```

取り出すのは、`Client-Cert` ヘッダーと `DPoP` ヘッダーの値です。
値は確かめず、ヘッダーが無ければ `null` にします。
`DPoP` ヘッダーは、証明書束縛を登録したクライアントが DPoP proof を送ったかどうかを見分けるためだけに取り出します。
その使い方は [方針 2](../bind-access-token/) で扱います。

値を取り出すだけの関数を分けるのは、DPoP の機能の `dpopProofOf()`（`apps/hono/src/oidc-provider/features/dpop/request.ts`）と同じ形です。
パイプラインのブロックは、リクエストそのものではなく、取り出した値をステップへ渡します。
証明書が別の場所（別の形のヘッダー、Cloudflare Workers の `request.cf.tlsClientAuth` など）から届く環境では、利用者はこの関数と、次の `readClientCertificate()` を書き換えます。

### 取り出した値から、証明書の値を作る

2 つ目の `readClientCertificate()` が、取り出した値から、証明書の値を作ります。
返す値の形は、次のとおりです。

```ts title="apps/hono/src/oidc-provider/features/mtls/certificate.ts（抜粋）"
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

証明書があるときは、`x5tS256` を必ず持ちます。
証明書が無いときは、値そのものがありません（`undefined`）。
`chainVerified` は、この対応では読む処理がありません。
読むのは、後の対応 [PKI の証明書でクライアントを認証する](../../tls-client-auth/) です。
`der` も、その対応で足したメンバーで、SAN の照合だけが読みます。

読み取りの本体は、次の 3 つの関数です。

```ts title="apps/hono/src/oidc-provider/features/mtls/certificate.ts（抜粋）"
/** A Byte Sequence of Structured Field Values (RFC 8941 §3.3.5): base64 between two colons. */
const BYTE_SEQUENCE = /^:([A-Za-z0-9+/]*={0,2}):$/;

// …

export async function readClientCertificate(input: MtlsRequestInput): Promise<ClientCertificate | undefined> {
  const der = decodeClientCertHeader(input.clientCert);
  if (der === undefined) return undefined;
  return { x5tS256: await certificateThumbprintOf(der), chainVerified: false, der };
}

// …

export function decodeClientCertHeader(value: string | null): Uint8Array<ArrayBuffer> | undefined {
  const match = BYTE_SEQUENCE.exec((value ?? '').trim());
  if (match === null || match[1] === undefined) return undefined;
  let binary: string;
  try {
    binary = atob(match[1]);
  } catch {
    return undefined;
  }
  if (binary === '') return undefined;
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

// …

export async function certificateThumbprintOf(der: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', der));
  let binary = '';
  for (const byte of digest) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
```

`decodeClientCertHeader()` は、RFC 9440 の `Client-Cert` ヘッダーの形を読みます。
値は、証明書の DER を base64 にして、両側をコロンで囲んだものです。
前後の空白は無視します。
ヘッダーが無いとき、二つの値を並べたもの、base64 として読めないもの、中身が空のものには、`undefined` を返します。

`certificateThumbprintOf()` は、Web Crypto で DER の SHA-256 を求め、パディングのない base64url にします。
この値が、トークンの `cnf` の `x5t#S256` になります。

`readClientCertificate()` は、`chainVerified` を常に `false` にします。
RFC 9440 には、TLS 終端がチェーンを検証したかどうかを伝える方法が無いからです。

形の正しくないヘッダーを、エラーにはしませんでした。
ヘッダーを読めないリクエストは、証明書を提示しなかったリクエストと同じに扱い、証明書が要るかどうかは、値を使う側が決めます。
証明書束縛を登録したクライアントなら、[方針 2](../bind-access-token/) のブロックが、証明書の無いリクエストとして拒否します。

証明書の中身（X.509）を解析する形も採りませんでした。
この対応で要るのは DER の SHA-256 だけで、署名もチェーンも OP は検証しないからです。

### 値を読むのは、検査をするステップである

`readClientCertificate()` を呼ぶのは、値を使うステップです。
パイプラインは、`mtlsRequestOf(request)` で取り出した値をステップへ渡し、ステップが要るときにだけ読みます。
この対応で呼ぶのは、次の 2 つです。

- トークンを束縛するステップ `bindClientCertificate()`（`apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts`）。[方針 2](../bind-access-token/) で扱います。
- UserInfo エンドポイントの検査のステップ `verifyCertificateBoundUserInfoAccess()`（`apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts`）。[方針 3](../verify-at-userinfo/) で扱います。

後の対応で足したクライアント認証（`apps/hono/src/oidc-provider/features/mtls/client-auth.ts`）も、同じ関数を呼びます。

Next.js の OP は、同じ 2 つのファイルを `apps/nextjs/src/app/_oidc-provider/features/mtls/request.ts` と `apps/nextjs/src/app/_oidc-provider/features/mtls/certificate.ts` に、同じ関数名で持ちます。
利用者向けの書き換え方は、`docs/library-document/src/content/docs/guides/mtls.md` の「ほかの受け取り方に変える」に書きました。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [クライアント証明書の値を受け取るとき](./client-certificate-source/)：上の 2 つの関数が、どこから証明書を受け取り、何を自分で確かめないかを決めたケースです。RFC 8705 は、TLS 終端からの渡し方を範囲の外としています。RFC 9440 の `Client-Cert` ヘッダーだけを既定にする案に、実装の前に合意しました。

## 合意

人の確認はまだです。
機能の段、関数の分け方、読めないヘッダーの扱い、証明書の中身を解析しないことは、相談せずに決めました。
相談したのは、ケース 1 だけです。

## 経緯

- PR #305 で、機能 `mtls` と、証明書の値の読み取りを実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 同じ PR の、[PKI の証明書でクライアントを認証する対応](../../tls-client-auth/) で、読み取りの関数が返す値に `der` を足した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、対応の「実装の計画」の項目 1、2 と、対応とケースの「実装」から、このページを書き起こした。実装は変えていない。
