---
title: "多要素認証をするかを、OP の開発者の関数に判定させる"
description: エンドユーザーが方式を一つ済ませた後に、次の方式を求めるかを、OP がどう決めるかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §3.1.2.3
  - OIDC Core 1.0 §5.5.1.1
focus: [ policy ]
agreed: { on: 2026-12-25, how: individual, where: chat, timing: before, chose: 案 A }
tests:
  - 'apps/hono/src/oidc-provider/login-policy.test.ts › evaluateLoginPolicy › should complete the login without a loginPolicy, whatever is known of it'
  - 'apps/hono/src/oidc-provider/login-policy.test.ts › evaluateLoginPolicy › should answer what the policy decides from the completed methods'
  - 'apps/hono/src/oidc-provider/login-policy.test.ts › evaluateLoginPolicy › should reject a policy that asks for a method the provider does not have'
  - 'apps/hono/src/oidc-provider/login-policy.test.ts › evaluateLoginPolicy › should reject a policy that returns %s'
  - 'apps/hono/src/oidc-provider/login-policy.test.ts › loginPolicyInputOf › should take the client, the scopes and acr_values from the transaction'
  - 'apps/hono/src/oidc-provider/login-policy.test.ts › loginPolicyInputOf › should take the acr values the claims parameter requests'
  - 'apps/hono/src/oidc-provider/endpoints/login/steps/decide-login-completion.test.ts › decideLoginCompletion › should ask the loginPolicy with the subject, the methods, the request of the client and of the browser'
  - 'apps/hono/src/oidc-provider/endpoints/login/steps/decide-login-completion.test.ts › decideLoginCompletion › should refuse a second method that identified another End-User, and leave the login as it was'
  - 'apps/hono/src/oidc-provider/endpoints/login/pipeline.test.ts › submitLogin › Login with several methods › should ask for the next method without an OP session and offer only that method'
  - 'apps/hono/src/oidc-provider/endpoints/login/pipeline.test.ts › submitLogin › Login with several methods › should establish the OP session with every method once the last one is completed'
  - 'apps/hono/src/oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should sign the End-User in with a password and a TOTP code, and hand both to the acrResolver (db/%s)'
  - 'apps/hono/src/oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should end the login after the password without a loginPolicy, and put no amr in the ID Token by itself'
  - 'apps/hono/src/oidc-provider/features/google-login/endpoints/login-google/pipeline.test.ts › completeGoogleLogin › With a loginPolicy › should ask for the methods the policy names and establish no session yet'
  - 'apps/nextjs/src/app/_oidc-provider/app.test.ts › createProviderDependencies › should hand the login methods and the policy of the options to the steps'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should sign the End-User in with a password and a code, and name both in the ID Token'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should go on with the code after a Google login'
prs: [345]
---

## このページを読む目的

エンドユーザーが方式を一つ済ませた後に、次の方式も求めるかを、だれがどう決めるかを確かめるためのページです。

## 判断してほしいこと

- 依頼の「ユーザー側がロジックを組む前提でよい」という言葉を、下の案 A を求めるものと読みました。この読み方でよいか。
- 関数を呼ぶ場面、渡す値、答えの形は、4 つの問いの前提として示しましたが、問いとしては尋ねていません。「したこと」に書いた形でよいか。

## いま見ているところ

図の「ログインを終えてよいか、判定関数に聞く」の箱です。
[親の実装方針](../) では、`decide-login-completion` ステップが、済ませた方式の一覧を `evaluateLoginPolicy()` に渡し、ログインを終えるかを決めます。
このケースは、その答えを何から決めるかを扱います。
ログイン済みのブラウザが足りない方式を求められたときの動きは、次の実装方針のケース [ログイン済みのブラウザには、足りない方式だけを求める](../../existing-session/ask-only-missing-methods/) が決めます。

## したこと

