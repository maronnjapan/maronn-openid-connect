---
title: "FAPI 2.0 の土台になる 3 つの設定を足す"
description: FAPI 2.0 Security Profile が認可サーバーに求める 3 つの要求を、既定では無効の設定として足し、適合性テストに FAPI 2.0 のプランを足した対応の、全体と実装の計画。
status: implemented
started: 2026-12-10
---

## したこと

FAPI 2.0 Security Profile が認可サーバーに求める振る舞いのうち、OP に無かった 3 つを、設定で有効にできるようにしました。どの設定も既定は `false` で、設定しない OP の動きは変えていません。

- `requireIssuerAsClientAssertionAudience`：クライアントアサーションの `aud` に、issuer の文字列だけを受け付けます。
- `requireSenderConstrainedAccessTokens`：束縛の決まらないトークンリクエストと、認可エンドポイントからアクセストークンを返す `response_type` を拒否します。
- `requireConfidentialClients`：パブリッククライアントを、登録でも、登録済みのクライアントのリクエストでも受け付けません。

あわせて、適合性テスト（tests/conformance）に FAPI 2.0 のプラン（private_key_jwt + DPoP）を足し、`samples/hono-cloudflare` を、環境変数一つで FAPI 2.0 の設定の OP として起動できるようにしました。このプランは、この実装ではまだ Suite で実行していません。

## 背景

mTLS（RFC 8705）のクライアント認証と証明書束縛を足し、FAPI 2.0 の認定を MTLS の組み合わせ（private_key_jwt + MTLS、MTLS + MTLS、MTLS + DPoP）でも取れるようにするのが、一連の対応の目的です。進める順番は、この対応（FAPI の土台）、[証明書束縛のトークン](../certificate-bound-access-tokens/)、[self_signed_tls_client_auth](../self-signed-tls-client-auth/)、[tls_client_auth](../tls-client-auth/) です。

2026-12-06 に、main と同じコードの OP に、FAPI 2.0 のプラン（`fapi2-security-profile-final-test-plan`）を private_key_jwt + DPoP で 1 回実行しました。53 のモジュールのうち 43 が通り、OP の振る舞いで落ちたのは 1 つだけでした。クライアントアサーションの `aud` が PAR エンドポイントの URL のものと、issuer を含む配列のものを、OP が受け付けたためです。残りの 9 は、Suite のスキップが 2、テスト構成の調整が 3、スクリーンショットの提出が 4 で、OP の振る舞いの問題ではありません。

## 実装の計画

4 つのケースはどれも選ぶ余地があり、2026-12-10 に会話で合意してから実装しました。

