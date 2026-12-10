---
title: "FAPI 2.0 の土台になる 3 つの設定を足す"
description: FAPI 2.0 Security Profile が認可サーバーに求める 3 つの要求を、既定では無効の設定として足し、適合性テストに FAPI 2.0 のプランを足す対応の、全体と実装の計画。
status: proposed
started: 2026-12-10
---

## したこと

まだ実装していません。計画と、提案中のケースを載せています。

FAPI 2.0 Security Profile が認可サーバーに求める振る舞いのうち、いまの OP に無い 3 つを、設定で有効にできるようにします。どの設定も既定は `false` で、設定しない OP の動きは変えません。あわせて、適合性テスト（tests/conformance）に FAPI 2.0 のプランを足し、まず private_key_jwt + DPoP の組み合わせで通します。

## 背景

mTLS（RFC 8705）のクライアント認証と証明書束縛を足し、FAPI 2.0 の認定を MTLS の組み合わせ（private_key_jwt + MTLS、MTLS + MTLS、MTLS + DPoP）でも取れるようにするのが、一連の対応の目的です。進める順番は、この対応（FAPI の土台）、[証明書束縛のトークン](../certificate-bound-access-tokens/)、[self_signed_tls_client_auth](../self-signed-tls-client-auth/)、[tls_client_auth](../tls-client-auth/) です。

2026-12-06 に、main と同じコードの OP に、FAPI 2.0 のプラン（`fapi2-security-profile-final-test-plan`）を private_key_jwt + DPoP で 1 回実行しました。53 のモジュールのうち 43 が通り、OP の振る舞いで落ちたのは 1 つだけでした。クライアントアサーションの `aud` が PAR エンドポイントの URL のものと、issuer を含む配列のものを、OP が受け付けたためです。残りの 9 は、Suite のスキップが 2、テスト構成の調整が 3、スクリーンショットの提出が 4 で、OP の振る舞いの問題ではありません。

## 実装の計画

4 つのケースはどれも選ぶ余地があり、まだ合意していません。合意するまで、この対応の項目は実装しません。

1. **クライアントアサーションの `aud` を issuer の文字列に限る設定を足す。** 設定 `requireIssuerAsClientAssertionAudience`（既定は `false`）を `ProviderConfig` に足し、クライアントアサーションを検証する関数（Hono と Next.js の `verifyPrivateKeyJwtAssertion()`）が、`true` のときに core の `aud` の検査へ issuer だけを渡し、配列を拒否するようにします。振る舞いは、ケース [クライアントアサーションの aud が issuer の文字列でなかったとき](./client-assertion-audience-not-issuer/) に提案として載せています。
2. **送信者制約のないアクセストークンを発行しない設定を足す。** 設定 `requireSenderConstrainedAccessTokens`（既定は `false`）を足し、トークンエンドポイントが、束縛（`tokenBinding`）の決まらなかったリクエストを拒否するようにします。振る舞いは、ケース [束縛の無いトークンリクエストが届いたとき](./unbound-request-when-sender-constraint-required/) に提案として載せています。
3. **同じ設定で、認可エンドポイントからアクセストークンを返す `response_type` を断る。** 振る舞いは、ケース [認可エンドポイントでアクセストークンを返す response_type が届いたとき](./access-token-response-type-when-sender-constraint-required/) に提案として載せています。
4. **機密クライアントだけを受ける設定を足す。** 設定 `requireConfidentialClients`（既定は `false`）を足し、登録、ディスカバリ、登録済みのパブリッククライアントのリクエストの三か所で断ります。振る舞いは、ケース [パブリッククライアントが使おうとしたとき](./public-client-when-confidential-required/) に提案として載せています。
5. **適合性テストに FAPI 2.0 のプランを足す。** tests/conformance に `fapi2-security-profile-final-test-plan` を足し、まず private_key_jwt + DPoP で実行します。プランを動かす OP は、`samples/hono-cloudflare` に `--enable dpop` を足して使う案を提案しています。これも、まだ決まっていません。
6. **しないこと。** リフレッシュトークンのローテーションに猶予は作りません。適合性テストは、ローテーションなしで実行します。

## 合意

人の確認はまだです。選ぶ余地がある 4 つのケースと、プランを動かす OP は、まだ合意していません。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、4 つのケースの記録を書いた。
- mTLS の実装を始めたブランチで、この対応の記録を作り、4 つのケースの記録をこの対応の下へ移した。実装はまだ無い。
