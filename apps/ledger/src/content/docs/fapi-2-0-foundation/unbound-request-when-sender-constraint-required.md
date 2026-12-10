---
title: "送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき"
description: 送信者制約のないアクセストークンを発行しない設定にした OP が、DPoP の鍵にもクライアント証明書にも束縛できないトークンリクエストに何をするか。
status: proposed
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 6749 §5.2
---

## したこと

まだ合意していません。次の提案（比べた案の案 A）を載せています。

設定 `requireSenderConstrainedAccessTokens` を足します。既定は `false` です。

- `false`（既定）：これまでと同じです。束縛の無いリクエストには、束縛の無い（`Bearer` の）アクセストークンを発行します。
- `true`：トークンエンドポイントは、発行するアクセストークンを DPoP の鍵にもクライアント証明書にも束縛できないリクエストを、400 の `invalid_request` で拒否します。グラントの種類によらず、トークンエンドポイントが発行するすべてのアクセストークンに効きます。

設定が縛るのは発行だけです。設定を `true` にする前に発行した束縛の無いアクセストークンは、期限が切れるまで UserInfo エンドポイントで使えます。

束縛の方法（DPoP、証明書束縛）を一つも持たない OP でこの設定を `true` にすると、トークンを発行できません。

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

## 確かめ方

- まだ実装していないので、テストはありません。実装する PR で、`true` のときに DPoP proof の無いトークンリクエストを `invalid_request` で拒否すること、DPoP proof のあるリクエストにトークンを発行すること、`false` のときにこれまでどおり `Bearer` のトークンを発行することのテストを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-holder-of-key-required` で、束縛の無いトークンリクエストが拒否されることを検査します。2026-12-06 に、このプランを手元で 1 回実行しました（main と同じコードの Hono のアプリ、クライアント認証は private_key_jwt、送信者制約は DPoP）。クライアントを `dpop_bound_access_tokens: true` で登録していたので、このモジュールは設定が無くても通りました。tests/conformance には、まだこのプランを足していません。

## 合意

まだ合意していません。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。提案の中身は変えていない。
