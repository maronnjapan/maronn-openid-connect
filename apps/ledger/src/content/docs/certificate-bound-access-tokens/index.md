---
title: "クライアント証明書を受け取り、アクセストークンを証明書に束縛する"
description: mTLS（RFC 8705）の機能を足し、クライアント証明書の値を受け取って、アクセストークンをその証明書に束縛する対応の、全体と実装の計画。
status: implemented
started: 2026-12-10
---

## したこと

mTLS（RFC 8705）の機能 `mtls` を足しました。機能を有効にした OP は、TLS 終端から渡されたクライアント証明書の値を受け取り、証明書束縛を登録したクライアントのアクセストークンをその証明書に束縛し、UserInfo エンドポイントで束縛を確かめます。mTLS 用のエンドポイントの別名（`mtls_endpoint_aliases`）にも対応しました。機能は既定で無効です。

パブリッククライアントのリフレッシュトークンを証明書に束縛するかは、人の選択を待っていて、まだ実装していません（計画の項目 10）。リフレッシュトークンは、どのクライアントのものも証明書に束縛していません。

## 背景

FAPI 2.0 の認定を MTLS の組み合わせでも取れるようにする一連の対応の、2 番目です（1 番目は [FAPI 2.0 の土台](../fapi-2-0-foundation/)）。FAPI 2.0 は、アクセストークンの送信者制約に DPoP か mTLS を求めます。いまの OP が持つのは DPoP だけです。

この対応は、証明書でクライアントを認証しません。クライアント認証は、後の対応（[self_signed_tls_client_auth](../self-signed-tls-client-auth/)、[tls_client_auth](../tls-client-auth/)）で足します。証明書束縛とクライアント認証は、互いに独立に使えます（RFC 8705 §4）。

## 実装の計画