- OP の開発者が、`loginPolicy` オプションに関数を渡せるようにしました。
- 渡さなければ、変える前と同じに、一つの方式でログインが終わります。
- 渡したときは、方式を一つ済ませるたびに呼びます。
- 関数に渡すのは、エンドユーザーの `sub`、済ませた方式の一覧（`id`、`amr`、時刻）、クライアントの ID、スコープ、クライアントが求めた `acr`、ブラウザのリクエストの情報です。リクエストの情報には、`customSessionRequestInputOf` オプションで読んだ値も入るので、IP アドレスのような情報も判定に使えます。
- 関数の答えは、`{ complete: true }` か、次に使える方式の `id` を並べた `{ next: [...] }` です。どちらでもない答えと、設定にない `id` を含む答えには、例外を投げます。

## 根拠

実装しているのは、方式を一つ済ませたエンドユーザーを、認証済みとして先へ進めてよいかの判断です。
仕様が、どの方式をいくつ済ませれば認証済みかを決めていれば、OP はそれに従うだけで済みます。
そこで、エンドユーザーを認証する節と、クライアントが認証の強さを求めるときの節を確かめます。

**なぜこの条文を引くか**：認証済みとするのに要る方式を、仕様が決めているかを確かめます。

> The
> methods used by the Authorization Server to Authenticate the End-User
> (e.g., username and password, session cookies, etc.) are beyond the
> scope of this specification.
>
> — OIDC Core 1.0 §3.1.2.3

**この条文から決まること**：どの方式を使うかは、仕様の範囲の外に置かれています。
いくつの方式を求めるかも、決まっていません。

**なぜこの条文を引くか**：クライアントが `acr` で認証の強さを求めたときに、OP が追加の方式を求める義務があるかを確かめます。
判定の材料に、求められた `acr` を含める必要があるかが、これで決まります。

> The
> Authorization Server MAY ask the End-User to re-authenticate with
> additional factors to meet this requirement.
>
> — OIDC Core 1.0 §5.5.1.1

**この条文から決まること**：求められた `acr` を満たすために、OP は追加の方式を求めてもかまいません（MAY）。
義務ではないので、求めるかは OP が決めます。
決めるには、クライアントが何を求めたかを知る必要があるので、判定の材料に `acr` を含めました。

2 つの条文を合わせて読むと、多要素認証をするかは OP が決めることで、決め方には選ぶ余地が残ります。

## 比べた案

- **案 A（推奨）**：方式を一つ済ませるたびに、OP の開発者の関数に聞く。得るものは、エンドユーザー、クライアント、求められた `acr`、IP アドレスなど、OP ごとに違う条件で決められることである。失うものは、多要素認証を使う OP の開発者が、関数を書く必要があることである。
- **案 B**：クライアントごとの設定に、求める方式を並べる。得るものは、関数を書かずに済むことである。失うものは、エンドユーザーが方式を登録しているかや、アクセス元によって変えられないことである。どの条件を設定で扱うかを、このライブラリが決めることにもなる。
- **案 C**：クライアントが求めた `acr` ごとに、要る方式の対応表を渡してもらう。得るものは、ID Token の `acr` と、済ませた方式が必ず揃うことである。失うものは、クライアントが `acr` を求めなければ、多要素認証にならないことである。

依頼では、判定をこのライブラリで賄うのは無理だとされていました。
案 B と案 C は、判定の条件をこのライブラリが決める形なので、合いません。

## 確かめ方

- `login-policy.test.ts`：判定関数がなければログインが終わること、答えのとおりに動くこと、決めた形に合わない答えに例外を投げること、渡す値が認可リクエストのとおりであること。
- `decide-login-completion.test.ts`：方式を済ませるたびに判定関数を呼ぶことと、2 つ目の方式が別のエンドユーザーを示したら断ること。
- `pipeline.test.ts` の `Login with several methods`：足りない間はセッションを作らず、次の方式だけを出し、すべて済ませたらセッションを作ること。
- `login-flow.test.ts`：認可リクエストから ID Token まで、パスワードと TOTP で通ること。判定関数がなければ、パスワードだけで通ること。
- Google ログインの `pipeline.test.ts` と、Next.js の `app.test.ts`：Google ログインの後にも判定関数に聞くことと、Next.js でもオプションが手順に届くこと。

## 合意

- 2026-12-25：会話で個別に「案 A」で合意した。依頼で「MFAをするのかどうかなどの判定はこのライブラリで賄うのは無理なので、それはユーザー側がロジックを組む前提でよい。」と言った

## 経緯

- PR #345 で、記録を足し、実装した。
