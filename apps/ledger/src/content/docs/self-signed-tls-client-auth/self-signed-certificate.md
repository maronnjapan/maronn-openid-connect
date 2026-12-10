---
title: "self_signed_tls_client_auth のクライアントが証明書を提示したとき"
description: 自己署名の証明書で認証するクライアントについて、提示された証明書を、登録した証明書とどう照合するか。
status: agreed
assessment: needs-choice
specs:
  - RFC 8705 §2.2
  - RFC 8705 §2.2.2
  - RFC 7517 §4.7
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: "照合は案 A（x5c[0] の SHA-256 で比べる）、鍵の一致は案 A（確かめない）" }
---

## したこと

まだ実装していません。合意した振る舞いを書いています。

`self_signed_tls_client_auth` を登録したクライアントは、提示された証明書が、登録した証明書のどれかと同じなら認証します。

- クライアントが `jwks` か `jwks_uri` で登録した JWK のうち、`x5c` を持つものを使います。`x5c[0]`（その鍵自身の証明書）を base64 でデコードし、その SHA-256 を、提示された証明書の SHA-256（`x5tS256`）と比べます。
- どれか一つと一致すれば、認証に成功します。証明書が提示されていない、どれとも一致しない、`x5c` を持つ JWK が無い、のどれかなら、`invalid_client` で拒否します（RFC 8705 §2）。
- チェーンは検証しません。`chainVerified` の値も見ません。
- `x5c[0]` の証明書に入っている公開鍵が、同じ JWK のほかのメンバー（RSA の `n` と `e`、EC の `x` と `y`）と一致するかは確かめません。一致しているものとして扱います。

登録した JWK の `x5c` は保存します。これまでは、動的クライアント登録の JWK の正規化と、`jwks_uri` から取得した JWK の正規化が、`x5c` を捨てていました。

## 根拠

> The client is
> successfully authenticated if the certificate that it presented
> during the handshake matches one of the certificates configured or
> registered for that particular client.
>
> — RFC 8705 §2.2

> A certificate
> is represented with the "x5c" parameter of an individual JWK within
> the set.  Note that the members of the JWK representing the public
> key (e.g., "n" and "e" for RSA, "x" and "y" for Elliptic Curve (EC))
> are required parameters per [RFC7518] so will be present even though
> they are not utilized in this context.  Also note that Section 4.7 of
> [RFC7517] requires that the key in the first certificate of the "x5c"
> parameter match the public key represented by those other members of
> the JWK.
>
> — RFC 8705 §2.2.2

> The PKIX certificate containing the key value MUST be the first
> certificate.  This MAY be followed by additional certificates, with
> each subsequent certificate being the one used to certify the
> previous one.  The key in the first certificate MUST match the public
> key represented by other members of the JWK.
>
> — RFC 7517 §4.7

RFC 8705 §2.2 は、提示された証明書が登録した証明書のどれかと「一致する」ことを求めますが、何を比べて一致とするかは書いていません。RFC 7517 §4.7 は、`x5c` の最初の証明書の鍵が JWK のほかのメンバーと一致することを JWK に求めますが、受け取った側が確かめるかどうかは書いていません。そのため、照合の仕方と、鍵の一致を確かめるかどうかに選ぶ余地があります。

## 比べた案

照合の仕方：

- **案 A（推奨）**：`x5c[0]` の SHA-256 と、提示された証明書の SHA-256 を比べる。証明書の中身（X.509）を解析せず、Web Crypto だけで済む。トークンの束縛に使う値（`x5t#S256`）と同じ値で照合できる。証明書を更新したクライアントは、鍵が同じでも登録を更新する必要がある。
- **案 B**：提示された証明書の公開鍵と、登録した JWK の公開鍵を比べる。鍵が同じなら、証明書を更新しても登録を変えずに済む。証明書の解析が要り、RFC 8705 §2.2 が言う「証明書の一致」より広く認めることになる。

鍵の一致（`x5c[0]` の公開鍵と、JWK のほかのメンバー）：

- **案 A（推奨）**：確かめず、一致しているものとして扱う。mTLS の認証は証明書どうしを比べるだけで、JWK のほかのメンバーを使わない（RFC 8705 §2.2.2）ので、食い違っていても認証の強さは変わらない。証明書の解析が要らない。
- **案 B**：登録のときに確かめ、食い違う JWK を拒否する。RFC 7517 §4.7 に合わない JWK を早く知らせられる。証明書の解析が要る。

## 確かめ方

- まだ実装していないので、テストはありません。`self_signed_tls_client_auth` を実装する PR で、登録した `x5c[0]` と同じ証明書で認証できること、別の証明書、証明書なし、`x5c` の無い登録を `invalid_client` で拒否すること、登録と `jwks_uri` の取得が `x5c` を残すことのテストを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランで、クライアント認証が MTLS の組み合わせは、試験者が渡した証明書でトークンエンドポイントと PAR エンドポイントを呼びます。ディスカバリの `token_endpoint_auth_methods_supported` に `tls_client_auth` か `self_signed_tls_client_auth` があることも検査します。このプランは、まだ tests/conformance で実行していません。

## 合意

- 2026-12-10：会話でまとめて「照合は案 A（x5c[0] の SHA-256 で比べる）、鍵の一致は案 A（確かめない）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。登録した JWK の x5c[0] の SHA-256 と、提示された証明書の SHA-256 を比べる。x5c[0] の鍵と JWK の鍵の一致は確かめず、一致したものとして扱う。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「照合は案 A（x5c[0] の SHA-256 で比べる）、鍵の一致は案 A（確かめない）」で合意した。x5c[0] の SHA-256 で照合する対応は「それでよい」と答えた。鍵の一致はこの OSS ではサポートせず、一致したものとして扱う、と言った。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
