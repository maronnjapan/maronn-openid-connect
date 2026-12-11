---
title: "送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき"
description: 送信者制約のないアクセストークンを発行しない設定にした OP が、DPoP の鍵にもクライアント証明書にも束縛できないトークンリクエストに何をするか。
status: implemented
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 6749 §5.2
tests:
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should reject a token request that binds its tokens to nothing as invalid_request, and leave the code unused'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should reject an unbound request of the client_credentials grant'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should issue a DPoP-bound access token to a request with a DPoP proof'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should issue a certificate-bound access token to a client registered for certificate-bound access tokens'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › should issue an unbound Bearer token while the setting is off'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token when only sender-constrained access tokens are issued › should reject a request that binds its tokens to nothing as invalid_request'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token when only sender-constrained access tokens are issued › should issue a DPoP-bound access token to a request with a DPoP proof'
conformance:
  - fapi2-security-profile-final-ensure-holder-of-key-required
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A }
---

## したこと

設定 `requireSenderConstrainedAccessTokens` を足しました。既定は `false` です。

- `false`（既定）：これまでと同じです。束縛の無いリクエストには、束縛の無い（`Bearer` の）アクセストークンを発行します。
- `true`：トークンエンドポイントは、発行するアクセストークンを DPoP の鍵にもクライアント証明書にも束縛できないリクエストを、400 の `invalid_request` で拒否します。グラントの種類によらず、トークンエンドポイントが発行するすべてのアクセストークンに効きます。

設定が縛るのは発行だけです。設定を `true` にする前に発行した束縛の無いアクセストークンは、期限が切れるまで UserInfo エンドポイントで使えます。

束縛の方法（DPoP、証明書束縛）を一つも持たない OP でこの設定を `true` にすると、トークンを発行できません。

検査は、クライアントの認証と、束縛を決めるブロック（証明書束縛、DPoP）の後、どのグラントよりも前に行います。クライアントの認証に失敗したリクエストには、これまでどおり `invalid_client` を先に返します。証明書束縛を登録していないクライアントが証明書だけを提示したリクエストは、束縛が決まらないので拒否します。既定の並びでは、ID-JAG の発行（アクセストークンを発行しないグラント）の束縛の無いリクエストも拒否します。

## 根拠

> shall only issue sender-constrained access tokens;
>
> — FAPI 2.0 Security Profile §5.3.2.1

> invalid_request
>       The request is missing a required parameter, includes an
>       unsupported parameter value (other than grant type),
>       repeats a parameter, includes multiple credentials,
>       utilizes more than one mechanism for authenticating the
>       client, or is otherwise malformed.
>
> — RFC 6749 §5.2

FAPI 2.0 は送信者制約のあるトークンだけを発行することを求めますが、束縛できないリクエストを拒否するときのエラーコードは決めていません。汎用の OP がこの要求をどう有効にするかにも、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：個別の設定にし、既定は `false`、拒否は `invalid_request`。束縛の無いトークンを使う既存のクライアントが、そのまま動く。エラーコードは、証明書束縛を登録したクライアントが証明書を出さなかったときと同じになる。OIDF Conformance Suite は、どの組み合わせでも `invalid_request` を受け付ける。
- **案 B**：拒否を `invalid_dpop_proof` にする。`dpop_bound_access_tokens` を登録したクライアントのいまの拒否と同じコードになる。証明書束縛を使うクライアントには合わず、クライアント認証が private_key_jwt で束縛が MTLS の組み合わせでは、Conformance Suite が受け付けない。
- **案 C**：設定を作らず、クライアントごとの登録（`dpop_bound_access_tokens`、`tls_client_certificate_bound_access_tokens`）だけで縛る。OP の変更が要らない。登録を忘れたクライアントには束縛の無いトークンを発行するので、OP として「発行しない」と言えない。

## 実装

トークンエンドポイントのブロック `[require-sender-constraint]` が、束縛を決める二つのブロックの後、どのグラントよりも前に確かめます。

- `apps/hono/src/oidc-provider/config.ts` に、設定 `requireSenderConstrainedAccessTokens`（既定は `false`）を足しました。
- `apps/hono/src/oidc-provider/endpoints/token/pipeline.ts` が、mTLS のブロックの値と DPoP のブロックの値のうち、先に決まったほう（`certificateTokenBinding ?? dpopTokenBinding`）を `requireSenderConstraint()` に渡し、返った値（`tokenBinding`）を、後のすべてのグラントのステップへ渡します。
- `apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.ts` の `requireSenderConstraint()` が、設定が `true` で値が `undefined` のときに、400 の `invalid_request` を投げます。それ以外は、受け取った値をそのまま返します。
- 束縛を決めるのは、`apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts` の `bindClientCertificate()` と、`apps/hono/src/oidc-provider/features/dpop/steps/verify-dpop-proof.ts` の `verifyDpopTokenRequest()` です。どちらの機能も持たない生成物では、`packages/cli/src/generate.ts` が二つの値を `undefined` の定数にします。
- UserInfo エンドポイントは変えていません。設定を読むのは発行の側だけです。
- Next.js は、同じステップを `apps/nextjs/src/app/_oidc-provider/endpoints/token/steps/require-sender-constraint.ts` に持ち、`apps/nextjs/src/app/token/route.ts` の同じブロックから呼びます。

## 確かめ方

- apps/hono の `require-sender-constraint.test.ts`（先頭の `tests` 欄）で、`true` のときに、束縛の無い認可コードのリクエストを 400 の `invalid_request` で拒否して認可コードを使用済みにしないこと、束縛の無い client_credentials のリクエストを拒否すること、DPoP proof のあるリクエストと、証明書束縛を登録したクライアントの証明書のあるリクエストにトークンを発行すること、`false` のときにこれまでどおり `Bearer` のトークンを発行することを確かめています。
- apps/nextjs のトークンエンドポイントのテスト（`token/route.test.ts`）でも、`true` のときの拒否と、DPoP proof のあるリクエストへの発行を確かめています。
- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` に HTTP でリクエストを送り、DPoP proof の無いリフレッシュのリクエストを 400 の `invalid_request` で拒否し、DPoP proof のあるリクエストに `DPoP` のトークンを発行することを確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-holder-of-key-required` で、束縛の無いトークンリクエストが拒否されることを検査します。DPoP のときにこのモジュールが受け付けるエラーは、400 の `invalid_request`、`invalid_grant`、`invalid_dpop_proof` です（Suite の master、2026-12-09 のソースで確かめた）。このプランを tests/conformance に足しましたが、この実装ではまだ実行していません。プランのクライアントには `dpop_bound_access_tokens` を登録せず、この設定の拒否を検査させます。2026-12-06 に、設定の無い main と同じコードで 1 回実行したときは、クライアントを `dpop_bound_access_tokens: true` で登録していたので、このモジュールは設定が無くても通りました。

## 合意

- 2026-12-10：会話でまとめて「案 A」で合意した。確認したいことへの返事として、「送信者制約も書いてくれた内容でいい」と言った。提案（案 A：個別の設定、既定は false、true のときは束縛できないトークンリクエストを invalid_request で拒否し、発行済みの Bearer のトークンは期限まで使える）のままにする。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。提案の中身は変えていない。
- 設定 `requireSenderConstrainedAccessTokens` のトークンエンドポイントの検査（`[require-sender-constraint]`）を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
