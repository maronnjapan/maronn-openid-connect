---
title: "アサーションの署名を検証する鍵"
description: アサーションの署名を、一致した登録に設定した鍵か登録の URL から取得した鍵でだけ検証し、アサーションが運ぶ鍵や鍵の場所を使わないこと。
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §6.1
focus: [signature]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should accept a signature made with a key registered for the issuer'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should try every registered key when the header has no kid'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject a signature made with a key that is not registered for the issuer'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject a kid that names no registered key'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject claims changed after signing'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject alg none'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › verifyWagDraft02Signature › should reject key material and key locations carried in the assertion'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should return the JWK Set entered in the registration without fetching'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fetch the JWK Set from the jwksUri of the registration'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should reuse a fetched JWK Set for 300 seconds and fetch it again afterwards'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fail for a jwksUri that is not https'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fetch an http jwksUri only when insecure issuers are allowed'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fail for a registration without keys'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fail when the JWK Set cannot be fetched'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/config.test.ts › resolveWagDraft02IssuerKeys › should fail when the response is not a JWK Set'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Assertion › should reject an assertion signed with a key that is not registered for its issuer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Assertion › should reject an assertion that carries its own key'
prs: [304]
---

## このページを読む目的

アサーションの署名を、どの鍵で検証するかを決めたページです。
登録に書く鍵の渡し方（JWK Set か、JWK Set の URL）と、アサーションの JOSE ヘッダーが運ぶ鍵の扱いを残します。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- 登録に直接書いた JWK Set か、登録の URL から取得した JWK Set の鍵でだけ検証することでよいか。
- ヘッダーに `jwk`、`jku`、`x5c`、`x5u` があるアサーションを、無視せずに拒否することでよいか。条文が求めているのはこれらで検証しないことで、拒否までは求めていません。
- ヘッダーの `kid` を、登録の鍵から候補を選ぶためにだけ使うことでよいか。
- 検証に使う鍵については、仕様が決めていて選ぶ余地がない、という見立てでよいか。

## いま見ているところ

図の「一致した登録の鍵で署名を検証する」です。
[方針 2](../) の「一致した登録の鍵でだけ、署名を検証する」で示した、`resolveWagDraft02IssuerKeys()` と `verifyWagDraft02Signature()` から出てきた検討です。
前者が一致した登録から鍵を決め、後者がその鍵でだけ署名を検証します。
どの登録に一致するかは、[アサーションに一致する Workload Identity Provider の登録がないとき](../registration-match/) で扱います。
取得した JWK Set を何秒キャッシュするかは、方針 2 で判断を求めています。

## したこと

アサーションの署名は、一致した登録の `issuer` に設定した鍵でだけ検証します。鍵は、登録に直接書いた JWK Set（`jwks`）か、登録の JWK Set の URL（`jwksUri`）から OP が取得した JWK Set です。取得した JWK Set は、URL ごとに 300 秒キャッシュします。

アサーションの JOSE ヘッダーに、鍵そのものや鍵の場所（`jwk`、`jku`、`x5c`、`x5u`）があれば、`invalid_grant` で拒否します。ヘッダーの `kid` は、登録の鍵の中から候補を選ぶためにだけ使います。`alg` が `none` のアサーションと、登録のどの鍵でも検証できないアサーションも、`invalid_grant` で拒否します。

## 根拠

実装しているのは、アサーションの署名を検証する鍵の選び方です。
これを決めるには、仕様で、検証に使ってよい鍵と、使ってはならない鍵が決まっているかを確かめる必要がありました。

**なぜこの条文を引くか**：draft-02 §6.1 は、アサーションごとに認可サーバーがしなければならないことを、一文に並べています。
その三つ目が、署名の検証です。

> The Authorization Server
> MUST reject an assertion whose typ header is not oauth-wag+jwt
> (Section 5.1), comparing as described in [RFC7515], Section 4.1.9,
> MUST reject an assertion that matches no registration, MUST verify
> the signature only under a key configured or retrieved for the
> matched registration's issuer identifier - never under key material
> or key locations carried in the assertion ([RFC8725], Section 3.8 and
> [RFC8725], Section 3.10) - and MUST interpret sub and jti only within
> the scope of the matched registration.
>
> — WAG draft-02 §6.1

**この条文から決まること**：署名は、一致した登録の issuer identifier について設定した鍵か、取得した鍵でだけ検証しなければなりません（MUST）。
アサーションが運ぶ鍵そのものや鍵の場所は、使ってはなりません。
条文は、その理由として RFC 8725 の 2 つの節を挙げています。
文のほかの部分のうち、`typ` は [typ が oauth-wag+jwt でない jwt-bearer のアサーション](../../token-endpoint-blocks/jwt-bearer-routing/) で、登録の照合は [アサーションに一致する Workload Identity Provider の登録がないとき](../registration-match/) で、`sub` と `jti` の扱いは [アクセストークンで Agent を表す値](../../issue-access-token/agent-subject/) で扱います。

引いた条文から、検証に使ってよい鍵の出どころは一つに決まり、選ぶ余地は残りません。
ヘッダーの `kid` は、登録の鍵から候補を選ぶためにだけ使い、鍵の出どころを変えないので、この条文の範囲に収まります。
鍵そのものを運ぶ `jwk` と `x5c`、鍵の場所を運ぶ `jku` と `x5u` のどれかがあるアサーションを拒否するのは、それらを使わないことを確実にするための、条文より厳しい扱いです。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「アサーションを、experimental の関数で一つずつ検証する」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、§6.1 の引用を、文の途中で切らずに文の全体にした。振る舞いは変えていない。