1. **機能 `mtls` を、拡張の段に足した。** CLI の機能の一覧（`packages/cli/src/registry.ts`）に `mtls` を足し、`--enable mtls` で生成します。段は DPoP と同じ「拡張」で、コードはすべて生成する OP の `features/mtls/`（Next.js は `_oidc-provider/features/mtls/`）に置き、Web Crypto だけを使います。証明書の受け取り方と照合は利用者が環境に合わせて書き換えるものなので、パッケージの中に置かず、生成するコードに置きます。既定では生成しません。
2. **クライアント証明書の値を受け取る。** リクエストから値を取り出す関数（`features/mtls/request.ts` の `mtlsRequestOf()`）が `Client-Cert` ヘッダーを取り出し、`features/mtls/certificate.ts` の `readClientCertificate()` が RFC 9440 の形（証明書の DER を base64 にして両側をコロンで囲んだもの）を読んで、証明書の値（`x5tS256`、`chainVerified`）を返します。ヘッダーが無いとき、形が正しくないときは、証明書なしとして扱います。ほかの環境の利用者は、この二つの関数を書き換えます。`chainVerified` は、既定の関数では常に `false` で、この対応では読む処理がありません（[tls_client_auth](../tls-client-auth/) が読みます）。振る舞いは、ケース [クライアント証明書の値を受け取るとき](./client-certificate-source/) で合意しています。
3. **トークンを束縛する値を、機能のブロックが順に決める形にする。** トークンエンドポイントのパイプライン（Hono の `endpoints/token/pipeline.ts`、Next.js の `token/route.ts`）は、束縛（`tokenBinding`）を DPoP のブロックの結果として受け取っていました。これを、機能のブロックごとに値を受け取り（mTLS のブロックの `certificateTokenBinding`、DPoP のブロックの `dpopTokenBinding`）、その後のブロックが先に決まったほうを選ぶ形（`certificateTokenBinding ?? dpopTokenBinding`）に変えました。mTLS のブロックを DPoP のブロックの前に置き、mTLS が決めなかったときだけ DPoP の値が使われます。機能どうしは互いを import しません。DPoP のステップが返す値の名前は、`tokenBinding` から `dpopTokenBinding` に変えました。選んだ値を確かめて `tokenBinding` として後のステップへ渡すのは、[FAPI 2.0 の土台](../fapi-2-0-foundation/) で足したステップ `[require-sender-constraint]` です。機能を持たない生成物では、CLI が、消えたブロックの値の代わりに `const certificateTokenBinding = undefined;` と `const dpopTokenBinding = undefined;` を置きます。はじめは、パイプラインの先頭で宣言した変数に、機能のブロックが `??=` で入れる形にしていました。その形では、ステップを呼ばない宣言が流れの最初の場面になり、地図でその場面から呼び出しの中へ入れなかったので、ほかのブロックと同じ、ステップの戻り値を `const` で受け取る形に直しました。
4. **証明書束縛を登録したクライアントのトークンを、証明書に束縛する。** mTLS のブロック（`[bind-client-certificate]`、`features/mtls/steps/bind-client-certificate.ts`）を、クライアント認証の後、DPoP のブロックの前に置きます。束縛の表し方は、ケース [証明書束縛を登録したクライアントが証明書を提示してトークンを求めたとき](./certificate-bound-access-token-issued/) に記録しました。トークンの発行と保存、イントロスペクションは、DPoP のために作った束縛の受け渡し（`token-binding.ts`）をそのまま使うので、変えていません。検査の失敗は、機能のエラー（`MtlsError`）をステップがエンドポイントのエラーに変えて投げるので、パイプラインに mTLS のための `catch` はありません。
5. **証明書束縛を登録したクライアントが証明書を提示しなかったときは拒否する。** 同じブロックが、クライアント認証の後に `invalid_request` で拒否します。ケース [証明書束縛を登録したクライアントが証明書を提示しなかったとき](./certificate-bound-client-without-certificate/) で合意しています。
6. **証明書束縛を登録したクライアントが DPoP proof を送ったときは拒否する。** 同じブロックが、`DPoP` ヘッダーがあるかどうかを自分で読み、あれば `invalid_request` で拒否します。DPoP の機能を import しないので、DPoP の機能を持たない OP でも同じに動きます。ケース [証明書束縛を登録したクライアントが DPoP proof を送ったとき](./certificate-bound-client-with-dpop-proof/) で合意しています。
7. **証明書束縛を登録していないクライアントのトークンは、証明書に束縛しない。** mTLS のブロックは何も決めず、DPoP のブロックがこれまでどおり決めます。ケース [証明書束縛を登録していないクライアントが証明書を提示したとき](./certificate-from-client-without-binding-registration/) で合意しています。
8. **UserInfo エンドポイントで束縛を確かめる。** UserInfo のパイプラインに mTLS のブロック（`[verify-certificate-bound-access-token]`）を足し、アクセストークンを取得した後に、束縛した証明書と提示された証明書を比べます。振る舞いは、ケース [証明書束縛のアクセストークンが、束縛した証明書なしで使われたとき](./certificate-bound-access-token-without-its-certificate/) に記録しました。
9. **クライアントのメタデータを足す。** `RegisteredClient` に `tlsClientCertificateBoundAccessTokens` を足します。動的クライアント登録は、`tls_client_certificate_bound_access_tokens` を真偽値として受け取り、登録したメタデータに残します（登録のパイプラインの mTLS のブロック `[validate-mtls-client-metadata]`）。DPoP の束縛と両方を `true` にした登録は拒否します。拒否するのは動的クライアント登録だけで、設定やデータベースに直接書いたクライアントは登録の時点では検査しません（そのクライアントにはトークンを発行しません）。ケース [DPoP の束縛と証明書束縛の両方を登録しようとしたとき](./both-sender-constraints/) で合意しています。
10. **パブリッククライアントのリフレッシュトークンの束縛は、合意してから実装する。** RFC 8705 §4 が SHOULD とする振る舞いで、方針のまとめには無かったので、ケース [証明書束縛を登録したパブリッククライアントにリフレッシュトークンを発行するとき](./certificate-bound-refresh-token-of-public-client/) に提案として載せました。合意するまでは、リフレッシュトークンを束縛しません。
11. **`mtls_endpoint_aliases` に対応した。** 設定 `mtlsEndpointAliases`（メタデータの名前から別名の URL への対応、既定は空）を足しました。機能がディスカバリに出し、DPoP proof の `htu` の検査と、クライアントアサーションの `aud` の検査が、別名の URL も受け付けます。設定は、mTLS の機能の設定ではなく、OP の設定（`ProviderConfig`）に置きました。別名を読む `client-auth.ts` と DPoP の機能が、mTLS の機能のファイルを import せずに済むようにするためです。そのため、mTLS の機能を持たない OP でも、設定に別名を書けば二つの検査は別名を受け付けます（ディスカバリには出ません）。ケース [mTLS 用のエンドポイントを別のホストに置くとき](./mtls-endpoint-aliases/) で合意しています。
12. **テストを足した。** 機能の関数とステップのテストを Hono に、証明書の読み取りなど共有するモジュールのテストを Hono と Next.js の両方に足しました。Hono のステップのテストは、トークンエンドポイント、UserInfo エンドポイント、登録エンドポイントへリクエストを送って確かめます。Next.js は、トークンと UserInfo のルートのテストで確かめます。
13. **CLI、サンプル、ドキュメント。** CLI のテストと機能の組み合わせのテストに `mtls` を足し、CLI の README とライブラリのドキュメントに機能の使い方を書きました。samples は CLI から再生成しました。どのサンプルも `mtls` を有効にしていないので、サンプルに増えたのは、設定と、機能に属さない共有のファイル（`mtls-endpoint-aliases.ts` など）だけです。
14. **しないこと。** OP は TLS を終端せず、証明書も検証しません。nginx など RFC 9440 の形を出せない TLS 終端のための変換は、この対応では作りません。適合性テストへの FAPI 2.0 のプランの追加は、[FAPI 2.0 の土台](../fapi-2-0-foundation/) で行いました（private_key_jwt + DPoP の組み合わせ）。MTLS の組み合わせのプランは、クライアント認証の対応の後に足します。core は変えていません。

