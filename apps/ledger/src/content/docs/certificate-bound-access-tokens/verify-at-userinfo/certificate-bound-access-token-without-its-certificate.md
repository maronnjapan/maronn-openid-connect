---
title: "証明書束縛のアクセストークンが、束縛した証明書なしで使われたとき"
description: 証明書に束縛したアクセストークンが、証明書なしで、または別の証明書と一緒に UserInfo エンドポイントに提示されたときに、OP が何をするか。
status: implemented
assessment: spec-defined
specs:
  - RFC 8705 §3
focus: [userinfo, userinfoError]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts › verifyCertificateBoundUserInfoAccess › should answer the request that presents the certificate the token is bound to'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts › verifyCertificateBoundUserInfoAccess › should reject a certificate-bound token presented with %s with 401 invalid_token'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts › verifyCertificateBoundUserInfoAccess › should answer a request with a token that is not bound to a certificate, %s'
  - 'apps/nextjs/src/app/userinfo/route.test.ts › GET /userinfo with a certificate-bound access token › should answer the request that presents the certificate the token is bound to'
  - 'apps/nextjs/src/app/userinfo/route.test.ts › GET /userinfo with a certificate-bound access token › should reject the token presented with %s with 401 invalid_token'
  - 'apps/nextjs/src/app/userinfo/route.test.ts › GET /userinfo with a certificate-bound access token › should answer a token that is not bound to a certificate, with or without a certificate'
prs: [305]
---

## このページを読む目的

証明書に束縛したアクセストークンが、束縛した証明書なしで UserInfo エンドポイントに提示されたときに、OP が何をするかを決めたページです。
束縛は、トークンが使われるときに確かめて、はじめて意味を持ちます。
確かめることと、合わないときの応答は RFC 8705 が決めていると見立てたので、合意を待たずに実装しました。
その見立てが条文と合っているかを、確かめてもらうためのページです。

## 判断してほしいこと

人の確認はまだです。
次の点について、条文の読み方と実装が合っているかを確かめてください。

- 証明書に束縛したアクセストークンは、リクエストの証明書の SHA-256 が、束縛した値と同じときだけ受け付ける。
- 証明書の値が無いリクエストと、別の証明書を提示したリクエストを、どちらも 401 の `invalid_token` で拒否する。
- 証明書に束縛していないトークンには、証明書が提示されていても、何も確かめない。
- 確かめることと応答に選ぶ余地は無い、という見立てでよいか。

## いま見ているところ

図のいちばん下の、UserInfo エンドポイントの分かれ道と、その先の「401 invalid_token を返す」です。
[方針 3](../) の `verifyCertificateBoundUserInfoAccess()` は、保存したレコードの `cnf` から、束縛した証明書の SHA-256 を読みます。
値があれば、リクエストの証明書を読み、`validateCertificateBoundAccessToken()` で比べます。
このケースは、比べた結果が合わないときの応答を決めた検討です。

## したこと

UserInfo エンドポイントは、提示されたアクセストークンが証明書に束縛されていれば（保存したレコードの `cnf` に `x5t#S256` があれば）、リクエストのクライアント証明書の SHA-256（`x5tS256`）がその値と同じであることを確かめます。

- 証明書の値が無い、または値が違うときは、401 の `invalid_token` で拒否します。`WWW-Authenticate` には、`Bearer` のチャレンジに `error="invalid_token"` を付けて返します。
- 証明書に束縛していないトークンには、何も確かめません。クライアント証明書が提示されていても、これまでどおり応答します。

証明書の値の受け取り方は、トークンエンドポイントと同じです（[クライアント証明書の値を受け取るとき](../../client-certificate/client-certificate-source/)）。

## 根拠

実装しているのは、証明書に束縛したアクセストークンを受け取った UserInfo エンドポイントが、リクエストの証明書を確かめる処理です。
これを決めるには、トークンを受け取る側が何を確かめ、合わないときにどう応答すると決まっているかを、仕様で確かめる必要がありました。

**なぜこの条文を引くか**：UserInfo エンドポイントは、アクセストークンを受け取って応答する、保護リソースです。
証明書束縛のアクセストークンを受け取った保護リソースがすることを定めるのは、§3 です。

> The protected resource MUST obtain, from its TLS implementation
> layer, the client certificate used for mutual TLS and MUST verify
> that the certificate matches the certificate associated with the
> access token.  If they do not match, the resource access attempt MUST
> be rejected with an error, per [RFC6750], using an HTTP 401 status
> code and the "invalid_token" error code.
>
> — RFC 8705 §3

**この条文から決まること**：保護リソースは、mTLS に使われたクライアント証明書を得て、アクセストークンに結び付いた証明書と一致することを確かめなければなりません（MUST）。
一致しないときは、401 のステータスと `invalid_token` のエラーコードで拒否しなければなりません（MUST）。
条文は、証明書を TLS の実装の層から得るとしています。
この OP は TLS を終端しないので、「したこと」に挙げたケースで決めた受け取り方で、TLS 終端が渡した値を読みます。
証明書の値が無いリクエストは、一致することを確かめられないので、一致しないときと同じに拒否する、と読みました。

確かめること、一致しないときのステータスとエラーコードを、RFC 8705 §3 が MUST で決めています。
選ぶ余地はありません。

## 確かめ方

- apps/hono の `verify-certificate-bound-access-token.test.ts`（先頭の `tests` 欄）で、UserInfo エンドポイントへリクエストを送り、束縛した証明書と一緒なら応答すること、証明書なしと別の証明書を 401 の `invalid_token`（`Bearer` のチャレンジに `error="invalid_token"`）で拒否すること、束縛していないトークンと DPoP のトークンをこれまでどおり扱うことを確かめています。
- apps/nextjs の UserInfo エンドポイントのテスト（`userinfo/route.test.ts`）でも、同じことを確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプランは、送信者制約が MTLS の組み合わせで、別の証明書でのリソースへのアクセスが拒否されることを検査します。このプランの MTLS の組み合わせは、tests/conformance にまだ足していません（足したのは private_key_jwt + DPoP の組み合わせだけです）。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
- UserInfo エンドポイントの束縛の検査を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「UserInfo エンドポイントで束縛を確かめる」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞いと引用は変えていない。
