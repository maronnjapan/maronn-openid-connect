---
title: "証明書束縛を登録したクライアントが DPoP proof を送ったとき"
description: tls_client_certificate_bound_access_tokens を登録したクライアントのトークンリクエストに DPoP proof があるときに、OP が何をするか。
status: agreed
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 9449 §5
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（invalid_request で拒否する） }
---

## したこと

まだ実装していません。合意した振る舞いを書いています。

`tls_client_certificate_bound_access_tokens: true` を登録したクライアントのトークンリクエストに `DPoP` ヘッダーがあれば、トークンを発行せず、400 の `invalid_request` で拒否します。クライアント証明書を一緒に提示していても、提示していなくても拒否します。

一つのトークンには一つの束縛だけを付け、どちらに束縛するかはクライアントの登録で決めます。提示が登録と合わないリクエストは拒否します。

## 根拠

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value used to indicate the client's intention
>    to use mutual-TLS client certificate-bound access tokens.  If
>    omitted, the default value is "false".
>
> — RFC 8705 §3.4

> An authorization server MAY elect to issue access tokens that are not
> DPoP bound, which is signaled to the client with a value of Bearer in
> the token_type parameter of the access token response per [RFC6750].
>
> — RFC 9449 §5

RFC 8705 と RFC 9449 のどちらも、証明書束縛を登録したクライアントが DPoP proof を送ったときの扱いを書いていません。RFC 9449 §5 は、DPoP proof を受け取っても DPoP に束縛しないトークンを発行してよいとしているので、DPoP proof を使わずに証明書へ束縛する道もあります。そのため、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：`invalid_request` で拒否する。登録と提示が食い違うことを、クライアントがすぐに知る。DPoP のつもりで送ったクライアントに、`token_type` が `Bearer` の証明書束縛のトークンが届く食い違いが起きない。DPoP proof を常に送るクライアントは、証明書束縛を登録できない。
- **案 B**：DPoP proof を使わず、証明書に束縛する。RFC 9449 §5 が認める扱いで、どちらも送るクライアントがそのまま動く。使わない DPoP proof を検証するかどうかを決める必要があり、クライアントは設定の誤りに気づきにくい。
- **案 C**：証明書と DPoP の鍵の両方に束縛する（`cnf` に `x5t#S256` と `jkt`）。UserInfo などの保護リソースが両方を確かめる必要があり、`token_type` の扱いも複雑になる。FAPI 2.0 は一方だけを求める。

## 確かめ方

- まだ実装していないので、テストはありません。証明書束縛と DPoP の併用を実装する PR で、トークンエンドポイントのテストに、証明書束縛を登録したクライアントの DPoP proof 付きのリクエストを、証明書のあるときも無いときも `invalid_request` で拒否することを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランは、1 回の実行で送信者制約を MTLS か DPoP の一方だけにするので、この組み合わせを検査しません。

## 合意

- 2026-12-10：会話でまとめて「案 A（invalid_request で拒否する）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。証明書束縛を登録したクライアントの、DPoP proof ありのリクエストは、invalid_request で拒否する。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（invalid_request で拒否する）」で合意した。DPoP との併用ルールをメモの表のとおりにし、拒否は invalid_request で返す案に、「書いていることはそれでよい」と答えた。メモの表は、証明書束縛を登録したクライアントの DPoP proof 付きのリクエストを、証明書の有無によらず拒否としている。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
