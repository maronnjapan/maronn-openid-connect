---
title: "self_signed_tls_client_auth のクライアントが証明書を提示したとき"
description: 自己署名の証明書で認証するクライアントについて、提示された証明書を、登録した証明書とどう照合するか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §2.2
  - RFC 8705 §2.2.2
  - RFC 7517 §4.7
focus: [match, reject]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient › should authenticate a client that presents the certificate it registered'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient › should authenticate a client that presents the second of two certificates it registered'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient › should give no authentication for a certificate the client did not register'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient › should give no authentication for a request without a client certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient › should give no authentication for a client that registered no key with x5c'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient › should authenticate with a certificate whose chain no one verified'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › presentsRegisteredCertificate › should read the keys again with the thumbprint as the kid hint when no certificate matches'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › matchesRegisteredCertificate › should not match a certificate that is not the first of x5c'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › matchesRegisteredCertificate › should match a certificate whose key is not the key of the JWK'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with self_signed_tls_client_auth › should exchange the code of a client that presents its registered certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with self_signed_tls_client_auth › should answer invalid_client to a request %s, and keep the code unused'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with self_signed_tls_client_auth › should answer invalid_client to a request with the certificate and no client_id'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with self_signed_tls_client_auth › should answer invalid_client when the certificate is registered by another client'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-pushing-client.test.ts › POST /par with self_signed_tls_client_auth › should accept the pushed request of a client that presents its registered certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/feature.test.ts › mtls › should advertise self_signed_tls_client_auth as a client authentication method of the token endpoint'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for self_signed_tls_client_auth › should exchange the code of a client that presents its registered certificate, without binding the token'
  - 'apps/hono/src/oidc-provider/core/client-auth-steps.test.ts › mutual TLS client authentication › extractClientCredentials › should return the method of the certificate authentication for a request with a client_id only'
  - 'apps/hono/src/oidc-provider/core/client-auth-steps.test.ts › mutual TLS client authentication › validateClientAuthMethod › should reject a request without a credential from a client registered with self_signed_tls_client_auth only'
  - 'apps/hono/src/oidc-provider/core/client-jwks-uri.test.ts › parseClientJwkSet › should keep the x5c of a key when it is an array of base64 certificates'
  - 'apps/hono/src/oidc-provider/features/dynamic-client-registration/registration-request.test.ts › jwks (RFC 7591 Section 2) › should keep the x5c of a key when it is an array of base64 certificates'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: "照合は案 A（x5c[0] の SHA-256 で比べる）、鍵の一致は案 A（確かめない）" }
prs: [305]
---

## このページを読む目的

提示された証明書を、登録した証明書と「同じ」とみなす基準を決めたページです。
[親の方針](../) の照合の関数は、証明書の SHA-256 どうしを比べ、証明書の中の鍵は見ません。
なぜその比べ方にしたのかを、条文と、比べた案で示します。

## 判断してほしいこと

このケースは、実装の前に「照合は案 A（x5c[0] の SHA-256 で比べる）、鍵の一致は案 A（確かめない）」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 登録した JWK の `x5c[0]` の SHA-256 と、提示された証明書の SHA-256 が同じときだけ認証する。
- `x5c[0]` の公開鍵と、JWK のほかのメンバーの一致は確かめない。
- 証明書が無い、どれとも一致しない、`client_id` が無いリクエストは、`invalid_client`（401）で拒否する。

次の点は、実装のときに足したもので、下の「合意」の節には書かれていません。
これでよいかも見てください。

- 照合するのは、鍵の用途 `self_signed_tls_client_auth` に登録した JWK だけである。
- `jwks_uri` を登録したクライアントでは、どれとも一致しないときに `jwks_uri` を取り直して、もう一度比べる。

## いま見ているところ

図の「提示された証明書が、登録した証明書のどれかと同じか」と、同じでなかったリクエストが行き着く「invalid_client で拒否する」です。
この検討は、親の方針の `matchesRegisteredCertificate()` と `registeredCertificateThumbprintOf()` から出てきました。
この 2 つの関数は、登録した JWK の `x5c` の最初の証明書の SHA-256 を求め、提示された証明書の SHA-256 と同じ文字列かを比べます。
比べるものを証明書の SHA-256 にするか、公開鍵にするかで、認証できる証明書の範囲が変わるので、ケースにしました。
同じでなかったリクエストを拒否するのは、core の関数です。
その流れは、方針 [core が、証明書での認証の結果を受け取る](../../auth-method-in-core/) がコードで示しています。

