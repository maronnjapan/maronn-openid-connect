---
title: "mTLS 用のエンドポイントを別のホストに置くとき"
description: クライアント証明書を求めるホストを、ブラウザがつなぐホストと分けるための mtls_endpoint_aliases に、OP がどう対応するか。
status: agreed
assessment: needs-choice
specs:
  - RFC 8705 §5
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（対応する） }
---

## したこと

まだ実装していません。合意した振る舞いを書いています。

`mtls_endpoint_aliases` に対応します。OP がすることは、次の二つです。

- 利用者が設定した別名を、ディスカバリのメタデータの `mtls_endpoint_aliases` に出します。設定しなければ出しません。入れるのは、クライアントが直接呼ぶエンドポイントだけで、認可エンドポイントは入れません。
- エンドポイントの URL を前提にした確認で、別名の URL も受け付けます。DPoP proof の `htu` がこれに当たります。

TLS の終端、クライアント証明書の要求、別名のホストから OP へのルーティングは、OP の外で行います。OP は、別名のホストに届いたリクエストも、元のホストに届いたリクエストと同じエンドポイントで処理します。

## 根拠

> Authorization servers supporting both clients using mutual TLS and
> conventional clients MAY chose to isolate the server side mutual-TLS
> behavior to only clients intending to do mutual TLS, thus avoiding
> any undesirable effects it might have on conventional clients.
>
> — RFC 8705 §5

> mtls_endpoint_aliases
>    OPTIONAL.  A JSON object containing alternative authorization
>    server endpoints that, when present, an OAuth client intending to
>    do mutual TLS uses in preference to the conventional endpoints.
>
> — RFC 8705 §5

> Metadata parameters within "mtls_endpoint_aliases" that
> do not define endpoints to which an OAuth client makes a direct
> request have no meaning and SHOULD be ignored.
>
> — RFC 8705 §5

RFC 8705 §5 は、mTLS の振る舞いを mTLS のクライアントだけに分けることを MAY とし、そのためのメタデータを OPTIONAL としています。対応するかどうかと、OP がどこまでを受け持つかに選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：対応する。OP は、設定した別名をディスカバリに出し、URL を前提にした確認で別名も受ける。ブラウザがつなぐホストでは証明書を求めずに済み、利用者に証明書を選ぶ画面が出ない。TLS の終端とホストの振り分けは、利用者が OP の外で構成する。
- **案 B**：対応しない。一つのホストで証明書を任意に求める。OP の変更は要らないが、そのホストにつなぐブラウザにも証明書の要求が届き、証明書を選ぶ画面が出ることがある。
- **案 C**：別名のホストの TLS の終端まで OP が受け持つ。構成は一か所で済むが、OP がフレームワークとデプロイ環境に依存する。

## 確かめ方

- まだ実装していないので、テストはありません。`mtls_endpoint_aliases` を実装する PR で、設定した別名がディスカバリに出ること、設定しなければ出ないこと、認可エンドポイントを含まないこと、別名の URL を `htu` に持つ DPoP proof を受け付けることのテストを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`mtls_endpoint_aliases` があればその URL を使います。認可エンドポイントが入っているとき、別名にだけあるエンドポイントがあるときは失敗にします。別名のトークンエンドポイントが元と違うときは、`fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint` が、元のトークンエンドポイントを証明書なしで呼んで拒否されることを検査します。このプランは、まだ tests/conformance で実行していません。

## 合意

- 2026-12-10：会話でまとめて「案 A（対応する）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。mtls_endpoint_aliases に対応する。OP は、設定した別名をディスカバリに出し、URL の確認で別名も受ける。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（対応する）」で合意した。mtls_endpoint_aliases は OSS に対応したい、と言った。OP がするのは、設定した別名をディスカバリに出すことと、URL を前提にした確認で別名の URL も受けることの二つ、という案に、「書いていることに同意」と答えた。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
