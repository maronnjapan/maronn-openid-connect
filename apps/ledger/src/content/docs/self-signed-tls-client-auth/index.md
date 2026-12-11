---
title: "自己署名の証明書でクライアントを認証する"
description: クライアント認証の方法 self_signed_tls_client_auth（RFC 8705 §2.2）を足す対応の、全体と実装の計画。
status: implemented
started: 2026-12-10
---

## したこと

機能 `mtls` に、クライアント認証の方法 `self_signed_tls_client_auth` を足しました。クライアントは、`jwks` か `jwks_uri` に証明書（JWK の `x5c`）を登録し、TLS のハンドシェイクで同じ証明書を提示して認証します。クライアントを認証するすべてのエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）で使えます。機能は既定で無効です。`--enable mtls` を付けずに生成した OP で変わるのは、登録した JWK の `x5c` を残すこと（計画の項目 5）と、鍵の用途の既定に `self_signed_tls_client_auth` が増えること（項目 4 と 8）だけです。

## 背景

FAPI 2.0 の認定を MTLS の組み合わせでも取れるようにする一連の対応の、3 番目です。OIDF Conformance Suite は、ディスカバリの `token_endpoint_auth_methods_supported` に `tls_client_auth` か `self_signed_tls_client_auth` のどちらかがあれば、クライアント認証が MTLS の組み合わせを実行します。認定には、自己署名の方法だけで足ります。

証明書の値の受け取りは、[クライアント証明書を受け取り、アクセストークンを証明書に束縛する](../certificate-bound-access-tokens/) で作ったものを使います。

## 実装の計画