## したこと

`self_signed_tls_client_auth` を登録したクライアントは、提示された証明書が、登録した証明書のどれかと同じなら認証します。

- クライアントが `jwks` か `jwks_uri` で登録した JWK のうち、`x5c` を持つものを使います。`x5c[0]`（その鍵自身の証明書）を base64 でデコードし、その SHA-256 を、提示された証明書の SHA-256（`x5tS256`）と比べます。
- どれか一つと一致すれば、認証に成功します。証明書が提示されていない、どれとも一致しない、`x5c` を持つ JWK が無い、のどれかなら、`invalid_client`（401）で拒否します（RFC 8705 §2）。
- クライアントは、リクエストの `client_id` で自分を示します。`client_id` の無いリクエストは、証明書を提示していても `invalid_client` で拒否します。
- チェーンは検証しません。`chainVerified` の値も見ません。
- `x5c[0]` の証明書に入っている公開鍵が、同じ JWK のほかのメンバー（RSA の `n` と `e`、EC の `x` と `y`）と一致するかは確かめません。一致しているものとして扱います。
- `x5c` の二つ目より後の証明書（発行者の証明書）とは比べません。
- 照合するのは、鍵の用途 `self_signed_tls_client_auth` に登録した JWK だけです。`jwks_uri` を登録したクライアントでは、取得した JWK Set の JWK を使い、どれとも一致しないときは `jwks_uri` を取り直してもう一度比べます（取り直す間隔は設定で抑えます）。

登録した JWK の `x5c` は保存します。これまでは、動的クライアント登録の JWK の正規化と、`jwks_uri` から取得した JWK の正規化が、`x5c` を捨てていました。

## 根拠

実装しているのは、`self_signed_tls_client_auth` のクライアントが提示した証明書を、登録した証明書と比べる照合です。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
何が一致すれば認証が成功するのか、証明書をどこに登録するのか、登録した JWK の証明書と鍵の関係を OP が確かめる必要があるのか、の 3 つです。

**なぜこの条文を引くか**：まず、認証が成功する条件を確かめます。
自己署名の証明書での認証を定めるのは §2.2 です。

> The client is
> successfully authenticated if the certificate that it presented
> during the handshake matches one of the certificates configured or
> registered for that particular client.
>
> — RFC 8705 §2.2

**この条文から決まること**：提示された証明書が、そのクライアントの登録した証明書のどれかと「一致する」ことが、認証の成功の条件です。
何を比べて一致とするかは、この条文には書かれていません。

**なぜこの条文を引くか**：次に、証明書をどこに登録するのかと、その JWK のほかのメンバーをどう扱うのかを確かめます。
登録の形を定めるのは §2.2.2 です。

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

**この条文から決まること**：証明書は、JWK の `x5c` に入れて登録します。
公開鍵を表すほかのメンバー（RSA の `n` と `e` など）は、JWK として必須なので入っていますが、この認証では使われません。
条文は、RFC 7517 §4.7 が鍵の一致を求めていることに触れていますが、認可サーバーがそれを確かめることは求めていません。

**なぜこの条文を引くか**：最後に、§2.2.2 が触れた RFC 7517 §4.7 が、`x5c` の中身に何を求めているのかを確かめます。
`x5c` のどの証明書と比べるのかも、ここで決まります。

> The PKIX certificate containing the key value MUST be the first
> certificate.  This MAY be followed by additional certificates, with
> each subsequent certificate being the one used to certify the
> previous one.  The key in the first certificate MUST match the public
> key represented by other members of the JWK.
>
> — RFC 7517 §4.7

**この条文から決まること**：`x5c` の最初の証明書が、その鍵自身の証明書です。
二つ目より後は、前の証明書を証明するための証明書なので、クライアントが提示する証明書と比べる相手ではありません。
最初の証明書の鍵が JWK のほかのメンバーと一致することは、JWK への要求です。
受け取った側が確かめるかどうかは、書かれていません。

