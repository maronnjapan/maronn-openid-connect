---
title: "方式が足りないセッションでは、デバイスと CIBA の承認を受け付けない"
description: デバイス認可グラントと CIBA の承認画面で、多要素認証を求める OP がどう振る舞うかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §3.1.2.3
focus: [ approval ]
agreed: { on: 2026-12-25, how: bulk, where: chat, timing: before, chose: 案 A }
tests:
  - 'apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.test.ts › submitDeviceUserCode › Login methods › should %s'
  - 'apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login.test.ts › submitDeviceLogin › With a loginPolicy › should open an OP session with the password as its login method when the policy is satisfied'
  - 'apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login.test.ts › submitDeviceLogin › With a loginPolicy › should answer a 403 error and open no OP session when the policy asks for another method'
  - 'apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.test.ts › submitDeviceDecision › With a loginPolicy › should approve the record when the login methods of the session satisfy the policy'
  - 'apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.test.ts › submitDeviceDecision › With a loginPolicy › should answer a 403 error and leave the record pending when a method is missing'
  - 'apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.test.ts › submitDeviceDecision › With a loginPolicy › should deny the record without asking the policy'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/outcome.test.ts › listPendingRequests › With a loginPolicy › should list every request when at least one of them can be approved'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/outcome.test.ts › listPendingRequests › With a loginPolicy › should answer the 403 error when none of the requests can be approved'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/steps/submit-login.test.ts › submitCibaLogin › Login methods › should answer the 403 error, open no OP session and end the transaction when no request can be approved'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/steps/submit-login.test.ts › submitCibaLogin › Login methods › should not check a password when the provider has no password login'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.test.ts › submitCibaDecision › With a loginPolicy › should approve the request when the login methods of the session satisfy the policy'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.test.ts › submitCibaDecision › With a loginPolicy › should answer the 403 error and leave the request pending when a method is missing'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.test.ts › submitCibaDecision › With a loginPolicy › should deny the request without asking the policy'
  - 'apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/page.test.tsx › deviceRoute › With a loginPolicy that asks for a TOTP code › should answer the sign-in with 403 and the error page, without a session cookie'
  - 'apps/hono/src/oidc-provider/features/device-authorization-grant/endpoints/device/page.test.tsx › deviceRoute › With a loginPolicy that asks for a TOTP code › should answer the approval and the user_code of a browser signed in before with 403 and the error page'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/page.test.tsx › cibaRoute › With a loginPolicy that asks for a TOTP code › should answer the sign-in with 403 and the error page, without a session cookie'
  - 'apps/hono/src/oidc-provider/features/ciba/endpoints/ciba/page.test.tsx › cibaRoute › With a loginPolicy that asks for a TOTP code › should answer the approval and the list of a browser signed in before with 403 and the error page'
  - 'apps/nextjs/src/app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.test.ts › The device screens with a loginPolicy › should answer 403 at the login when the policy asks for another method'
  - 'apps/nextjs/src/app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.test.ts › The device screens with a loginPolicy › should answer 403 to a browser signed in before, when the policy asks for another method since then'
  - 'apps/nextjs/src/app/_oidc-provider/features/ciba/endpoints/ciba/pages.test.ts › The CIBA screens with a loginPolicy › should answer 403 at the login when the policy asks for another method'
  - 'apps/nextjs/src/app/_oidc-provider/features/ciba/endpoints/ciba/pages.test.ts › The CIBA screens with a loginPolicy › should answer 403 to a browser signed in before, when the policy asks for another method since then'
prs: [345]
---

## このページを読む目的

デバイス認可グラントと CIBA の承認画面で、多要素認証を求める OP がどう応えるかを決めたページです。
この 2 つの画面は `/login` を使わず、自分のパスワードのフォームでエンドユーザーをログインさせています。
何も変えないと、多要素認証を求める OP でも、パスワードだけで承認できてしまいます。

## 判断してほしいこと

人が選んだ案 A（承認の前に判定関数に聞き、足りなければ断る）のとおりに実装しました。
次の点を確かめてください。

- 断るときの画面の言葉でよいか。英語で「この OP が求める方式をすべて使って、アプリケーションからログインし、もう一度試してください」という意味の文を出します。
- CIBA の画面で、待っているリクエストのうち一つでも承認できれば、すべてを並べる形でよいか。

