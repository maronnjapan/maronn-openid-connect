---
title: "tls_client_auth のクライアントの証明書が、チェーンを検証済みと伝えられなかったとき"
description: PKI の方法で認証するクライアントについて、証明書のチェーンを検証済みかどうかを、OP がどこから知り、どう扱うか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §2.1
  - RFC 9440 §2.4
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › presentsRegisteredSubject › should return true for a certificate with a validated chain and the registered subject'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › presentsRegisteredSubject › should return false for a certificate whose chain was not validated, although it has the registered subject'
  - 'apps/hono/src/oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should never say the chain was verified'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient of a client registered with tls_client_auth › should give no authentication with the reader as generated, although the certificate has the registered subject'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient of a client registered with tls_client_auth › should give no authentication for a certificate the client registered in x5c when its chain was not validated'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient › should authenticate with a certificate whose chain no one verified'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with tls_client_auth › should answer invalid_client as generated, although the certificate has the registered subject, and keep the code unused'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-pushing-client.test.ts › POST /par with tls_client_auth › should answer 401 invalid_client as generated, although the certificate has the registered subject'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for tls_client_auth › should answer 401 invalid_client as generated, although the certificate has the registered subject'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（既定は false） }
---

## したこと

`tls_client_auth` を登録したクライアントは、受け取った証明書の値の `chainVerified` が `true` のときだけ、認証を進めます。`false` なら、証明書の SAN が登録と一致していても、`invalid_client`（401）で拒否します（RFC 8705 §2）。

OP は証明書のチェーンを自分では検証しません。`chainVerified` は、証明書の値を OP に渡す側（TLS 終端の結果を読む関数）が決め、OP はその値を信頼します。

既定の読み取り（RFC 9440 の `Client-Cert` ヘッダー。[クライアント証明書の値を受け取るとき](../../certificate-bound-access-tokens/client-certificate-source/)）は、`chainVerified` を常に `false` にします。そのため、既定のままでは `tls_client_auth` のクライアントは認証できません。`tls_client_auth` を使う利用者は、読み取りの関数（`features/mtls/certificate.ts` の `readClientCertificate()`）を書き換え、TLS 終端がチェーンを検証できたときに `true` を返すようにします。書き換え方は、ドキュメントの mTLS のガイドに書きました。

`self_signed_tls_client_auth` と証明書束縛は `chainVerified` を使わないので、既定の読み取りのままで動きます。

ディスカバリの `token_endpoint_auth_methods_supported` には、読み取りを書き換えていない OP でも `tls_client_auth` が出ます。OP は、読み取りの関数が書き換えられたかどうかを知らないためです。

## 根拠

> It relies on a validated
> certificate chain [RFC5280] and a single subject distinguished name
> (DN) or a single subject alternative name (SAN) to authenticate the
> client.
>
> — RFC 8705 §2.1

> A TTRP negotiates the use of a mutually authenticated TLS connection
> with the client, such as is described in [TLS] or [TLS1.2], and
> validates the client certificate per its policy and trusted
> certificate authorities.
>
> — RFC 9440 §2.4

RFC 8705 §2.1 は、PKI の方法が検証済みのチェーンに頼ると定めています。一方で RFC 9440 は、TLS 終端が検証の結果を OP に伝える方法を定めていません。§2.4 は、TLS 終端が「自分の方針と信頼する CA」で検証してから証明書を渡すとしていますが、その方針がチェーンの検証を含むかどうかは構成によります（自己署名の証明書も通す構成があります）。そのため、既定の読み取りが `chainVerified` に何を入れるかに選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：既定は `false`。TLS 終端がチェーンを検証することを利用者が自分で確かめ、読み取りの関数を書き換えるまで、`tls_client_auth` は通らない。設定を誤っても、検証していない証明書で認証されることがない。`tls_client_auth` を使う利用者には、書き換えの手間がある。
- **案 B**：既定は `true`。RFC 9440 §2.4 の前提をそのまま信じ、ヘッダーで届いた証明書を検証済みとして扱う。`tls_client_auth` が既定のままで動く。自己署名の証明書も通す TLS 終端の後ろでは、登録と同じ SAN を持つ自己署名の証明書で認証できてしまう。

## 実装

チェーンを検証済みかどうかは、証明書の値のメンバー `chainVerified` で受け取り、SAN を比べる前に確かめます。

- `apps/hono/src/oidc-provider/features/mtls/certificate.ts` の `ClientCertificate` が `chainVerified` を持ちます。同じファイルの `readClientCertificate()` は、常に `false` を入れます。`tls_client_auth` を使う利用者が書き換える関数です。
- `apps/hono/src/oidc-provider/features/mtls/subject.ts` の `presentsRegisteredSubject()` が、最初に `chainVerified` が `true` かを確かめ、`true` でなければ、SAN を読まずに `false` を返します。
- `apps/hono/src/oidc-provider/features/mtls/client-auth.ts` の `authenticateMtlsClient()` は、そのときに結果を返さないので、`packages/core/src/client-auth.ts` の `validateClientAuthMethod()` が `invalid_client` で拒否します。自己署名の照合（`presentsRegisteredCertificate()`）は `chainVerified` を読みません。
- `apps/hono/src/oidc-provider/features/mtls/feature.ts` は、読み取りの関数が書き換えられたかどうかを見ずに、`token_endpoint_auth_methods_supported` に `tls_client_auth` を足します。
- 書き換え方は、`docs/library-document/src/content/docs/guides/mtls.md` に書きました。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls/certificate.ts` と `apps/nextjs/src/app/_oidc-provider/features/mtls/subject.ts` に持ちます。

## 確かめ方

- `chainVerified` が `false` の証明書を、SAN が登録と一致していても認証しないことを、関数のテストで確かめました。既定の読み取りが `chainVerified` を `false` にすることも確かめました。
- 既定の読み取りのままのトークンエンドポイントと PAR のエンドポイントが、SAN が登録と一致する証明書のリクエストに 401 の `invalid_client` を返すことを確かめました（Hono。Next.js はトークンのルート）。
- `self_signed_tls_client_auth` が、チェーンを検証していない証明書で認証できることは、[自己署名の対応](../../self-signed-tls-client-auth/) のテストで確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアント認証が MTLS の組み合わせを `self_signed_tls_client_auth` だけでも通せるので、認定にこの振る舞いは要りません。

## 合意

- 2026-12-10：会話でまとめて「案 A（既定は false）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。chainVerified が true のときだけ認証を進める。既定の読み取りは常に false を返し、使う利用者は読み取りの関数を書き換える。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（既定は false）」で合意した。chainVerified に何を入れるかは false でいい、と答えた。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- 同じブランチで実装した。実装のときに、ディスカバリには読み取りを書き換えていない OP でも `tls_client_auth` が出ることを足した。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