3 つを合わせて読みます。
RFC 8705 §2.2 は、提示された証明書が登録した証明書のどれかと「一致する」ことを求めますが、何を比べて一致とするかは書いていません。
RFC 7517 §4.7 は、`x5c` の最初の証明書の鍵が JWK のほかのメンバーと一致することを JWK に求めますが、受け取った側が確かめるかどうかは書いていません。
そのため、照合の仕方と、鍵の一致を確かめるかどうかに選ぶ余地があります。

## 比べた案

照合の仕方：

- **案 A（推奨）**：`x5c[0]` の SHA-256 と、提示された証明書の SHA-256 を比べる。証明書の中身（X.509）を解析せず、Web Crypto だけで済む。トークンの束縛に使う値（`x5t#S256`）と同じ値で照合できる。証明書を更新したクライアントは、鍵が同じでも登録を更新する必要がある。
- **案 B**：提示された証明書の公開鍵と、登録した JWK の公開鍵を比べる。鍵が同じなら、証明書を更新しても登録を変えずに済む。証明書の解析が要り、RFC 8705 §2.2 が言う「証明書の一致」より広く認めることになる。

鍵の一致（`x5c[0]` の公開鍵と、JWK のほかのメンバー）：

- **案 A（推奨）**：確かめず、一致しているものとして扱う。mTLS の認証は証明書どうしを比べるだけで、JWK のほかのメンバーを使わない（RFC 8705 §2.2.2）ので、食い違っていても認証の強さは変わらない。証明書の解析が要らない。
- **案 B**：登録のときに確かめ、食い違う JWK を拒否する。RFC 7517 §4.7 に合わない JWK を早く知らせられる。証明書の解析が要る。

## 確かめ方

- 照合の関数のテスト（`features/mtls/client-auth.test.ts`）が、登録した `x5c[0]` と同じ証明書で認証できること、二つ登録したうちの二つ目でも認証できること、別の証明書、証明書なし、`x5c` の無い登録では認証しないこと、チェーンを誰も検証していない証明書でも認証すること、`x5c` の二つ目の証明書とは一致としないこと、証明書の鍵が JWK の鍵と違っても一致とすることを確かめます。
- トークンエンドポイントへのリクエストのテストが、登録した証明書で認可コードを交換できること、証明書なし、別の証明書、証明書として読めないヘッダーを 401 の `invalid_client` で拒否して認可コードを使用済みにしないこと、`client_id` の無いリクエストとほかのクライアントの証明書を拒否することを確かめます。PAR、イントロスペクション、リボケーション、デバイス認可、CIBA のエンドポイントにも、同じ形のテストがあります。
- core のテストが、証明書での認証の結果を方法として返すこと、結果が無いリクエストを `invalid_client` で拒否することを確かめます。core と experimental のテストが、`jwks_uri` の取得と動的クライアント登録が `x5c` を残すことを確かめます。
- OIDF Conformance Suite の FAPI 2.0 のプランで、クライアント認証が MTLS の組み合わせは、試験者が渡した証明書でトークンエンドポイントと PAR エンドポイントを呼びます。ディスカバリの `token_endpoint_auth_methods_supported` に `tls_client_auth` か `self_signed_tls_client_auth` があることも検査します。この組み合わせは、まだ tests/conformance で実行していません。

## 合意

- 2026-12-10：会話でまとめて「照合は案 A（x5c[0] の SHA-256 で比べる）、鍵の一致は案 A（確かめない）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。登録した JWK の x5c[0] の SHA-256 と、提示された証明書の SHA-256 を比べる。x5c[0] の鍵と JWK の鍵の一致は確かめず、一致したものとして扱う。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「照合は案 A（x5c[0] の SHA-256 で比べる）、鍵の一致は案 A（確かめない）」で合意した。x5c[0] の SHA-256 で照合する対応は「それでよい」と答えた。鍵の一致はこの OSS ではサポートせず、一致したものとして扱う、と言った。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- 合意した振る舞いを実装し、テストを足した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「証明書を登録と照合するブロックを、クライアント認証の前に置く」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