1. **core の認証方法に mTLS の二つを足した。** `packages/core` の `ClientAuthMethod` に `tls_client_auth` と `self_signed_tls_client_auth` を足しました。`extractClientCredentials()` は、呼び出し側が証明書で認証を済ませた結果（`ClientAuthContext.mutualTls`、`{ clientId, method }`）を受け取り、リクエストがほかの認証情報を持たず、結果の `clientId` がリクエストの `client_id` と同じときに、その方法を「使われた方法」として返します。`validateClientAuthMethod()` は、mTLS の方法を `private_key_jwt` と同じに扱い、`client_secret` を求めず、登録した方法であることだけを確かめます。証明書の照合そのものは core に置いていません。受け取り方と照合は、利用者が書き換える生成コードの側にあるためです。
2. **mTLS の方法を登録したクライアントが、証明書で認証されなかったときは拒否する。** mTLS の方法だけを登録したクライアントのリクエストが、認証情報を何も持たず、証明書での認証の結果も無いとき、core の `validateClientAuthMethod()` が `invalid_client` で拒否します（方法が `none` になり、登録した方法と合わないため）。機能 `mtls` を持たない OP でも、mTLS の方法を登録したクライアントは認証に失敗します。
3. **証明書を登録と照合するブロックを、クライアント認証の前に置いた。** 6 つのエンドポイントのパイプライン（Hono の `pipeline.ts` と Next.js の `route.ts`）に、mTLS のブロック（トークンは `[authenticate-mtls-client]`、ほかは `[authenticate-mtls-pushing-client]` など、エンドポイントごとの名前）を、`[authenticate-client]` の前に足しました。ブロックは `client_id` でクライアントを引き、`self_signed_tls_client_auth` を登録していれば証明書を照合し、認証できたときだけ結果を返します（`features/mtls/client-auth.ts` の `authenticateMtlsClient()`）。認証できなかったときはエラーを投げず、結果なしで次へ進みます。`[authenticate-client]` のステップは、その結果を core へ渡します。認証の流れ（方法の確認、失敗のエラー）は、いまのステップのまま使います。機能を持たない OP では、CLI がブロックを取り除き、結果は常に無しになります。照合の仕方は、ケース [self_signed_tls_client_auth のクライアントが証明書を提示したとき](./self-signed-certificate/) で合意しています。
4. **証明書を登録する鍵の用途を足した。** クライアントの鍵は用途ごとに引くので（core の `ClientKeyResolver`）、用途 `self_signed_tls_client_auth` を足しました。照合は、この用途に登録した JWK の `x5c` だけを読みます。`private_key_jwt` の用途だけに登録した JWK は読みません。`jwks_uri` を登録したクライアントのために、設定 `clientJwksUriPurposes` の既定にこの用途を足しました。`jwks_uri` の証明書をクライアントが入れ替えた直後でも認証できるように、キャッシュした鍵のどれとも一致しないときは、提示された証明書の SHA-256 を `kid` の手がかりにしてもう一度読みます（見慣れない `kid` は、間隔を抑えた取り直しの合図になります）。`jwks_uri` を取得できないときは、一致する証明書が無いものとして扱います。
5. **登録した JWK の `x5c` を残す。** core の `Jwk` に `x5c` を足し、`jwks_uri` から取得した JWK の正規化（core の `parseClientJwkSet()`）と、動的クライアント登録の JWK の正規化（`packages/experimental` の `validateJwk()`）が、`x5c` を捨てないようにしました。base64 の文字列の空でない配列だけを残し、それ以外の形の `x5c` は、エラーにせず取り除きます。動的クライアント登録のレスポンスの `jwks` にも、残した `x5c` が出るようになります。
6. **PAR のクライアント認証にも通した。** PAR は `packages/experimental` の `resolveParClient()` でクライアントを引くので、この関数が証明書での認証の結果（`mutualTls`）を受け取り、core へ渡すようにしました。
7. **保存先。** メモリの保存先は変えていません。SQL の保存先は、`client_auths.client_auth_type` の CHECK 制約に mTLS の二つの方法を足しました。`client_secrets` の CHECK 制約は、シークレットを持つ二つの方法のままです。mTLS の方法の行は、`private_key_jwt` と同じく、シークレットの行を持ちません。前の CLI で作った SQL のデータベースは、テーブルを作り直す必要があります（手順は CLI の README とドキュメントに書きました。SQLite でだけ確かめています）。KV の保存先は、レコードの型に二つの方法を足しました。
8. **ディスカバリと動的クライアント登録。** 機能が `token_endpoint_auth_methods_supported` に `self_signed_tls_client_auth` を足します。イントロスペクションとリボケーションのエンドポイントの認証方法の一覧（`introspection_endpoint_auth_methods_supported` など）には足していません。動的クライアント登録は、設定 `tokenEndpointAuthMethods` に `self_signed_tls_client_auth` を挙げた OP でだけ、この方法の登録を受け付けます（既定では受け付けません）。登録した `jwks` の鍵を割り当てる用途（設定 `jwksPurposes`）の既定に、`self_signed_tls_client_auth` を足しました。動的クライアント登録は、この方法を登録するクライアントが証明書（`x5c` を持つ JWK か `jwks_uri`）を登録したかどうかを確かめません。証明書の無い登録は受け付けますが、そのクライアントは認証できません。
9. **テストを足した。** core の関数、照合の関数（`features/mtls/client-auth.test.ts`）、6 つのエンドポイントのステップを、関数とエンドポイントへのリクエストの両方でテストしました（Hono）。Next.js は、6 つのルートのテストで確かめます。保存先（SQL のスキーマと読み書き、KV）のテストも足しました。
10. **リリース。** core を minor で上げ（`ClientAuthMethod` の値が増え、`Jwk` に `x5c` が増えます）、リリース契約に従って experimental と google-login の core の peer の下限を上げました。cli は、土台の対応と同じ changeset に書き足しました。
11. **しないこと。** `x5c[0]` の公開鍵と、JWK のほかのメンバーの一致は確かめません。チェーンも検証しません。OIDF Conformance Suite の FAPI 2.0 のプランを MTLS の組み合わせで実行する設定は、この対応では足していません。

## 実装

照合のコードは機能 `mtls`（Hono は `apps/hono/src/oidc-provider/features/mtls`、Next.js は `apps/nextjs/src/app/_oidc-provider/features/mtls`）に、認証の方法の定義は core に置きました。下は Hono のパスで書きます。照合の中身は、ケース [self_signed_tls_client_auth のクライアントが証明書を提示したとき](./self-signed-certificate/) の「実装」にあります。

