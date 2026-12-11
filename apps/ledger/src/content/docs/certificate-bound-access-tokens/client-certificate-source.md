---
title: "クライアント証明書の値を受け取るとき"
description: mTLS のクライアント認証と証明書束縛に使うクライアント証明書の値を、OP がどこから受け取り、何を自分で確かめないか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §6.5
  - RFC 9440 §2.2
  - RFC 9440 §4
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should read the certificate of the Client-Cert header of RFC 9440 Figure 2 and give the SHA-256 of its DER as x5tS256'
  - 'apps/hono/src/oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should give the SHA-256 of a self-signed certificate as x5tS256'
  - 'apps/hono/src/oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should never say the chain was verified'
  - 'apps/hono/src/oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should give no certificate when the request has no Client-Cert header'
  - 'apps/hono/src/oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should give no certificate when the Client-Cert header is %s'
  - 'apps/nextjs/src/app/_oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should read the certificate of the Client-Cert header of RFC 9440 Figure 2 and give the SHA-256 of its DER as x5tS256'
  - 'apps/nextjs/src/app/_oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should give no certificate when the Client-Cert header is %s'
  - 'packages/cli/src/__tests__/cli.test.ts › --enable mtls › should leave features/mtls/ and its blocks out by default, and decide the token binding from no binding'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（RFC 9440 の Client-Cert ヘッダーだけを既定にする） }
---

## したこと

OP は TLS を終端せず、クライアント証明書も検証しません。TLS 終端（リバースプロキシやロードバランサーなど）がハンドシェイクで受け取った証明書の値を、リクエストごとに受け取ります。秘密鍵を持っていることの確認、チェーンの検証、失効の確認は、TLS 終端と、それを構成する利用者の責任です。

既定の受け取り方は、RFC 9440 の `Client-Cert` ヘッダーです。値は、証明書の DER を base64 にして両側をコロンで囲んだものです。生成するコードの読み取りの関数（`features/mtls/request.ts` の `mtlsRequestOf()` と、`features/mtls/certificate.ts` の `readClientCertificate()`）がこのヘッダーを読み、証明書の SHA-256（`x5tS256`）を求めます。ヘッダーが無いとき、値がこの形でないとき（二つの値を並べたもの、base64 として読めないもの、中身が空のもの）は、エラーにせず、証明書が無いものとして扱います。証明書の中身（X.509）は解析しません。

読み取りの関数は、TLS 終端がチェーンを検証したかどうか（`chainVerified`）も返します。RFC 9440 にはそれを伝える方法が無いので、既定の関数は常に `false` を返します（[tls_client_auth のクライアントの証明書が、チェーンを検証済みと伝えられなかったとき](../../tls-client-auth/unverified-chain/)）。この対応では、この値を読む処理はありません。

読み取りの関数が返す値は、証明書があるときは `x5tS256` を必ず持ちます。`x5tS256` は、自己署名かどうかに関わらず、提示された証明書そのものの SHA-256 で、トークンの束縛と自己署名の証明書の照合に使います。証明書が無いときは、値そのものがありません。

[tls_client_auth の対応](../../tls-client-auth/) で、この値に、省略できるメンバー `der`（証明書の DER）を足しました。既定の関数は、ヘッダーから取り出した DER をそのまま入れます。読むのは `tls_client_auth` の SAN の照合だけで、`x5tS256` と `chainVerified` の意味は変えていません。このメンバーは、ここで合意した値の形の後から足したもので、人の確認はまだです。

OSS が持つ受け取り方は、この一つだけです。ほかの受け取り方（nginx が渡す URL エンコードした PEM、Cloudflare Workers の `request.cf.tlsClientAuth`、Node.js の TLS ソケットなど）は入れません。利用者が、自分の環境に合わせて読み取りの関数を書き換えます。

読み取りは、mTLS の機能を有効にした OP だけが行います。機能は既定で無効です。有効にした OP は、クライアントが送ってきた `Client-Cert` を消すか上書きする、信頼できる TLS 終端の後ろに置きます。

## 根拠

> An authorization server or resource server MAY choose to terminate
> TLS connections at a load balancer, reverse proxy, or other network
> intermediary.  How the client certificate metadata is securely
> communicated between the intermediary and the application server, in
> this case, is out of scope of this specification.
>
> — RFC 8705 §6.5

> In the context of a TLS terminating reverse proxy deployment, the
> proxy makes the TLS client certificate available to the backend
> application with the Client-Cert HTTP header field.  This field
> contains the end-entity certificate used by the client in the TLS
> handshake.
>
> — RFC 9440 §2.2

> Producing and consuming the Client-Cert and Client-Cert-Chain header
> fields SHOULD be configurable options, respectively, in a TTRP and
> backend server (or in an individual application in that server).  The
> default configuration for both should be to not use the header
> fields, thus requiring an "opt-in" to the functionality.
>
> In order to prevent field injection, backend servers MUST only accept
> the Client-Cert and Client-Cert-Chain header fields from a trusted
> TTRP (or other proxy in a trusted path from the TTRP).
>
> — RFC 9440 §4