## 実装

機能のコードは、Hono では `apps/hono/src/oidc-provider/features/mtls` に、Next.js では `apps/nextjs/src/app/_oidc-provider/features/mtls` に、同じファイル名と同じ関数名で置きました。下は Hono のパスで書きます。ケースごとの実装は、それぞれのケースの記録の「実装」に書いています。

- 機能の定義：`apps/hono/src/oidc-provider/features/mtls/feature.ts` が機能 `mtls` を定義し、ディスカバリのメタデータに `tls_client_certificate_bound_access_tokens: true` と `mtls_endpoint_aliases` を足します。
- CLI：`packages/cli/src/registry.ts` の機能の一覧に `mtls` を足しました。`--enable mtls` を付けない生成物では、`packages/cli/src/generate.ts` が、消えたブロックの値の代わりに `const certificateTokenBinding = undefined;` を置きます。
- リクエストの値の取り出し：`apps/hono/src/oidc-provider/features/mtls/request.ts` の `mtlsRequestOf()` が、`Client-Cert` と `DPoP` のヘッダーを取り出します。
- 証明書の値の読み取り：`apps/hono/src/oidc-provider/features/mtls/certificate.ts` の `readClientCertificate()` が、`decodeClientCertHeader()` で証明書の DER を取り出し、`certificateThumbprintOf()` でその SHA-256（`x5tS256`）を求めます。
- 束縛の検査の関数：`apps/hono/src/oidc-provider/features/mtls/binding.ts` に、登録を読む `tlsClientCertificateBoundAccessTokensOf()`、`DPoP` ヘッダーのあるリクエストを拒否する `rejectDpopProofOfCertificateBoundClient()`、証明書の無いリクエストを拒否する `requireClientCertificate()`、`cnf` の値を作る `buildCertificateConfirmation()`、レコードの `cnf` から束縛した証明書を読む `readCertificateThumbprint()`、提示された証明書と比べる `validateCertificateBoundAccessToken()` を置きました。
- 検査の失敗：`apps/hono/src/oidc-provider/features/mtls/errors.ts` の `MtlsError` で表します。`apps/hono/src/oidc-provider/features/mtls/error-responses.ts` の `tokenEndpointErrorOf()` と `userInfoEndpointErrorOf()` が、それをエンドポイントのエラーに変えます。
- トークンエンドポイント：`apps/hono/src/oidc-provider/endpoints/token/pipeline.ts` の、クライアント認証のブロックの後、DPoP のブロックの前に、ブロック `[bind-client-certificate]` を足しました。ステップは `apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts` の `bindClientCertificate()` で、束縛（`certificateTokenBinding`）か `undefined` を返します。
- 束縛の受け渡し：同じパイプラインが、`certificateTokenBinding ?? dpopTokenBinding` を `apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.ts` の `requireSenderConstraint()` に渡し、返った値（`tokenBinding`）を、発行と保存のステップへ渡します。
- DPoP のステップ：`apps/hono/src/oidc-provider/features/dpop/steps/verify-dpop-proof.ts` の `verifyDpopTokenRequest()` が返す値の名前を、`tokenBinding` から `dpopTokenBinding` に変えました。
- トークンへの反映：`apps/hono/src/oidc-provider/token-binding.ts` の `accessTokenClaimsOf()`（JWT の `cnf`）、`accessTokenRecordOf()`（保存するレコードの `cnf`）、`tokenTypeOf()`（`token_type`）、`withTokenBinding()`（イントロスペクションの `cnf`）が、束縛をトークンに入れます。DPoP のために作ってあったモジュールで、この対応では変えていません。
- UserInfo エンドポイント：`apps/hono/src/oidc-provider/endpoints/userinfo/pipeline.ts` の、アクセストークンを取得した後に、ブロック `[verify-certificate-bound-access-token]` を足しました。ステップは `apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts` の `verifyCertificateBoundUserInfoAccess()` です。
- 動的クライアント登録：`apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts` に、ブロック `[validate-mtls-client-metadata]` を足しました。ステップは `apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` の `registerMtlsClientMetadata()` です。
- クライアントの登録：`apps/hono/src/oidc-provider/features/mtls/config.ts` が、`RegisteredClient` にメンバー `tlsClientCertificateBoundAccessTokens` を足します。保存先のスキーマは変えていません。このメンバーは、SQL では `clients.payload` に、KV ではレコードの `payload` に入ります（`apps/hono/src/oidc-provider/db/sql/clients.ts`、`apps/hono/src/oidc-provider/db/kv/clients.ts`）。
- エンドポイントの別名：`apps/hono/src/oidc-provider/config.ts` に設定 `mtlsEndpointAliases`（既定は空）を足し、`apps/hono/src/oidc-provider/mtls-endpoint-aliases.ts` に `publishedMtlsEndpointAliases()` と `mtlsEndpointAliasOf()` を置きました。
- Next.js：同じブロックを、`apps/nextjs/src/app/token/route.ts`、`apps/nextjs/src/app/userinfo/route.ts`、`apps/nextjs/src/app/(dynamic-client-registration)/register/route.ts` に足しました。
- ドキュメントとリリース：使い方を `docs/library-document/src/content/docs/guides/mtls.md` と `packages/cli/README.md` に書き、changeset を `.changeset/cli-fapi-2-0-settings-and-mtls.md` に置きました。

パブリッククライアントのリフレッシュトークンの束縛（計画の項目 10）は、まだ実装していません。

## 合意

人の確認はまだです。選ぶ余地があるケースだけを実装の前に相談し、ほかは実装してから人が確認します。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、6 つのケースの記録を書いた。
- mTLS の実装を始めたブランチで、この対応の記録を作り、6 つのケースの記録をこの対応の下へ移し、3 つのケースを足した。
- 証明書の値の受け取り、証明書束縛のアクセストークンの発行と UserInfo での検査、動的クライアント登録のメタデータ、`mtls_endpoint_aliases` を実装した。パブリッククライアントのリフレッシュトークンの束縛は、人の選択を待っている。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- PR の CI で、地図の E2E（トークンエンドポイントの流れの最初の場面から呼び出しの中へ入るテスト）が落ちた。トークンエンドポイントの先頭に置いた `let tokenBinding` が、最初の場面になっていたためである。束縛の受け渡しを、計画の 3 に書いた `const` の形に直した。OP の応答は変えていない。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
