---
title: "必須のクレームが欠けた、または期限の切れたアサーション"
description: アサーションに必須のクレームがないとき、または期限が切れているときに、invalid_grant で拒否すること。
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §5.1
  - WAG draft-02 §7
focus: [claims]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should return the claims of a valid assertion, further claims included'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an assertion that lacks a required claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an expired assertion'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should accept an assertion that expired within the clock skew'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an iat in the future'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an nbf that has not come'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject a scope claim that is not a string'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should return the header, the claims and the signing input of a WAG'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should reject a value that is not a compact JWS'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should reject segments that are not base64url JSON objects'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Assertion › should reject an expired assertion'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Assertion › should reject an assertion without jti'
prs: [304]
---

## このページを読む目的

アサーションのクレームのうち、何があり、どの時刻の範囲にあれば受け付けるかを決めたページです。
必須のクレームと、時刻の確かめ方と、正しくないアサーションのエラーコードを残します。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- `iss`、`sub`、`aud`、`exp`、`iat`、`jti` がないアサーションと、期限の切れたアサーションを、`invalid_grant` で拒否することでよいか。
- 時刻のずれを 60 秒まで許すことでよいか。仕様はこの幅を書いていないので、core の ID トークンの検証と同じ値にしました。
- `iat` が未来のアサーションと、`nbf` の時刻になっていないアサーションも拒否することでよいか。
- 必須のクレームとエラーコードについては、仕様が決めていて選ぶ余地がない、という見立てでよいか。

## いま見ているところ

図の「クレームを検証する」です。
[方針 2](../) の「クレームを検証する」で示した `validateWagDraft02Claims()` から出てきた検討です。
この関数は、署名を確かめた後のクレームについて、必須のクレーム、`aud`、時刻を確かめます。
`aud` に受け付ける値は [アサーションの aud がトークンエンドポイントの URL のとき](../assertion-audience/) で、`jti` を覚えるかは [同じアサーションがもう一度提示されたとき](../assertion-presented-again/) で扱います。

## したこと

アサーションに必須のクレームがないとき、または期限が切れているときは、`invalid_grant` で拒否します。確かめるのは次のことです。

- `iss` と `sub` が、空でない文字列である。
- `aud` がある（受け付ける値は [アサーションの aud がトークンエンドポイントの URL のとき](../assertion-audience/)）。
- `exp` と `iat` が数値で、`exp` を過ぎておらず、`iat` が未来でない。`nbf` があれば、その時刻になっている。時刻のずれは 60 秒まで許します。
- `jti` が、空でない文字列である。
- `scope` があれば、文字列である。

## 根拠

実装しているのは、アサーションのクレームの検証と、失敗したときのエラーコードです。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
どのクレームが必須かと、正しくないアサーションをどのエラーコードで拒否するかです。

**なぜこの条文を引くか**：WAG のアサーションのクレームを定めるのは、draft-02 §5.1 です。
まず、Agent を表す `sub` を確かめます。

> sub  REQUIRED - The Agent Identifier (Section 4).
>
> — WAG draft-02 §5.1

**この条文から決まること**：`sub` は必須（REQUIRED）で、Agent Identifier です。
`sub` がないアサーションは、どの Agent のものかが分からないので、受け付けられません。

**なぜこの条文を引くか**：同じ §5.1 は、時刻と識別子のクレームも必須にしています。

> exp, iat, jti  REQUIRED - As defined in [RFC7519].
>
> — WAG draft-02 §5.1

**この条文から決まること**：`exp`、`iat`、`jti` は必須で、意味は RFC 7519 のとおりです。
`exp` は期限なので、過ぎたアサーションは受け付けません。
`iat` が未来のアサーションを拒否するのは、この条文が求めるより厳しい確かめ方です。
時刻のずれをどこまで許すかは、draft-02 のどの節も書いていません。

**なぜこの条文を引くか**：最後に、これらに当たるアサーションを、どのエラーコードで拒否するかを確かめます。
エラーレスポンスを定めるのは §7 です。

> An untrusted Workload Identity Provider or an invalid assertion yields
> invalid_grant ([RFC7523], Section 3.1); a missing permission yields
> invalid_scope or invalid_target ([RFC8707]) where a specific scope or
> resource is refused, otherwise invalid_grant.
>
> — WAG draft-02 §7

**この条文から決まること**：信頼していない Workload Identity Provider のアサーションと、正しくないアサーションは、`invalid_grant` です。
必須のクレームがないアサーションと、期限の切れたアサーションは、正しくないアサーションに当たります。
文の後半の、許可していない権限を求められたときのエラーコードは、[resource パラメータのないトークンリクエスト](../../grant-permissions/request-without-resource/) と [登録の方針が許可していない scope を求められたとき](../../grant-permissions/scope-not-permitted/) で扱います。

引いた条文を合わせて読むと、必須のクレームと、拒否するときのエラーコードに、選ぶ余地は残りません。
時刻のずれの幅と、未来の `iat` を拒否することは仕様が書いていないので、「判断してほしいこと」で確かめてもらう点にしました。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「アサーションを、experimental の関数で一つずつ検証する」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、§7 の引用を、文の途中で切らずに文の全体にした。振る舞いは変えていない。
