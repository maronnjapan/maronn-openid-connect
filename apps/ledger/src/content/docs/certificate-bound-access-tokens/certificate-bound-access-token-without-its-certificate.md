---
title: "証明書束縛のアクセストークンが、束縛した証明書なしで使われたとき"
description: 証明書に束縛したアクセストークンが、証明書なしで、または別の証明書と一緒に UserInfo エンドポイントに提示されたときに、OP が何をするか。
status: implemented
assessment: spec-defined
specs:
  - RFC 8705 §3
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts › verifyCertificateBoundUserInfoAccess › should answer the request that presents the certificate the token is bound to'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts › verifyCertificateBoundUserInfoAccess › should reject a certificate-bound token presented with %s with 401 invalid_token'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts › verifyCertificateBoundUserInfoAccess › should answer a request with a token that is not bound to a certificate, %s'
  - 'apps/nextjs/src/app/userinfo/route.test.ts › GET /userinfo with a certificate-bound access token › should answer the request that presents the certificate the token is bound to'
  - 'apps/nextjs/src/app/userinfo/route.test.ts › GET /userinfo with a certificate-bound access token › should reject the token presented with %s with 401 invalid_token'
  - 'apps/nextjs/src/app/userinfo/route.test.ts › GET /userinfo with a certificate-bound access token › should answer a token that is not bound to a certificate, with or without a certificate'
---

## したこと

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

## 実装

UserInfo エンドポイントのブロック `[verify-certificate-bound-access-token]` が、アクセストークンをストアから取得した後に確かめます。

- `apps/hono/src/oidc-provider/endpoints/userinfo/pipeline.ts` が、このブロックで `verifyCertificateBoundUserInfoAccess()` を呼びます。
- `apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts` の `verifyCertificateBoundUserInfoAccess()` が、`readCertificateThumbprint()` で保存したレコードの `cnf` の `x5t#S256` を読みます。値が無ければ、証明書を読まずに戻ります。値があれば、`readClientCertificate()` の返す証明書を `validateCertificateBoundAccessToken()` に渡します。
- `apps/hono/src/oidc-provider/features/mtls/binding.ts` の `validateCertificateBoundAccessToken()` が、証明書が無いときと、証明書の `x5tS256` が違うときに、`invalid_token` の `MtlsError` を投げます。
- `apps/hono/src/oidc-provider/features/mtls/error-responses.ts` の `userInfoEndpointErrorOf()` が、それを 401 の `UserInfoEndpointError` に変えます。`WWW-Authenticate` のチャレンジは、UserInfo エンドポイントのエラーのステップが、ほかの `invalid_token` と同じに付けます。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls` に持ち、`apps/nextjs/src/app/userinfo/route.ts` の同じブロックから呼びます。

## 確かめ方

- apps/hono の `verify-certificate-bound-access-token.test.ts`（先頭の `tests` 欄）で、UserInfo エンドポイントへリクエストを送り、束縛した証明書と一緒なら応答すること、証明書なしと別の証明書を 401 の `invalid_token`（`Bearer` のチャレンジに `error="invalid_token"`）で拒否すること、束縛していないトークンと DPoP のトークンをこれまでどおり扱うことを確かめています。
- apps/nextjs の UserInfo エンドポイントのテスト（`userinfo/route.test.ts`）でも、同じことを確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプランは、送信者制約が MTLS の組み合わせで、別の証明書でのリソースへのアクセスが拒否されることを検査します。このプランの MTLS の組み合わせは、tests/conformance にまだ足していません（足したのは private_key_jwt + DPoP の組み合わせだけです）。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
- UserInfo エンドポイントの束縛の検査を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
