---
title: "使った方式の amr を、acrResolver に渡す"
description: エンドユーザーが使ったログイン方式を、ID Token の acr と amr にどう反映するかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §2
focus: [ token ]
agreed: { on: 2026-12-25, how: bulk, where: chat, timing: before, chose: 案 A }
tests:
  - 'apps/hono/src/oidc-provider/core/token-response.test.ts › resolveAcrAmr › acr / amr resolver injection (T-015) › should pass the amr of the login to the resolver, which decides the claims'
  - 'apps/hono/src/oidc-provider/core/token-response.test.ts › resolveAcrAmr › acr / amr resolver injection (T-015) › should put no amr of the login into the ID Token without a resolver'
  - 'apps/hono/src/oidc-provider/core/token-response.test.ts › resolveAcrAmr › acr / amr resolver injection (T-015) › should pass userId, clientId and requestedAcrValues to the resolver'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/resolve-acr-amr.test.ts › resolveTokenAcrAmr › authorization_code grant with an acrResolver › should hand the acrResolver the amr of the login the code was issued for'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/resolve-acr-amr.test.ts › resolveTokenAcrAmr › authorization_code grant without an acrResolver › should return neither acr nor amr when no acr was requested, even when the amr of the login is known'
  - 'apps/hono/src/oidc-provider/endpoints/consent/steps/issue-authorization-code.test.ts › issueConsentedAuthorizationCode › should keep the amr of the login methods with the code'
  - 'apps/hono/src/oidc-provider/features/implicit-flow/tokens.test.ts › issueImplicitTokens › acr / amr › should hand the acrResolver the amr of the login methods of the session'
  - 'apps/hono/src/oidc-provider/features/hybrid-flow/tokens.test.ts › issueHybridTokens › acr / amr › should hand the acrResolver the amr of the login, and keep it with the code for the token endpoint'
  - 'apps/hono/src/oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should sign the End-User in with a password and a TOTP code, and hand both to the acrResolver (db/%s)'
  - 'apps/hono/src/oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should end the login after the password without a loginPolicy, and put no amr in the ID Token by itself'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should sign the End-User in with a password and a code, and name both in the ID Token'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should name the methods in the ID Token of the authorization response (response_type=%s)'
prs: [345]
---

## このページを読む目的

エンドユーザーがどの方式でログインしたかを、クライアントに伝える ID Token の `acr` と `amr` に、どう反映するかを決めたページです。
多要素認証を済ませたことをクライアントが確かめるには、この 2 つのクレームが実際の認証と合っている必要があります。

## 判断してほしいこと

人が選んだ案 A（`amr` を `acrResolver` に渡し、クレームの値は今までどおり `acrResolver` が決める）のとおりに実装しました。
次の点を確かめてください。

- 多要素認証を使う OP でも、`acrResolver` を渡していなければ、使った方式が ID Token に入らない形でよいか。ガイドには、判定関数と一緒に `acrResolver` を渡す例を載せました。

## いま見ているところ

図の「acr と amr を決め、ID Token を発行する」の箱です。
トークンエンドポイントの `resolve-acr-amr` ステップは、OP の開発者が渡した `acrResolver` に、エンドユーザー、クライアント、求められた `acr` を渡して、2 つのクレームの値を受け取ります。
変える前の引数からは、エンドユーザーがどの方式でログインしたかが分かりませんでした。
[親の実装方針](../) では、使った方式の `amr` を認可コードと一緒に残し、このステップで読み出します。
このケースは、届いた値をどう使うかを決めます。

## したこと

- 済ませた方式の `amr` を集め、認可コードと一緒に残すようにしました。インプリシットフローとハイブリッドフローでは、認可エンドポイントでも使います。
- `acrResolver` の引数に、省略できるメンバー `amr` を足して渡します。使った方式が分からないときは渡しません。
- ID Token に入れる `acr` と `amr` は、今までどおり `acrResolver` が返した値にします。`acrResolver` を渡していない OP の ID Token は変わりません。

