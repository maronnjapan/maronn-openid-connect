---
title: "機密クライアントだけを受ける設定の OP を、パブリッククライアントが使おうとしたとき"
description: 機密クライアントだけを受ける設定にした OP が、パブリッククライアントの登録と、登録済みのパブリッククライアントのリクエストに何をするか。
status: proposed
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 6749 §2.1
  - RFC 6749 §5.2
  - RFC 6749 §4.1.2.1
---

## したこと

まだ合意していません。次の提案（比べた案の案 A）を載せています。

設定 `requireConfidentialClients` を足します。既定は `false` です。パブリッククライアントは、`token_endpoint_auth_method` が `none` のクライアントです。

- `false`（既定）：これまでと同じです。パブリッククライアントを受け付けます。
- `true`：パブリッククライアントを、次の三か所で受け付けません。
  - 登録：動的クライアント登録（`POST /register`）は、`token_endpoint_auth_method` が `none` の登録を、400 の `invalid_client_metadata` で拒否します。
  - ディスカバリ：`token_endpoint_auth_methods_supported` に `none` を出しません。
  - 登録済みのパブリッククライアント（静的に登録したものと、設定を変える前に登録したもの）のリクエスト：クライアントを認証するエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）は `invalid_client` で、認可エンドポイントは `unauthorized_client` で拒否します。

## 根拠

> shall only support confidential clients as defined in [@!RFC6749];
>
> — FAPI 2.0 Security Profile §5.3.2.1

> public
>    Clients incapable of maintaining the confidentiality of their
>    credentials (e.g., clients executing on the device used by the
>    resource owner, such as an installed native application or a web
>    browser-based application), and incapable of secure client
>    authentication via any other means.
>
> — RFC 6749 §2.1

> invalid_client
>       Client authentication failed (e.g., unknown client, no
>       client authentication included, or unsupported
>       authentication method).
>
> — RFC 6749 §5.2

> unauthorized_client
>       The client is not authorized to request an authorization
>       code using this method.
>
> — RFC 6749 §4.1.2.1

FAPI 2.0 は機密クライアントだけに対応することを求めますが、パブリッククライアントをどこで、どのエラーで断るかは決めていません。汎用の OP がこの要求をどう有効にするか、登録済みのパブリッククライアントをどう扱うかに、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：個別の設定にし、既定は `false`。`true` のときは、登録、ディスカバリ、登録済みのクライアントのリクエストの三か所で断る。設定を有効にした時点で、パブリッククライアントが OP を使えなくなる。認可エンドポイントでも断るので、トークンエンドポイントで初めて失敗することがない。登録済みのパブリッククライアントは、設定を有効にしたときから動かなくなる。
- **案 B**：`true` のときも、登録だけを断り、登録済みのパブリッククライアントは動かし続ける。移行の間もクライアントが止まらない。設定を有効にしても、パブリッククライアントが残る。
- **案 C**：設定を作らず、動的クライアント登録の設定（`tokenEndpointAuthMethods`）から `none` を外す運用にする。OP の変更が要らない。静的に登録したパブリッククライアントは防げず、ディスカバリにも `none` が残る。

## 確かめ方

- まだ実装していないので、テストはありません。実装する PR で、`true` のときに `none` の登録を `invalid_client_metadata` で拒否すること、ディスカバリに `none` を出さないこと、登録済みのパブリッククライアントをトークンエンドポイントで `invalid_client`、認可エンドポイントで `unauthorized_client` で拒否すること、`false` のときにこれまでどおり受け付けることのテストを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランは、機密クライアントだけを使うので、パブリッククライアントの拒否を検査しません。

## 合意

まだ合意していません。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。提案の中身は変えていない。
