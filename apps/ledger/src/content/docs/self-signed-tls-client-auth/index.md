---
title: "自己署名の証明書でクライアントを認証する"
description: クライアント認証の方法 self_signed_tls_client_auth（RFC 8705 §2.2）を足す対応の、全体と実装の計画。
status: proposed
started: 2026-12-10
---

## したこと

まだ実装していません。計画を載せています。

機能 `mtls` に、クライアント認証の方法 `self_signed_tls_client_auth` を足します。クライアントは、`jwks` か `jwks_uri` に証明書（JWK の `x5c`）を登録し、TLS のハンドシェイクで同じ証明書を提示して認証します。クライアントを認証するすべてのエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）で使えます。

## 背景

FAPI 2.0 の認定を MTLS の組み合わせでも取れるようにする一連の対応の、3 番目です。OIDF Conformance Suite は、ディスカバリの `token_endpoint_auth_methods_supported` に `tls_client_auth` か `self_signed_tls_client_auth` のどちらかがあれば、クライアント認証が MTLS の組み合わせを実行します。認定には、自己署名の方法だけで足ります。

証明書の値の受け取りは、[クライアント証明書を受け取り、アクセストークンを証明書に束縛する](../certificate-bound-access-tokens/) で作ったものを使います。

## 実装の計画

1. **core の認証方法に mTLS の二つを足す。** `packages/core` の `ClientAuthMethod` に `tls_client_auth` と `self_signed_tls_client_auth` を足します。`extractClientCredentials()` は、呼び出し側が証明書で認証を済ませた結果（`mutualTls`）を受け取り、リクエストがほかの認証情報を持たないときに、その方法を「使われた方法」として返します。`validateClientAuthMethod()` は、mTLS の方法を `private_key_jwt` と同じに扱い、`client_secret` を求めず、登録した方法であることだけを確かめます。証明書の照合そのものは core に置きません。受け取り方と照合は、利用者が書き換える生成コードの側にあるためです。
2. **mTLS の方法を登録したクライアントが、証明書で認証されなかったときは拒否する。** mTLS の方法を登録したクライアントのリクエストが、認証情報を何も持たず、証明書での認証の結果も無いとき、core の `validateClientAuthMethod()` が `invalid_client` で拒否します。機能 `mtls` を持たない OP でも、mTLS の方法を登録したクライアントは認証に失敗します。
3. **証明書を登録と照合するブロックを、クライアント認証の前に置く。** 6 つのエンドポイントのパイプライン（Hono と Next.js）に、mTLS のブロック（`[authenticate-mtls-client]`）を、`[authenticate-client]` の前に足します。ブロックは `client_id` でクライアントを引き、登録した方法が mTLS の方法なら証明書を照合し、認証できたときだけ結果を返します。`[authenticate-client]` のステップは、その結果を core へ渡します。認証の流れ（方法の確認、失敗のエラー）は、いまのステップのまま使います。照合の仕方は、ケース [self_signed_tls_client_auth のクライアントが証明書を提示したとき](./self-signed-certificate/) で合意しています。
4. **登録した JWK の `x5c` を残す。** core の `Jwk` に `x5c` を足し、`jwks_uri` から取得した JWK の正規化（core の `parseClientJwkSet()`）と、動的クライアント登録の JWK の正規化（`packages/experimental` の `validateJwk()`）が、`x5c` を捨てないようにします。
5. **PAR のクライアント認証にも通す。** PAR は `packages/experimental` の `resolveParClient()` でクライアントを引くので、この関数が証明書での認証の結果を受け取り、core へ渡すようにします。
6. **ディスカバリと動的クライアント登録。** 機能が `token_endpoint_auth_methods_supported` に `self_signed_tls_client_auth` を足します。動的クライアント登録は、設定 `tokenEndpointAuthMethods` に挙げた OP でだけ、この方法の登録を受け付けます。
7. **テストを足す。** core の関数、照合の関数、6 つのエンドポイントのステップをテストします。
8. **リリース。** core と experimental と cli を上げます。core を上げるので、リリース契約に従い、core の peer の下限も上げます。
9. **しないこと。** `x5c[0]` の公開鍵と、JWK のほかのメンバーの一致は確かめません。チェーンも検証しません。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、ケースの記録を書いた。
- mTLS の実装を始めたブランチで、この対応の記録を作り、ケースの記録をこの対応の下へ移した。