## 根拠

実装しているのは、使ったログイン方式を ID Token に反映する処理です。
`amr` を入れることを仕様が求めていれば、OP が自動で入れるしかありません。
そこで、2 つのクレームの定義を確かめます。

**なぜこの条文を引くか**：`amr` に入れる値と、入れる義務があるかを確かめます。

> OPTIONAL.  Authentication Methods References.  JSON array of
> strings that are identifiers for authentication methods used in
> the authentication.
>
> — OIDC Core 1.0 §2

**この条文から決まること**：`amr` を入れるかは任意です（OPTIONAL）。
入れるときは、実際に使った方式を表す値の配列にします。

**なぜこの条文を引くか**：`amr` の値を OP が自由に決めてよいかを確かめます。

> Values used in the
> "amr" Claim SHOULD be from those registered in the IANA
> Authentication Method Reference Values registry [IANA.AMR]
> established by [RFC8176]; parties using this claim will need to
> agree upon the meanings of any unregistered values used, which may
> be context specific.
>
> — OIDC Core 1.0 §2

**この条文から決まること**：値は、IANA に登録されたものを使うことが勧められています（SHOULD）。
登録されていない値を使うときは、クライアントとの間で意味を決めておく必要があります。
どの値を返すかは、クライアントとの取り決めを知っている OP の開発者が決めることになります。

**なぜこの条文を引くか**：使った方式から `acr` を OP が計算できるかを確かめます。

> Parties using this claim will need to agree upon the
> meanings of the values used, which may be context specific.
>
> — OIDC Core 1.0 §2

**この条文から決まること**：`acr` の値の意味も、使う当事者の間で決めるものです。
方式の一覧だけから、OP が値を決めることはできません。

3 つの条文を合わせて読むと、`amr` を入れるかも、`acr` にどの値を返すかも、OP の開発者が決めることです。
OP が自動で入れるか、`acrResolver` に任せるかには、選ぶ余地が残ります。

## 比べた案

- **案 A（推奨）**：使った方式の `amr` を `acrResolver` に渡し、クレームの値は `acrResolver` が決める。得るものは、いま動いている OP の ID Token が変わらず、`acr` と `amr` を一つの関数で揃えて決められることである。失うものは、多要素認証をクライアントに伝えたい OP の開発者が、`acrResolver` を書く必要があることである。
- **案 B**：OP が、集めた `amr` を ID Token に自動で入れる。`acrResolver` が `amr` を返したら、その値を優先する。得るものは、設定しなくても、使った方式がクライアントに伝わることである。失うものは、パスワードだけの OP でも、ID Token に `amr` が増えることである。クレームの増えた ID Token を想定していないクライアントに影響しうる。

## 確かめ方

- `token-response.test.ts` と `resolve-acr-amr.test.ts`：`acrResolver` が `amr` を受け取り、返した値だけが ID Token に入ること。`acrResolver` がなければ、使った方式が分かっていても ID Token に `amr` が入らないこと。
- `/consent` の `issue-authorization-code.test.ts`：同意の後に発行する認可コードに、`amr` が残ること。
- インプリシットフローとハイブリッドフローの `tokens.test.ts`：認可エンドポイントで発行する ID Token でも、`acrResolver` が `amr` を受け取ること。
- `login-flow.test.ts`：パスワードと TOTP でログインすると、`acrResolver` に `pwd` と `otp` が渡り、返した値が ID Token に入ること。

## 合意

- 2026-12-25：会話でまとめて「案 A」で合意した。4 つの問いをまとめて尋ねた返事として、「おすすめで。」と言った。問い 3 で推した案（使った方式を `acrResolver` に渡し、値は今までどおりその関数が決める）を選んだことになる。

## 経緯

- PR #345 で、記録を足し、人の答えを待ってから実装した。
