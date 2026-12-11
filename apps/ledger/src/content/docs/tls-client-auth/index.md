---
title: "PKI の証明書でクライアントを認証する"
description: クライアント認証の方法 tls_client_auth（RFC 8705 §2.1）を、SAN の照合で足す対応の、全体と実装の計画。
status: implemented
started: 2026-12-10
---

## したこと

機能 `mtls` に、クライアント認証の方法 `tls_client_auth` を足しました。TLS 終端がチェーンを検証したと伝えられた証明書について、証明書の SAN（subject alternative name）が、クライアントの登録した主体と同じなら認証します。クライアントを認証するすべてのエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）で使えます。主体の DN での照合は、後に回しています。

生成したままの OP では、この方法で認証できるクライアントはありません。既定の証明書の読み取りは、チェーンを検証済みと伝えないためです。使う利用者は、読み取りの関数を書き換えます。

機能は既定で無効です。`--enable mtls` を付けずに生成した OP の振る舞いは、この対応では変わりません。

## 背景

FAPI 2.0 の認定を MTLS の組み合わせでも取れるようにする一連の対応の、4 番目です。認定には [self_signed_tls_client_auth](../self-signed-tls-client-auth/) だけで足りますが、認証局が発行した証明書を使うクライアントのために、PKI の方法も足します。

OP は証明書のチェーンを自分では検証しません（[クライアント証明書の値を受け取るとき](../certificate-bound-access-tokens/client-certificate-source/)）。チェーンを検証したかどうかは、証明書の値を OP に渡す側が伝えます。

## 実装の計画

1. **証明書の値の、チェーンを検証済みかどうかを、認証の判定に使った。** 証明書の値（`ClientCertificate`）の `chainVerified` が `true` のときだけ、SAN を比べます。既定の読み取り（`features/mtls/certificate.ts` の `readClientCertificate()`）は、常に `false` を返します。`tls_client_auth` を使う利用者は、TLS 終端がチェーンを検証できたときに `true` を返すよう、読み取りの関数を書き換えます。ケース [チェーンを検証済みと伝えられなかったとき](./unverified-chain/) で合意しています。
2. **証明書の値に、証明書の DER を足した。** `ClientCertificate` に、省略できるメンバー `der` を足し、既定の読み取りが `Client-Cert` ヘッダーから取り出した DER を入れます。SAN はここから読みます。読み取りの関数は、これまでどおり証明書の中身を解析しません。`der` を渡さない読み取りに書き換えた OP では、`tls_client_auth` のクライアントは認証できません。証明書の値の形は [クライアント証明書の値を受け取るとき](../certificate-bound-access-tokens/client-certificate-source/) で合意したもので、`x5tS256` と `chainVerified` は変えていません。
3. **証明書から SAN を読む。** `features/mtls/x509.ts` に、証明書の DER から SAN の拡張（OID 2.5.29.17）を読む小さな読み取りを置き、4 種類の項目（dNSName、uniformResourceIdentifier、iPAddress、rfc822Name）を取り出します。証明書のほかの部分は解析せず、署名も検証しません。X.509 のライブラリは足さず、Web 標準の API だけで書きました。読めない証明書と、SAN の拡張を二つ持つ証明書は、SAN を持たないものとして扱います。
4. **SAN を登録と照合する。** クライアント認証の前の mTLS のブロック（[自己署名の対応](../self-signed-tls-client-auth/) で足したもの。`features/mtls/client-auth.ts` の `authenticateMtlsClient()`）が、登録した方法に `tls_client_auth` があるときに、`chainVerified` と SAN を確かめます（`features/mtls/subject.ts`）。パイプラインのブロックの数と順序は変えていません。照合の仕方は、ケース [tls_client_auth のクライアントが証明書を提示したとき](./subject-alternative-name/) に記録しました。
5. **主体のメタデータを足した。** `RegisteredClient` に `tlsClientAuthSanDns`、`tlsClientAuthSanUri`、`tlsClientAuthSanIp`、`tlsClientAuthSanEmail` を足しました。動的クライアント登録は、`token_endpoint_auth_method` が `tls_client_auth` の登録で、同じ 4 つのメタデータ（`tls_client_auth_san_dns` など）を検証し、登録したメタデータに残して、201 のレスポンスで返します（mTLS のメタデータを検証するステップ `[validate-mtls-client-metadata]` に足しました）。ちょうど一つでない登録の扱いは、ケース [証明書の主体を一つだけ登録していないとき](./subject-not-exactly-one/) に記録しました。
6. **DN での登録を拒否する。** 動的クライアント登録は、`tls_client_auth` のクライアントの、`tls_client_auth_subject_dn` を持つ登録を拒否します。ケース [証明書の主体を DN で登録しようとしたとき](./subject-dn/) で合意しています。
7. **保存先。** 変えていません。SQL と KV の保存先は、`tls_client_auth` の方法を [自己署名の対応](../self-signed-tls-client-auth/) で受け付けるようにしてあり、主体の 4 つのメンバーは、クライアントのレコードの `payload`（`RegisteredClient` のほかのメンバーを入れる場所）に入ります。
8. **ディスカバリと動的クライアント登録の設定。** 機能が `token_endpoint_auth_methods_supported` に `tls_client_auth` を足します。読み取りを書き換えていない OP でも出ます。動的クライアント登録は、設定 `tokenEndpointAuthMethods` に `tls_client_auth` を挙げた OP でだけ、この方法の登録を受け付けます（既定では受け付けません）。
9. **テストを足した。** SAN の読み取り、IP アドレスの読み取りと比較、照合の関数、登録の検査を、関数のテストで確かめました。トークン、PAR、動的クライアント登録は、エンドポイントへのリクエストでも確かめました（Hono。Next.js はトークンと登録のルート）。テスト用の証明書は、テストの中に DER を base64 で置いています。チェーンを検証する TLS 終端は、読み取りの関数を差し替えて代わりにしました。
10. **リリース。** core は変えていません（認証の方法 `tls_client_auth` は、自己署名の対応で core に足してあります）。cli は、土台の対応と同じ changeset に書き足しました。
11. **しないこと。** 主体の DN での照合、証明書の失効の確認、チェーンの検証はしません。DNS 名のワイルドカードの展開と、大文字と小文字を無視した比較もしません。