RFC 8705 §6.5 は、TLS 終端から証明書の情報をどう渡すかを範囲の外としています。渡し方を定める RFC 9440 を使うか、環境ごとの渡し方に OSS が対応するかに、選ぶ余地があります。RFC 9440 §4 は、ヘッダーの利用を、有効にしたときだけにすることと、信頼できる TLS 終端からだけ受け付けることを求めています。

## 比べた案

- **案 A（推奨）**：RFC 9440 の `Client-Cert` ヘッダーだけを既定にし、ほかの環境には利用者が読み取りの関数を書き換えて対応する。OSS が持つのは、RFC が定めた一つの渡し方だけで済む。証明書の検証と、環境ごとの渡し方を OSS が追い続けなくてよい。RFC 9440 の形を出せない TLS 終端（nginx など）を使う利用者には、TLS 終端の側で変換するか、読み取りの関数を書き換える手間がある。
- **案 B**：主な環境（nginx、Cloudflare Workers、Node.js の https サーバー）の読み取りを OSS が持つ。その環境の利用者は、書き換えずに使える。環境ごとの仕様の変更と、検証の結果の読み方を OSS が追い続けることになる。
- **案 C**：OP が TLS を終端し、証明書も検証する。TLS 終端の構成が要らない。フレームワークとデプロイ環境に強く依存し、証明書の検証という難しい処理を OSS が持つことになる。

## 実装

証明書の値の受け取りは、機能 `mtls` の二つの関数に置きました。利用者が自分の環境に合わせて書き換える場所です。

- `apps/hono/src/oidc-provider/features/mtls/request.ts` の `mtlsRequestOf()` が、リクエストから `Client-Cert` ヘッダーの値を取り出します。値は確かめず、無ければ `null` にします。
- `apps/hono/src/oidc-provider/features/mtls/certificate.ts` の `readClientCertificate()` が、その値から証明書の値（`ClientCertificate`。`x5tS256`、`chainVerified`、`der`）を作ります。`chainVerified` は常に `false` にし、ヘッダーを読めなければ `undefined` を返します。
- 同じファイルの `decodeClientCertHeader()` が、両側をコロンで囲んだ base64 を DER に直します。前後の空白は無視し、二つの値を並べたもの、base64 として読めないもの、中身が空のものには `undefined` を返します（`apps/hono/src/oidc-provider/features/mtls/certificate.ts`）。
- 同じファイルの `certificateThumbprintOf()` が、Web Crypto で DER の SHA-256 を求め、パディングのない base64url にします（`apps/hono/src/oidc-provider/features/mtls/certificate.ts`）。
- 証明書の値を読むのは、トークンの束縛（`apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts`）、UserInfo の検査（`apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts`）、クライアントの認証（`apps/hono/src/oidc-provider/features/mtls/client-auth.ts`）で、どれも `readClientCertificate()` を呼びます。
- Next.js は、同じ二つのファイルを `apps/nextjs/src/app/_oidc-provider/features/mtls/request.ts` と `apps/nextjs/src/app/_oidc-provider/features/mtls/certificate.ts` に持ちます。
- 書き換え方は、`docs/library-document/src/content/docs/guides/mtls.md` に書きました。

## 確かめ方

- apps/hono と apps/nextjs の `features/mtls/certificate.test.ts`（先頭の `tests` 欄）で、RFC 9440 の図 2 の `Client-Cert` ヘッダーから `x5tS256` を求めること、自己署名の証明書でも同じに求めること、`chainVerified` が常に `false` であること、ヘッダーが無いときと形が正しくないときに証明書なしとして扱うことを確かめています。
- CLI のテストで、`--enable mtls` を付けずに生成した OP に `features/mtls/` とそのブロックが無いこと（ヘッダーを読む処理が生成されないこと）を確かめています。
- OIDF Conformance Suite は、クライアント証明書を TLS のハンドシェイクで送ります。tests/conformance の TLS 終端（nginx）がそれを `Client-Cert` ヘッダーに入れて OP へ渡す構成は、まだ作っていません。MTLS の組み合わせのプランを足すときに作ります。

## 合意

- 2026-12-10：会話でまとめて「案 A（RFC 9440 の Client-Cert ヘッダーだけを既定にする）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。OP は TLS を終端せず、証明書も検証しない。検証は TLS 終端と利用者の責任にする。既定の受け取り方は RFC 9440 の Client-Cert ヘッダーだけで、ほかの環境は利用者が読み取りの関数を書き換える。mTLS の機能は既定で無効にする。受け取る値は、証明書があれば x5tS256 を必ず持ち、証明書が無ければ値そのものが無い。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（RFC 9440 の Client-Cert ヘッダーだけを既定にする）」で合意した。証明書の検証などの取り扱いはこの OSS では考えたくない、RFC で取り決めを行っている取得方法をデフォルトにし、書き換えをしてもらう前提にする、と言った。RFC 9440 の Client-Cert ヘッダーだけを既定にする案に、「書いていることに同意」と答えた。
  - 2026-12-06：会話で、証明書の値の形について、証明書があるときは x5tS256 も必須にしてよい、と言った。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- 証明書の値の受け取りを実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- [tls_client_auth の対応](../../tls-client-auth/) を実装したときに、読み取りの関数が返す値に `der` を足した。合意した値の形（`x5tS256` と `chainVerified`）は変えていない。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