- core の認証の方法：`packages/core/src/token-request.ts` の `ClientAuthMethod` に `tls_client_auth` と `self_signed_tls_client_auth` を足しました。
- core のクライアント認証：`packages/core/src/client-auth.ts` の `extractClientCredentials()` が、証明書での認証の結果（`mutualTls`）を受け取り、ほかの認証情報の無いリクエストで、その方法を使われた方法として返します。同じファイルの `validateClientAuthMethod()` が、mTLS の方法だけを登録したクライアントの、結果の無いリクエストを `invalid_client` で拒否します。
- 照合の関数：`apps/hono/src/oidc-provider/features/mtls/client-auth.ts` の `authenticateMtlsClient()`、`presentsRegisteredCertificate()`、`matchesRegisteredCertificate()`、`registeredCertificateThumbprintOf()`。
- トークンエンドポイント：`apps/hono/src/oidc-provider/endpoints/token/pipeline.ts` の `[authenticate-client]` の前に、ブロック `[authenticate-mtls-client]` を足しました。ステップは `apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.ts` の `authenticateMtlsTokenClient()` です。
- PAR：`apps/hono/src/oidc-provider/features/par/endpoints/par/pipeline.ts` に `[authenticate-mtls-pushing-client]`（`apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-pushing-client.ts` の `authenticateMtlsPushingClient()`）。
- イントロスペクション：`apps/hono/src/oidc-provider/features/introspection/endpoints/introspection/pipeline.ts` に `[authenticate-mtls-introspection-client]`（`apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-introspection-client.ts` の `authenticateMtlsIntrospectionClient()`）。
- リボケーション：`apps/hono/src/oidc-provider/features/revocation/endpoints/revocation/pipeline.ts` に `[authenticate-mtls-revocation-client]`（`apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-revocation-client.ts` の `authenticateMtlsRevocationClient()`）。
- デバイス認可：`apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device-authorization/pipeline.ts` に `[authenticate-mtls-device-client]`（`apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-device-client.ts` の `authenticateMtlsDeviceClient()`）。
- CIBA：`apps/hono/src/oidc-provider/features/ciba/endpoints/backchannel-authentication/pipeline.ts` に `[authenticate-mtls-ciba-client]`（`apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-ciba-client.ts` の `authenticateMtlsCibaClient()`）。
- クライアント認証のステップ：`apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.ts` の `authenticateTokenClient()` が、ブロックの結果（`mutualTls`）を受け取って core へ渡します。ほかの 5 つのエンドポイントの `authenticate-client.ts` も同じに変えました。
- PAR のクライアントの解決：`packages/experimental/src/par/par-request.ts` の `resolveParClient()` が、`mutualTls` を受け取って core へ渡します。
- 証明書の登録（`x5c`）：`packages/core/src/jwks.ts` の `Jwk` に `x5c` を足し、`packages/core/src/client-jwks-uri.ts` の `parseClientJwkSet()` と、`packages/experimental/src/dynamic-client-registration/metadata-values.ts` の `validateJwk()` が、`x5c` を残すようにしました。
- 設定：`apps/hono/src/oidc-provider/config.ts` の `clientJwksUriPurposes` の既定と、`apps/hono/src/oidc-provider/features/dynamic-client-registration/config.ts` の `jwksPurposes` の既定に、用途 `self_signed_tls_client_auth` を足しました。
- 保存するデータ（SQL）：`apps/hono/src/oidc-provider/db/sql/schema.ts` と `apps/hono/src/oidc-provider/db/sql/schema.sql` の `client_auths.client_auth_type` の CHECK 制約に、二つの方法を足しました。`apps/hono/src/oidc-provider/db/sql/clients.ts` は、`isSecretClientAuthType()` でシークレットを持つ方法を見分け、mTLS の方法の行には `client_secrets` の行を作りません。
- 保存するデータ（KV）：`apps/hono/src/oidc-provider/db/kv/clients.ts` が、mTLS の方法を、シークレットを持たない `client_auths` のエントリーとして読み書きします。
- ディスカバリ：`apps/hono/src/oidc-provider/features/mtls/feature.ts` が、`token_endpoint_auth_methods_supported` に `self_signed_tls_client_auth` を足します。
- Next.js：同じブロックを、`apps/nextjs/src/app/token/route.ts`、`apps/nextjs/src/app/(par)/par/route.ts`、`apps/nextjs/src/app/(introspection)/introspect/route.ts`、`apps/nextjs/src/app/(revocation)/revoke/route.ts`、`apps/nextjs/src/app/(device-authorization-grant)/device_authorization/route.ts`、`apps/nextjs/src/app/(ciba)/backchannel_authentication/route.ts` に足しました。
- リリース：core の変更は `.changeset/core-mutual-tls-client-auth.md` に、peer の下限の変更は `.changeset/core-0-14-0-peer-compatibility.md` に書きました。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、ケースの記録を書いた。
- mTLS の実装を始めたブランチで、この対応の記録を作り、ケースの記録をこの対応の下へ移した。
- `self_signed_tls_client_auth` を実装した。計画には無かった、証明書を登録する鍵の用途（項目 4）と保存先の変更（項目 7）を足した。関数ごとの意図は、変更メモ `apps/map/changes/self-signed-tls-client-auth.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
