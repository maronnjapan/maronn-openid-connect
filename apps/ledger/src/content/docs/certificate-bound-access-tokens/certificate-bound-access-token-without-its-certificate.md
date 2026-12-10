---
title: "証明書束縛のアクセストークンが、束縛した証明書なしで使われたとき"
description: 証明書に束縛したアクセストークンが、証明書なしで、または別の証明書と一緒に UserInfo エンドポイントに提示されたときに、OP が何をするか。
status: proposed
assessment: spec-defined
specs:
  - RFC 8705 §3
---

## したこと

まだ実装していません。実装する振る舞いを書いています。

UserInfo エンドポイントは、提示されたアクセストークンが証明書に束縛されていれば（保存したレコードの `cnf` に `x5t#S256` があれば）、リクエストのクライアント証明書の SHA-256（`x5tS256`）がその値と同じであることを確かめます。

- 証明書の値が無い、または値が違うときは、401 の `invalid_token` で拒否します。`WWW-Authenticate` には、`Bearer` のチャレンジに `error="invalid_token"` を付けて返します。
- 証明書に束縛していないトークンには、何も確かめません。クライアント証明書が提示されていても、これまでどおり応答します。

証明書の値の受け取り方は、トークンエンドポイントと同じです（[クライアント証明書の値を受け取るとき](../client-certificate-source/)）。

## 根拠

> The protected resource MUST obtain, from its TLS implementation
> layer, the client certificate used for mutual TLS and MUST verify
> that the certificate matches the certificate associated with the
> access token.  If they do not match, the resource access attempt MUST
> be rejected with an error, per [RFC6750], using an HTTP 401 status
> code and the "invalid_token" error code.
>
> — RFC 8705 §3

確かめること、一致しないときのステータスとエラーコードを、RFC 8705 §3 が MUST で決めています。選ぶ余地はありません。

## 確かめ方

- まだ実装していないので、テストはありません。実装したら、UserInfo エンドポイントのテストで、束縛した証明書と一緒なら応答すること、証明書なしと別の証明書を 401 の `invalid_token` で拒否すること、束縛していないトークンをこれまでどおり受け付けることを確かめます。
- OIDF Conformance Suite の FAPI 2.0 のプランは、送信者制約が MTLS の組み合わせで、別の証明書でのリソースへのアクセスが拒否されることを検査します。このプランは、まだ tests/conformance で実行していません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
