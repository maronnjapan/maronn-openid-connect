---
title: "アサーションに一致する Workload Identity Provider の登録がないとき"
description: アサーションの iss と名指しのクレームで Workload Identity Provider の登録を一つ探し、一致しなければ invalid_grant で拒否し、二つ以上に一致しない一覧であることを確かめること。
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §6.1
  - WAG draft-02 §6.3
focus: [match]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should accept registrations with dedicated issuers'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should accept registrations that share an issuer and name the same claim with different values'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject registrations that share an issuer when one names no claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject registrations that share an issuer and name different claims'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject registrations that share an issuer and name the same value'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an id used more than once'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an id that holds a colon'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an issuer that is not https'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an issuer with a query or a fragment'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should accept an http issuer only when insecure issuers are allowed'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject a tenant without a claim name or a value'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should return the registration whose issuer equals the iss claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should compare the issuer as a string, without normalizing it'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should pick the registration by the tenant claim when registrations share an issuer'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should not match an assertion that lacks the named claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should not match an assertion that carries another value in the named claim'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should reject an assertion that matches no registration with invalid_grant for the administrator'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should reject an assertion without iss with invalid_grant for the platform'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › matchWagDraft02Registration › should refuse to choose when an assertion matches more than one registration'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Registration › should reject every assertion with invalid_grant while no Workload Identity Provider is registered'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Registration › should match the registration by the tenant claim when registrations share an issuer'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Registration › should fail as a server error when two registrations of one issuer could match the same assertion'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenApp › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered'
prs: [304]
---

## このページを読む目的

アサーションを、どの Workload Identity Provider の登録に結び付けるかを決めたページです。
一致の条件、一致する登録がないときの扱い、一つのアサーションが二つ以上の登録に一致しないようにする検査を残します。
ここで一致した登録の鍵と方針を、後の署名の検証と、許可する範囲の判断が使います。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- `iss` と登録の `issuer` を、正規化せずに文字列としてそのまま比べることでよいか。
- 一致する登録がないアサーションを、`invalid_grant` で拒否することでよいか。
- 登録の一覧が検査に落ちるときに、WAG のリクエストへ 500 の `server_error` で応答することでよいか。仕様はこの場合を書いていないので、ほかの設定の誤りと同じ応答にしました。
- それ以外は仕様が決めていて選ぶ余地がない、という見立てでよいか。

## いま見ているところ

図の「Workload Identity Provider の登録を照合する」です。
[方針 2](../) の「登録の一覧を検査し、一致する登録を探す」で示した、`validateWagDraft02Registrations()` と `matchWagDraft02Registration()` から出てきた検討です。
前者は登録の一覧の形を、後者はアサーションに一致する登録を確かめます。
ここで一致した登録の鍵で署名を検証することは、[アサーションの署名を検証する鍵](../signature-keys/) で扱います。

## したこと

アサーションごとに、設定の `wagDraft02Config.registrations` から、一致する Workload Identity Provider の登録を一つ探します。一致するのは、アサーションの `iss` が登録の `issuer` と文字列としてそのまま等しく、登録がクレームを名指ししている（`tenant`）ときは、アサーションがそのクレームを登録した値で持っているときです。

一致する登録がなければ、`invalid_grant` で拒否します。登録の一覧は既定で空なので、登録を足すまでは、どのアサーションも拒否します。

一つのアサーションが二つ以上の登録に一致しないように、登録の一覧を検査します。同じ `issuer` の登録が二つ以上あるときは、そのすべてが同じ名前のクレームを、互いに違う値で名指ししていなければなりません。`id` の重複、`https` でない `issuer`、クエリやフラグメントのある `issuer` も、設定の誤りとして扱います。検査に落ちる設定では、トークンエンドポイントは WAG のリクエストに 500 の `server_error` で応答します。

## 根拠

実装しているのは、アサーションに一致する登録の探し方と、一致しないときの扱いです。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
一致の条件、一致する登録がないときの扱い、登録がクレームを名指ししているときの条件です。

**なぜこの条文を引くか**：まず、一致の条件を確かめます。
登録の鍵を定める draft-02 §6.1 は、アサーションごとに、一致する登録を探すことを書いています。

> On each assertion the Authorization Server finds the Workload
> Identity Provider registration the assertion matches: iss equals the
> registration's issuer identifier by Simple String Comparison
> ([RFC7523], Section 3) and, where the registration names a claim
> (Section 6.3), the assertion carries that claim with the registered
> value.  An Authorization Server MUST ensure that an assertion can
> match at most one of its registrations.
>
> — WAG draft-02 §6.1

**この条文から決まること**：`iss` と登録の issuer identifier を Simple String Comparison で比べ、登録がクレームを名指ししているときは、そのクレームが登録した値であることも求めます。
一つのアサーションが二つ以上の登録に一致しないようにすることは、認可サーバーの義務（MUST）です。
そこで、登録の一覧の形を、引き換えのたびに確かめています。

**なぜこの条文を引くか**：次に、一致する登録がないときの扱いを確かめます。
同じ §6.1 で、アサーションごとに認可サーバーがしなければならないことを並べた一文の中にあります。

> MUST reject an assertion that matches no registration
>
> — WAG draft-02 §6.1

**この条文から決まること**：一致する登録がないアサーションは、拒否しなければなりません（MUST）。
エラーコードは、信頼していない Workload Identity Provider のアサーションとして、§7 が定める `invalid_grant` です（§7 の条文は、[必須のクレームが欠けた、または期限の切れたアサーション](../required-claims/) で引いています）。

**なぜこの条文を引くか**：最後に、複数の Workload Identity Provider が一つの issuer identifier を共有するときの条件を確かめます。
登録がクレームを名指しする場合を定めるのは、§6.3 です。

> An assertion that lacks the named claim, or carries
> another value, does not match that registration.
>
> — WAG draft-02 §6.3

**この条文から決まること**：名指ししたクレームがないアサーションと、別の値を持つアサーションは、その登録に一致しません。
クレームがないアサーションを、その登録に一致させることはできません。

引いた 3 つの条文を合わせて読むと、一致の条件、一致しないときの拒否、二つ以上に一致させないことのどれにも、選ぶ余地は残りません。
登録の一覧が検査に落ちたときの応答は、仕様が書いていません。
アサーションではなく OP の設定の誤りなので、トークンエンドポイントがほかの設定の誤りに返すのと同じ、500 の `server_error` にしています。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「アサーションを、experimental の関数で一つずつ検証する」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
