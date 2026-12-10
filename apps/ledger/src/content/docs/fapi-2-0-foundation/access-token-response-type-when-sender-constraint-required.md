---
title: "送信者制約のないトークンを発行しない設定の OP に、認可エンドポイントでアクセストークンを返す response_type が届いたとき"
description: 送信者制約のないアクセストークンを発行しない設定にした OP が、認可エンドポイントからアクセストークンを返す response_type（token を含むもの）の認可リクエストに何をするか。
status: proposed
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 6749 §4.2.2.1
---

## したこと

まだ合意していません。次の提案（比べた案の案 A）を載せています。

設定 `requireSenderConstrainedAccessTokens`（[送信者制約のないトークンを発行しない設定の OP に、束縛の無いトークンリクエストが届いたとき](../unbound-request-when-sender-constraint-required/)）が `true` のとき、認可エンドポイントは、`token` を含む `response_type`（`id_token token`、`code token`、`code id_token token`）の認可リクエストを `unsupported_response_type` で拒否します。ディスカバリの `response_types_supported` にも、これらを出しません。

認可エンドポイントから返すアクセストークンは、DPoP の鍵にもクライアント証明書にも束縛できないためです。`code`、`id_token`、`code id_token` は、認可エンドポイントからアクセストークンを返さないので、これまでどおり受け付けます。

## 根拠

> shall only issue sender-constrained access tokens;
>
> — FAPI 2.0 Security Profile §5.3.2.1

> unsupported_response_type
>       The authorization server does not support obtaining an
>       access token using this method.
>
> — RFC 6749 §4.2.2.1

FAPI 2.0 は送信者制約のあるトークンだけを発行することを求めます。この OP では、インプリシットフローとハイブリッドフローの機能を有効にすると、認可エンドポイントから束縛の無いアクセストークンを返せます。設定がこれらの機能まで縛るかどうかと、拒否のエラーコードに、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：設定が `true` なら、`token` を含む `response_type` を `unsupported_response_type` で拒否し、ディスカバリにも出さない。設定の名前どおり、OP のどこからも束縛の無いアクセストークンが出なくなる。インプリシットフローとハイブリッドフローの機能は、アクセストークンを返さない `response_type` でだけ使える。
- **案 B**：設定はトークンエンドポイントだけを縛り、認可エンドポイントは変えない。実装が小さい。インプリシットフローやハイブリッドフローの機能を有効にしたまま設定を `true` にすると、束縛の無いアクセストークンが出続ける。利用者が、これらの機能を自分で外す必要がある。
- **案 C**：設定が `true` なら、`code` 以外の `response_type` をすべて拒否する。FAPI 2.0 の「`response_type` は `code`」の要求もまとめて満たせる。送信者制約とは別の要求まで一つの設定に入り、個別の設定として使いにくい。

## 確かめ方

- まだ実装していないので、テストはありません。実装する PR で、`true` のときに `token` を含む `response_type` を `unsupported_response_type` で拒否すること、ディスカバリの `response_types_supported` に出さないこと、`false` のときにこれまでどおり受け付けることのテストを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-response-type-token-fails` で、`response_type=token` の認可リクエストが拒否されることを検査します。2026-12-06 に、このプランを手元で 1 回実行しました（main と同じコードの Hono のアプリ、クライアント認証は private_key_jwt、送信者制約は DPoP）。クライアントの `response_types` が `code` だけだったので、このモジュールは設定が無くても通りました。tests/conformance には、まだこのプランを足していません。

## 合意

まだ合意していません。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。提案の中身は変えていない。