## いま見ているところ

図の「デバイスと CIBA の承認を受け付ける」の箱です。
デバイスの画面では、`/device/login` がパスワードを確かめてセッションを作り、`/device/approve` が、そのセッションのエンドユーザーの承認を記録します。
CIBA の画面でも、`/ciba/login` と `/ciba/approve` が同じことをします。
承認が記録されると、待っていたクライアントに、トークンが渡ります。
[親の実装方針](../) では、承認を記録する前に、判定関数に聞きます。
このケースは、方式が足りないときに、OP がどう応えるかを決めます。

## したこと

- 判定関数を渡していない OP は、変える前と同じに動きます。
- 判定関数を渡した OP では、承認の画面を出す前と、承認を記録する前に、セッションに残した方式を判定関数に渡します。
- 足りないときは、承認を記録せず、追加の認証が要ることを示すエラーの画面を 403 で返します。エンドユーザーが先にアプリケーションからログインして必要な方式を済ませていれば、そのセッションで承認できます。
- 2 つの画面のパスワードのフォームでも、パスワードだけでは足りなければ、セッションを作らずに同じエラーを返します。
- CIBA の画面では、承認できるリクエストが一つもないときに断ります。一つでもあれば、すべてを並べ、承認できないものは承認のときに断ります。
- 拒否は、方式が足りなくても受け付けます。

## 根拠

実装しているのは、承認する人が、OP の求める強さで認証されているかの確認です。
この 2 つの画面での認証のしかたを仕様が決めていれば、それに従います。
どちらの画面でも、OP はエンドユーザーを認証してから承認を取るので、認証の節を確かめます。

**なぜこの条文を引くか**：承認画面で使う方式を、仕様が決めているかを確かめます。

> The
> methods used by the Authorization Server to Authenticate the End-User
> (e.g., username and password, session cookies, etc.) are beyond the
> scope of this specification.
>
> — OIDC Core 1.0 §3.1.2.3

**この条文から決まること**：どの方式で認証するかは、仕様の範囲の外に置かれています。
承認画面で求める方式も、OP が決めることです。

仕様が決めていないので、選ぶ余地が残ります。
多要素認証を求める OP で、ほかの画面だけパスワードで済むと、盗まれたパスワードだけでトークンを取られます。
多要素認証に対応するなら、2 つの画面をどうするかも決める必要があります。

## 比べた案

- **案 A（推奨）**：判定関数に聞き、足りなければ断る。得るものは、変更が小さく、パスワードだけでは承認できなくなることである。失うものは、判定関数を渡した OP で、エンドユーザーが先に `/login` でログインしていないと、2 つの画面を使えないことである。
- **案 B**：2 つの画面のログインを `/login` に任せ、すべての方式を使えるようにする。得るものは、エンドユーザーがその場で多要素認証を済ませて承認できることである。失うものは、画面の行き来とトランザクションの作り方が変わり、この PR が大きくなることである。案 A の後に、別の PR で足すこともできる。
- **案 C**：いまのまま変えず、ドキュメントで注意を促す。得るものは、変更が要らないことである。失うものは、多要素認証を求める OP でも、パスワードだけで承認できることである。

## 確かめ方

- デバイスの `submit-user-code`、`submit-login`、`submit-decision` のテスト：方式が足りていれば承認まで進み、足りなければ 403 のエラーになって、承認待ちのままであること。拒否では判定関数に聞かないこと。
- CIBA の `outcome`、`submit-login`、`submit-decision` のテスト：同じことに加えて、承認できるリクエストが一つでもあれば一覧を出し、一つもなければ断ること。
- 2 つの画面の `submit-login` のテスト：方式が足りないときに、セッションを作らないこと。

判定関数を渡さない OP の動きは、同じファイルにある、変える前からの場面のテストで確かめています。

## 合意

- 2026-12-25：会話でまとめて「案 A」で合意した。4 つの問いをまとめて尋ねた返事として、「おすすめで。」と言った。問い 4 で推した案（承認の前に判定関数に聞き、足りなければ断る。2 つの画面ですべての方式を使えるようにするのは別の PR に分ける）を選んだことになる。

## 経緯

- PR #345 で、記録を足し、人の答えを待ってから実装した。
