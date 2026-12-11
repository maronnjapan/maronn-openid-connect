---
title: "self_signed_tls_client_auth のクライアントが証明書を提示したとき"
description: 自己署名の証明書で認証するクライアントについて、提示された証明書を、登録した証明書とどう照合するか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §2.2
  - RFC 8705 §2.2.2
  - RFC 7517 §4.7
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
  - 'packages/core/src/client-auth-steps.test.ts › mutual TLS client authentication › extractClientCredentials › should return the method of the certificate authentication for a request with a client_id only'
  - 'packages/core/src/client-auth-steps.test.ts › mutual TLS client authentication › validateClientAuthMethod › should reject a request without a credential from a client registered with self_signed_tls_client_auth only'
  - 'packages/core/src/client-jwks-uri.test.ts › parseClientJwkSet › should keep the x5c of a key when it is an array of base64 certificates'
  - 'packages/experimental/src/dynamic-client-registration/registration-request.test.ts › jwks (RFC 7591 Section 2) › should keep the x5c of a key when it is an array of base64 certificates'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: "照合は案 A（x5c[0] の SHA-256 で比べる）、鍵の一致は案 A（確かめない）" }
---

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

## 実装

クライアント認証の前のブロック（トークンエンドポイントでは `[authenticate-mtls-client]`）が証明書を登録と照合し、その結果を、次のクライアント認証のステップが core へ渡します。

- `apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.ts` の `authenticateMtlsTokenClient()` が、リクエストの `client_id` と証明書の値を `authenticateMtlsClient()` に渡します。ほかの 5 つのエンドポイントのステップ（`apps/hono/src/oidc-provider/features/mtls/steps` の `authenticate-mtls-*.ts`）も、同じ関数を呼びます。
- `apps/hono/src/oidc-provider/features/mtls/client-auth.ts` の `authenticateMtlsClient()` が、`client_id` でクライアントを引き、登録した方法に `self_signed_tls_client_auth` があれば、`readClientCertificate()` の返す証明書の `x5tS256` を `presentsRegisteredCertificate()` に渡します。`client_id` が無い、クライアントが無い、証明書が無い、照合に合わない、のどれかなら、エラーを投げずに `undefined` を返します。`chainVerified` は読みません。
- 同じファイルの `presentsRegisteredCertificate()` が、`getClientKeyResolver()` で、用途 `self_signed_tls_client_auth` に登録した JWK を読みます。どれとも一致しなければ、証明書の SHA-256 を `kid` の手がかりにしてもう一度読み、`jwks_uri` を取り直させます（`apps/hono/src/oidc-provider/features/mtls/client-auth.ts`）。
- 同じファイルの `matchesRegisteredCertificate()` が、JWK ごとに `registeredCertificateThumbprintOf()` で `x5c[0]` の SHA-256 を求め、提示された証明書の `x5tS256` と同じ文字列かを比べます。`x5c` の無い JWK と、`x5c[0]` を base64 として読めない JWK は飛ばします（`apps/hono/src/oidc-provider/features/mtls/client-auth.ts`）。
- `apps/hono/src/oidc-provider/client-jwks-uri.ts` の `getClientKeyResolver()` が、設定 `clientJwksUriPurposes` にこの用途があるクライアントの `jwks_uri` の鍵を返します。取り直す間隔は、設定 `clientJwksUriRefetchIntervalSeconds` で抑えます。
- `apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.ts` の `authenticateTokenClient()` が、ブロックの結果を core の `extractClientCredentials()` に渡します。
- `packages/core/src/client-auth.ts` の `extractClientCredentials()` が、ほかの認証情報の無いリクエストで、結果の方法を使われた方法にします。結果が無ければ方法は `none` になり、同じファイルの `validateClientAuthMethod()` が、登録した方法と合わないので `invalid_client` で拒否します。
- `apps/hono/src/oidc-provider/client-auth.ts` の `verifyPresentedClientCredential()` は、使われた方法が mTLS の方法のときは、シークレットもアサーションも確かめません。照合は済んでいるためです。
- 登録した JWK の `x5c` は、`packages/core/src/client-jwks-uri.ts` の `parseClientJwkSet()`（`jwks_uri` から取得した JWK）と、`packages/experimental/src/dynamic-client-registration/metadata-values.ts` の `validateJwk()`（動的クライアント登録の JWK）が残します。base64 の文字列の空でない配列だけを残します。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls/client-auth.ts` に持ち、`apps/nextjs/src/app/token/route.ts` などの同じブロックから呼びます。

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
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
