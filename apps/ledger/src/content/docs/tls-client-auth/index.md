---
title: "PKI の証明書でクライアントを認証する"
description: クライアント認証の方法 tls_client_auth（RFC 8705 §2.1）を、SAN の照合で足す対応の、全体と実装の計画。
status: proposed
started: 2026-12-10
---

## したこと

まだ実装していません。計画を載せています。

機能 `mtls` に、クライアント認証の方法 `tls_client_auth` を足します。TLS 終端がチェーンを検証した証明書について、証明書の SAN（subject alternative name）が、クライアントの登録した主体と同じなら認証します。主体の DN での照合は、後に回します。

## 背景

FAPI 2.0 の認定を MTLS の組み合わせでも取れるようにする一連の対応の、4 番目です。認定には [self_signed_tls_client_auth](../self-signed-tls-client-auth/) だけで足りますが、認証局が発行した証明書を使うクライアントのために、PKI の方法も足します。

OP は証明書のチェーンを自分では検証しません（[クライアント証明書の値を受け取るとき](../certificate-bound-access-tokens/client-certificate-source/)）。チェーンを検証したかどうかは、証明書の値を OP に渡す側が伝えます。

## 実装の計画

1. **証明書の値に、チェーンを検証済みかどうかを持たせる。** 証明書の値（`ClientCertificate`）の `chainVerified` を、認証の判定に使います。既定の読み取り（`readClientCertificate()`）は、常に `false` を返します。`tls_client_auth` を使う利用者は、TLS 終端がチェーンを検証できたときに `true` を返すよう、読み取りの関数を書き換えます。ケース [チェーンを検証済みと伝えられなかったとき](./unverified-chain/) で合意しています。
2. **証明書から SAN を読む。** `features/mtls/x509.ts` に、証明書の DER から SAN の拡張（OID 2.5.29.17）を読む小さな読み取りを置き、4 種類の項目（dNSName、uniformResourceIdentifier、iPAddress、rfc822Name）を取り出します。証明書のほかの部分は解析せず、署名も検証しません。X.509 のライブラリは足さず、Web 標準の API だけで書きます。読めない証明書は、SAN を持たないものとして扱います。
3. **SAN を登録と照合する。** クライアント認証の前の mTLS のブロック（[自己署名の対応](../self-signed-tls-client-auth/) で足したもの）が、登録した方法が `tls_client_auth` のときに、`chainVerified` と SAN を確かめます。照合の仕方は、ケース [tls_client_auth のクライアントが証明書を提示したとき](./subject-alternative-name/) に記録しました。
4. **主体のメタデータを足す。** `RegisteredClient` に `tlsClientAuthSanDns`、`tlsClientAuthSanUri`、`tlsClientAuthSanIp`、`tlsClientAuthSanEmail` を足します。動的クライアント登録は、同じ 4 つのメタデータを文字列として受け取り、登録したメタデータに残します。ちょうど一つでない登録の扱いは、ケース [証明書の主体を一つだけ登録していないとき](./subject-not-exactly-one/) に記録しました。
5. **DN での登録を拒否する。** 動的クライアント登録は、`tls_client_auth_subject_dn` を持つ登録を拒否します。ケース [証明書の主体を DN で登録しようとしたとき](./subject-dn/) で合意しています。
6. **ディスカバリ。** 機能が `token_endpoint_auth_methods_supported` に `tls_client_auth` を足します。
7. **テストを足す。** SAN の読み取り、IP アドレスの比較、照合の関数、登録の検査をテストします。テスト用の証明書は、テストの中に DER を base64 で置きます。
8. **しないこと。** 主体の DN での照合、証明書の失効の確認、チェーンの検証はしません。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、2 つのケースの記録を書いた。
- mTLS の実装を始めたブランチで、この対応の記録を作り、2 つのケースの記録をこの対応の下へ移し、2 つのケースを足した。
