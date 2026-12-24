---
title: "typ が oauth-wag+jwt でない jwt-bearer のアサーション"
description: jwt-bearer グラントのアサーションのうち、typ が oauth-wag+jwt でないものを、jwt-bearer を受けるほかの機能へ渡すか、拒否するか。
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §6.1
  - RFC 7515 §4.1.9
focus: [route, others]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should accept a typ that differs in case or carries the application/ prefix'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should reject a typ other than oauth-wag+jwt with invalid_grant for the platform'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › decodeWagDraft02Assertion › should reject a missing typ'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Routing › should leave a request of another grant to the next step'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Routing › should leave a jwt-bearer assertion of another typ to the feature that answers jwt-bearer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Routing › should leave a jwt-bearer request without an assertion to the feature that answers jwt-bearer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Routing › should reject a jwt-bearer assertion of another typ when no other feature answers jwt-bearer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Routing › should reject a jwt-bearer request without an assertion when no other feature answers jwt-bearer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Routing › should answer an assertion whose typ is application/OAUTH-WAG+JWT'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenRoute › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should leave a jwt-bearer assertion of another typ to client authentication and the id-jag feature'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should leave a jwt-bearer assertion of another typ to client authentication and the id-jag feature'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
prs: [304]
---

## このページを読む目的

同じ jwt-bearer グラントで届くアサーションのうち、どれを WAG として処理するかを決めたページです。
`id-jag` の機能も jwt-bearer グラントを使うので、一つの OP で両方を有効にしたときの分け方を、ここに残します。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
残っている判断はありません。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- `typ` が `oauth-wag+jwt` のアサーションだけを、WAG として処理する。
- ほかの `typ` のアサーションは、jwt-bearer を受けるほかの機能があればそこへ渡し、なければ `invalid_grant` で拒否する。
- `assertion` のないリクエストと、JWS として読めないアサーションも、同じようにほかの機能へ渡す。ほかの機能がなければ、`assertion` のないリクエストは `invalid_request` で、読めないアサーションは `invalid_grant` で拒否する。

## いま見ているところ

図の「アサーションの typ が oauth-wag+jwt か」の分かれ道と、その先の「後ろのブロックへ渡す」です。
[方針 1](../) の「jwt-bearer を、アサーションの typ で振り分ける」で示した `readWagDraft02Request()` から出てきた検討です。
この関数は、署名を確かめる前のヘッダーの `typ` を読み、WAG として読めないときは、有効な機能の一覧に jwt-bearer を受けるほかの機能があるかを見ます。
どちらの WAG のブロックから届いたリクエストも、ここを通ります。
資格情報の有無でどちらのブロックが受けるかは、[クライアント認証のない WAG のトークンリクエスト](../request-without-client-authentication/) で扱います。

## したこと

`grant_type` が `urn:ietf:params:oauth:grant-type:jwt-bearer` のトークンリクエストのうち、アサーションの JOSE ヘッダーの `typ` が `oauth-wag+jwt` のものだけを、WAG として処理します。`typ` は RFC 7515 §4.1.9 の比べ方（大文字と小文字を区別せず、`application/` の接頭辞を省いた形と同じに扱う）で比べます。

`typ` がそれ以外のアサーションは、WAG としては処理しません。有効にした機能の中に jwt-bearer を受けるほかの機能（`id-jag`）があれば、何もせずに次のブロックへ渡します。なければ、`invalid_grant` で拒否します。`assertion` がないリクエストと、JWS として読めないアサーションも、ほかの機能があればそこへ渡します。なければ、`assertion` がないリクエストは `invalid_request` で、JWS として読めないアサーションは `invalid_grant` で拒否します。

## 根拠

実装しているのは、jwt-bearer グラントのリクエストのうち、どれを WAG として処理するかです。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
WAG として受け付けてはならないアサーションが決まっているかと、`typ` をどう比べるかと、同じグラントを使うほかのプロファイルとの分け方が決まっているかです。

**なぜこの条文を引くか**：draft-02 §6.1 は、アサーションごとに認可サーバーがしなければならないことを、一文に並べています。
その最初が、`typ` の確認です。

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

**この条文から決まること**：`typ` が `oauth-wag+jwt` でないアサーションを、WAG として受け付けてはなりません（MUST）。
比べ方は、RFC 7515 §4.1.9 に従います。
文の残りの、登録の照合、署名の鍵、`sub` と `jti` の扱いは、[アサーションを、experimental の関数で一つずつ検証する](../../verify-assertion/) の下のケースが扱います。
一方、同じ `grant_type` を ID-JAG（`typ` は `oauth-id-jag+jwt`）も使いますが、一つの OP が両方を受けるときにどう分けるかは、draft-02 のどの節も書いていません。

**なぜこの条文を引くか**：`typ` の比べ方を決めるのは、`typ` ヘッダーを定める RFC 7515 §4.1.9 です。
一つ目は、大文字と小文字の扱いです。

> Per RFC 2045 [RFC2045], all media type values, subtype values, and
> parameter names are case insensitive.  However, parameter values are
> case sensitive unless otherwise specified for the specific parameter.
>
> — RFC 7515 §4.1.9

**この条文から決まること**：`typ` の値はメディアタイプなので、大文字と小文字を区別せずに比べます。
`oauth-wag+jwt` にはパラメータがないので、大文字と小文字を区別する部分は残りません。

**なぜこの条文を引くか**：同じ節の二つ目は、`application/` の接頭辞の扱いです。

> To keep messages compact in common situations, it is RECOMMENDED that
> producers omit an "application/" prefix of a media type value in a
> "typ" Header Parameter when no other '/' appears in the media type
> value.  A recipient using the media type value MUST treat it as if
> "application/" were prepended to any "typ" value not containing a
> '/'.  For instance, a "typ" value of "example" SHOULD be used to
> represent the "application/example" media type, whereas the media
> type "application/example;part="1/2"" cannot be shortened to
> "example;part="1/2"".
>
> — RFC 7515 §4.1.9

**この条文から決まること**：受け取る側は、`/` を含まない値を、前に `application/` を付けた値として扱わなければなりません（MUST）。
そこで、`oauth-wag+jwt` と `application/oauth-wag+jwt` を同じ値として扱います。
比べ方には、選ぶ余地がありません。

引いた条文からは、WAG として受け付けないアサーションと、その見分け方は決まりますが、そのアサーションを jwt-bearer を受けるほかの機能へ渡してよいかは決まりません。
そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：`typ` が `oauth-wag+jwt` のアサーションだけを WAG として処理する。ほかの `typ` は、jwt-bearer を受けるほかの機能があればそこへ渡し、なければ `invalid_grant` で拒否する。`id-jag` と一緒に有効にでき、WAG だけの OP では §6.1 のとおりに拒否する。失うもの：検証の前に、署名を確かめていないヘッダーの `typ` を読んで振り分ける処理が要る。
- **案 B**：WAG を有効にした OP では、jwt-bearer をすべて WAG として処理する。振り分けの処理が要らない。失うもの：`id-jag` と一緒に有効にできない。

## 確かめ方

apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: typ で振り分ける」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「トークンエンドポイントに、クライアント認証の前と後の WAG のブロックを置く」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。したことの、`assertion` がないリクエストを拒否するときのエラーコードの書き方を、実装（`invalid_request`）に合わせて直した。振る舞い、引用、比べた案、合意は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、§6.1 の引用を、文の途中で切らずに文の全体にし、`typ` の比べ方を言い換えていた RFC 7515 §4.1.9 の原文を根拠に足した。振る舞い、比べた案、合意は変えていない。