1. **クライアントアサーションの `aud` を issuer の文字列に限る設定を足した。** 設定 `requireIssuerAsClientAssertionAudience`（既定は `false`）を `ProviderConfig` に足しました。クライアントアサーションを検証する関数（Hono と Next.js の `verifyPrivateKeyJwtAssertion()`）が、`true` のときに core の `aud` の検査へ issuer だけを渡し（`clientAssertionAudiencesOf()`）、その前に配列の `aud` を拒否します（`requireStringAudienceWhenIssuerOnly()`）。core の `validateClientAssertionClaims()` は、受け付ける値を一つでも含む配列を通すので、配列の拒否はアプリの側に置きました。core を変えないので、設定が `false` の OP と、core を直接使う利用者の振る舞いは変わりません。振る舞いは、ケース [クライアントアサーションの aud が issuer の文字列でなかったとき](./client-assertion-audience-not-issuer/) にあります。
2. **送信者制約のないアクセストークンを発行しない設定を足した。** 設定 `requireSenderConstrainedAccessTokens`（既定は `false`）を足し、トークンエンドポイントに、束縛（`tokenBinding`）の決まらなかったリクエストを拒否するステップ `[require-sender-constraint]` を足しました。束縛を決める機能が二つ（dpop と mtls）あるので、どちらの機能にも属さないトークンエンドポイントのステップにし、束縛を決めるブロックの後、どのグラントよりも前に置きました。そのために、トークンエンドポイントの `tokenBinding` を、DPoP のブロックが作る値から、このステップが返す値に変えています。トークンエンドポイントは、束縛を決めるブロックの値のうち先に決まったほう（`certificateTokenBinding ?? dpopTokenBinding`）をこのステップ（`requireSenderConstraint()`）に渡し、ステップは、拒否しなければ受け取った値をそのまま返します。束縛を確かめるステップが束縛を渡すので、確かめる前の値を読むグラントを前に置く並べ替え（`--flow`）はできません。既定の並びでは ID-JAG の発行（アクセストークンを発行しないグラント）よりも前にあるので、束縛の無いそのリクエストも拒否します。振る舞いは、ケース [束縛の無いトークンリクエストが届いたとき](./unbound-request-when-sender-constraint-required/) にあります。
3. **同じ設定で、認可エンドポイントからアクセストークンを返す `response_type` を断るようにした。** OP が答える `response_type` の一覧（`supportedResponseTypes()`）から、設定が `true` のときに `token` を含むものを落としました。この一覧は、ディスカバリ、認可リクエストの検証、動的クライアント登録の検証が共有しているので、動的クライアント登録も `token` を含む `response_types` の登録を拒否します。登録の拒否は提案に書いていなかった点です。振る舞いは、ケース [認可エンドポイントでアクセストークンを返す response_type が届いたとき](./access-token-response-type-when-sender-constraint-required/) にあります。
4. **機密クライアントだけを受ける設定を足した。** 設定 `requireConfidentialClients`（既定は `false`）を足し、登録（`acceptedClientAuthMethods()`）、ディスカバリ（同じ関数）、クライアントを認証する 6 つのエンドポイント（`rejectPublicClient()`）、認可エンドポイント（`isPublicClientRejected()`）で断ります。振る舞いは、ケース [パブリッククライアントが使おうとしたとき](./public-client-when-confidential-required/) にあります。
5. **適合性テストに FAPI 2.0 のプランを足した。** tests/conformance に、プラン `fapi2`（`fapi2-security-profile-final-test-plan`、private_key_jwt + DPoP、plain FAPI、OpenID Connect）を足しました。設定を作るスクリプト、実行のスクリプト、ワークフロー（`conformance.yml`）、README を変えています。
   - プランを動かす OP は `samples/hono-cloudflare` です。`--enable dpop` を足して生成し直し、環境変数 `OIDC_FAPI2_SECURITY_PROFILE=1` で、PAR の必須、3 つの設定、ES256 の署名鍵、60 秒の認可コード、リフレッシュトークンのローテーションなしをまとめて有効にします。人の返事「フロントも DPoP を出して使うようにして」を、このサンプルを `--enable dpop` で生成して FAPI のプランに使う、と読んで進めました。この読みは、人にまだ確かめていません。
   - プランのクライアントには `dpop_bound_access_tokens` を登録していません。束縛の無いトークンリクエストを、クライアントの登録ではなく、設定 `requireSenderConstrainedAccessTokens` が拒否することを検査させるためです。
   - OP の前の TLS 終端（`tests/conformance/nginx/op-tls.conf`）の TLS 1.2 の暗号スイートを、プランが検査する BCP 195 の 4 つに絞りました。この変更は、ほかのプランの実行にも効きます。
   - 53 のモジュールのうち、Suite がスキップするものが 2、スクリーンショットの提出が要るものが 4、ログインの画面で人が拒否するものが 1 あります。OP は PAR の `request_uri` を、認可エンドポイントに最初に来たときに使用済みにします。FAPI 2.0 Security Profile §5.3.2.2 の注 3 は、認可の完了まで使えることを勧めているので、`par-ensure-reused-request-uri-prior-to-auth-completion-succeeds` は警告になる見込みです。この振る舞いは、この対応では変えていません。
   - **このプランは、この実装ではまだ Suite で実行していません。** 作業した環境で Docker が動かなかったためです。2026-12-10 に、FAPI 2.0 の設定で起動したサンプルに HTTP でリクエストを送り、PAR、private_key_jwt、DPoP の一連の流れと、3 つの設定の拒否を確かめました。最初の CI の実行で確かめることは、`tests/conformance/README.md` の「FAPI 2.0 Security Profile OP（未実行）」に書いています。