## 実装

SAN の読み取りと照合は、機能 `mtls`（Hono は `apps/hono/src/oidc-provider/features/mtls`、Next.js は `apps/nextjs/src/app/_oidc-provider/features/mtls`）に足しました。パイプラインのブロックは、[自己署名の対応](../self-signed-tls-client-auth/) で足したものをそのまま使い、数も順序も変えていません。下は Hono のパスで書きます。

- 証明書の値：`apps/hono/src/oidc-provider/features/mtls/certificate.ts` の `ClientCertificate` に、省略できるメンバー `der` を足しました。同じファイルの `readClientCertificate()` が、`Client-Cert` ヘッダーから取り出した DER を入れ、`chainVerified` を `false` にします。
- SAN の読み取り：`apps/hono/src/oidc-provider/features/mtls/x509.ts` の `readSubjectAlternativeNames()` が、証明書の DER を SAN の拡張（OID 2.5.29.17）まで辿り、4 種類の項目を返します。同じファイルの `sameBytes()` が、IP アドレスのバイト列を比べます。
- 主体の照合：`apps/hono/src/oidc-provider/features/mtls/subject.ts` の `presentsRegisteredSubject()`、`registeredCertificateSubjectOf()`、`matchesRegisteredSubject()`、`parseIpAddress()`。メタデータの名前と `RegisteredClient` のメンバーの対応は、同じファイルの `CERTIFICATE_SUBJECT_METADATA` です。
- 認証への組み込み：`apps/hono/src/oidc-provider/features/mtls/client-auth.ts` の `authenticateMtlsClient()` が、登録した方法に `tls_client_auth` があるときに `presentsRegisteredSubject()` を呼びます。自己署名の照合より先に確かめます。
- クライアントの登録：`apps/hono/src/oidc-provider/features/mtls/config.ts` が、`RegisteredClient` に `tlsClientAuthSanDns`、`tlsClientAuthSanUri`、`tlsClientAuthSanIp`、`tlsClientAuthSanEmail` を足します。
- 動的クライアント登録：`apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` の `registerMtlsClientMetadata()` が、`registeredSubjectMetadataOf()` で主体のメタデータを検証し、登録するメタデータに入れます。ブロックは `apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts` の `[validate-mtls-client-metadata]` です。
- 登録を受け付ける設定：`apps/hono/src/oidc-provider/features/dynamic-client-registration/config.ts` の `tokenEndpointAuthMethods` に `tls_client_auth` を挙げた OP でだけ、この方法の登録を受け付けます。既定には足していません。
- 保存するデータ：スキーマは変えていません。主体の 4 つのメンバーは、SQL では `clients.payload` に、KV ではレコードの `payload` に入ります（`apps/hono/src/oidc-provider/db/sql/clients.ts`、`apps/hono/src/oidc-provider/db/kv/clients.ts`）。動的クライアント登録のクライアントは、登録したメタデータ（`registrationMetadata`）に持ちます。
- ディスカバリ：`apps/hono/src/oidc-provider/features/mtls/feature.ts` が、`token_endpoint_auth_methods_supported` に `tls_client_auth` を足します。
- ドキュメント：読み取りの関数の書き換え方を、`docs/library-document/src/content/docs/guides/mtls.md` に書きました。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、2 つのケースの記録を書いた。
- mTLS の実装を始めたブランチで、この対応の記録を作り、2 つのケースの記録をこの対応の下へ移し、2 つのケースを足した。
- 同じブランチで実装した。実装のときに、計画に次を足した。証明書の値に DER（`der`）を足すこと、保存先を変えないこと、動的クライアント登録の設定、リリース。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
