---
title: "どの方式のフォームも、CSRF の検査を通ってから確かめる"
description: OP の開発者が足した方式のフォームに、パスワードのフォームと同じ CSRF の検査を行うかを決めるケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Core 1.0 §3.1.2.3
  - RFC 6749 §10.12
focus: [ authenticate ]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/login/pipeline.test.ts › submitLogin › Refusals › should refuse %s before handing the form to the login method'
  - 'apps/hono/src/oidc-provider/endpoints/login/pipeline.test.ts › submitLogin › Refusals › should refuse a cross-site form POST before reading the transaction'
  - 'apps/hono/src/oidc-provider/endpoints/login/pipeline.test.ts › submitLogin › Refusals › should refuse a csrf_token of another transaction with 403'
  - 'apps/hono/src/oidc-provider/endpoints/login/login-method-form.test.tsx › LoginMethodForm › should post the transaction, the csrf_token and the login method with the fields of the method'
  - 'apps/hono/src/oidc-provider/endpoints/login/page.test.tsx › loginRoute › The forms of the login methods › should show the form of a method, with the values the login step checks, below the password form'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/login/pages.test.tsx › loginPage › The forms of the login methods › should show the form of a method, with the values the login step checks, below the password form'
prs: [345]
---

## このページを読む目的

OP の開発者が足した方式のフォームも、パスワードのフォームと同じ CSRF（ほかのサイトから操作させる攻撃）の検査を通ることを、仕様の条文から確かめるためのページです。

## 判断してほしいこと

- 「仕様が決めていて選ぶ余地がない」という見立てでよいか。
- 検査に落ちたときに、方式を呼ばずにエラーの画面を返す形でよいか。

## いま見ているところ

図の「選ばれた方式で、エンドユーザーを認証する」の箱です。
[親の実装方針](../) では、`authenticate-user` ステップが、フォームの指定した方式の `authenticate()` を呼びます。
方式の中身は、OP の開発者が書きます。
このケースは、その方式を呼ぶ前に、OP が何を確かめるかを決めます。

## したこと

- どの方式のフォームも `POST /login` で受け、同じ手順で処理するようにしました。Next.js では `POST /login/submit` です。
- 方式の `authenticate()` を呼ぶ前に、次の 3 つを確かめます。どれかが合わなければ、方式を呼ばずにエラーの画面を返します。
  - `Origin` と `Sec-Fetch-Site` のヘッダーが、OP 自身のページから送られたことを示すか。
  - トランザクションの ID が、Cookie、URL、フォームの欄で一致するか。
  - `csrf_token` が、トランザクションに残した値と一致するか。
- フォームの部品 `LoginMethodForm` が、`transaction_id` と `csrf_token` の欄を入れます。

3 つの検査は、変える前からパスワードのフォームに対して行っていたものです。
検査そのものは変えず、方式を呼ぶ場所をその後に置きました。

Google ログインは、Google のサイトから POST を受けるので、この手順を通りません。
Google が付ける `g_csrf_token` と、トランザクションに結び付けた使い切りの値（nonce）を確かめる前からの検査を、そのまま使っています。

## 根拠

実装しているのは、OP の開発者が書いた方式に、ブラウザから送られたフォームを渡す処理です。
CSRF の対策が任意なら、行うかどうかを方式ごとに選べます。
求められているなら、どの方式でも必ず通る場所に置く必要があります。
そこで、ログインの画面に対策を求める条文と、その中身を定める条文を確かめます。

**なぜこの条文を引くか**：ログインの画面で、CSRF の対策が求められているかを確かめます。

> When interacting with the End-User, the Authorization Server MUST
> employ appropriate measures against Cross-Site Request Forgery and
> Clickjacking as, described in Sections 10.12 and 10.13 of OAuth 2.0
> [RFC6749].
>
> — OIDC Core 1.0 §3.1.2.3

**この条文から決まること**：エンドユーザーとやり取りするときは、いつも CSRF の対策をしなければなりません（MUST）。
方式による例外は書かれていないので、OP の開発者が足した方式のフォームも対象になります。
同じ文が求めるクリックジャッキングの対策は、この対応では変えていません。
トランザクションの Cookie が `SameSite=Lax` なので、ほかのサイトの iframe の中では Cookie が送られず、フォームは出ません。

**なぜこの条文を引くか**：CSRF の対策として、OP が何を確かめればよいかを確かめます。

> The authorization server MUST implement CSRF protection for its
> authorization endpoint and ensure that a malicious client cannot
> obtain authorization without the awareness and explicit consent of
> the resource owner.
>
> — RFC 6749 §10.12

**この条文から決まること**：認可サーバーは、エンドユーザーが知らないうちに認可が進まないようにしなければなりません（MUST）。
手段は決まっていません。
この OP は、前から使っている 3 つの検査を、そのまま使います。

2 つの条文を合わせて読むと、どの方式のフォームにも CSRF の検査が要り、行わない方式を認める余地はありません。
検査を方式の開発者に任せると、忘れた方式だけが対策のない状態になるので、方式を呼ぶ前に、OP の手順で行います。

## 確かめ方

- `pipeline.test.ts` の `Refusals`：ほかのサイトからの POST、別のトランザクションの ID、別のトランザクションの `csrf_token` では、足した方式の `authenticate()` が一度も呼ばれず、エラーになること。同じフォームを正しい値で送ると、認証できること。
- `login-method-form.test.tsx`：`LoginMethodForm` が、トランザクションの ID、`csrf_token`、方式の `id` の欄を入れること。
- `page.test.tsx`（Hono）と `pages.test.tsx`（Next.js）：ログイン画面に出る方式のフォームに、検査に使う値が入ること。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #345 で、記録を足し、実装した。