6. **サンプルを生成し直した。** 4 つのサンプルを CLI で生成し直しました。`samples/hono-cloudflare` は `--enable dpop` を足したので、`features/dpop/` が増えています。
7. **ドキュメントと変更メモ。** CLI の README とライブラリのドキュメントに 3 つの設定を書き、関数ごとの意図を変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` に書きました。
8. **しないこと。** リフレッシュトークンのローテーションに猶予は作りません。適合性テストは、ローテーションなし（`refreshTokenRotationEnabled: false`）で実行します。core は変えていません。

## 実装

3 つの設定は OP の設定（`ProviderConfig`）に置き、それを読む関数を、機能に属さない共有のファイルに置きました。Hono は `apps/hono/src/oidc-provider`、Next.js は `apps/nextjs/src/app/_oidc-provider` の下の、同じファイル名と同じ関数名です。下は Hono のパスで書きます。ケースごとの実装は、それぞれのケースの記録の「実装」に書いています。

- 設定：`apps/hono/src/oidc-provider/config.ts` に、`requireIssuerAsClientAssertionAudience`、`requireSenderConstrainedAccessTokens`、`requireConfidentialClients` を足しました。既定はどれも `false` です。
- クライアントアサーションの `aud`：`apps/hono/src/oidc-provider/client-auth.ts` の `verifyPrivateKeyJwtAssertion()` が、`requireStringAudienceWhenIssuerOnly()` と `clientAssertionAudiencesOf()` を呼びます。
- 束縛の無いトークンリクエスト：`apps/hono/src/oidc-provider/endpoints/token/pipeline.ts` に、ブロック `[require-sender-constraint]` を足しました。ステップは `apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.ts` の `requireSenderConstraint()` です。
- アクセストークンを返す `response_type`：`apps/hono/src/oidc-provider/endpoints/authorize/response-type.ts` の `supportedResponseTypes()` が、設定が `true` のときに `token` を含むものを落とします。
- 機密クライアントだけを受ける設定：`apps/hono/src/oidc-provider/confidential-clients.ts` に `acceptedClientAuthMethods()` と `isPublicClientRejected()` を置き、`apps/hono/src/oidc-provider/client-auth.ts` に `rejectPublicClient()` を足しました。
- 一覧を読む場所：ディスカバリ（`apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.ts` の `buildDiscoveryMetadata()`）、認可リクエストの検証（`apps/hono/src/oidc-provider/endpoints/authorize/steps/validate-request.ts` の `validateAuthorizationRequestParams()`）、動的クライアント登録の検証（`apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts` の `validateRegistrationMetadata()`）。
- Next.js：`apps/nextjs/src/app/_oidc-provider/client-auth.ts`、`apps/nextjs/src/app/_oidc-provider/confidential-clients.ts`、`apps/nextjs/src/app/_oidc-provider/endpoints/authorize/response-type.ts`、`apps/nextjs/src/app/_oidc-provider/endpoints/token/steps/require-sender-constraint.ts` に同じ関数を置き、`apps/nextjs/src/app/token/route.ts` に同じブロックを足しました。
- 適合性テストのプラン：`tests/conformance/scripts/create-op-config.mjs` に、プラン `fapi2`（`FAPI2_OP_TEST_PLAN`）と、そのモジュールの一覧を足しました。`tests/conformance/scripts/run-op.sh` が、このプランのときだけ、サンプルの OP に `OIDC_FAPI2_SECURITY_PROFILE=1` を渡します。
- 適合性テストの TLS 終端とワークフロー：`tests/conformance/nginx/op-tls.conf` の TLS 1.2 の暗号スイートを 4 つに絞り、`.github/workflows/conformance.yml` にプランを足しました。手順と、まだ実行していないことは `tests/conformance/README.md` に書きました。
- サンプル：`samples/hono-cloudflare/src/app.ts` が、環境変数 `OIDC_FAPI2_SECURITY_PROFILE` が `1` のときに、PAR の必須、3 つの設定、ES256 の署名鍵、60 秒の認可コード、リフレッシュトークンのローテーションなしを有効にします。
- ドキュメントと変更メモ：`docs/library-document/src/content/docs/guides/fapi-2-0.md`、`packages/cli/README.md`、`apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md`。changeset は `.changeset/cli-fapi-2-0-settings-and-mtls.md` です。

## 合意

人の確認はまだです。選ぶ余地がある 4 つのケースは、2026-12-10 に会話でまとめて合意しました（それぞれのケースの記録にあります）。プランを動かす OP（計画の項目 5）は、合意として記録していません。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、4 つのケースの記録を書いた。
- mTLS の実装を始めたブランチで、この対応の記録を作り、4 つのケースの記録をこの対応の下へ移した。実装はまだ無い。
- 4 つのケースに合意を得て、3 つの設定を実装し、適合性テストに FAPI 2.0 のプランを足した。プランはまだ実行していない。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- PR の CI で地図の E2E が落ちたので、トークンエンドポイントの束縛の受け渡しを直した（[証明書束縛の対応](../certificate-bound-access-tokens/) の経緯）。`[require-sender-constraint]` のステップが、確かめた束縛を返すようになった。拒否する条件と応答は変えていない。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
