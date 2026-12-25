---
title: "prompt=none で方式が足りないときは、login_required を返す"
description: ログイン済みのブラウザから `prompt=none` の認可リクエストが来て、判定関数が方式の不足を示したときに、OP がクライアントに何を返すかを決めるケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Core 1.0 §3.1.2.1
  - OIDC Core 1.0 §3.1.2.3
  - OIDC Core 1.0 §3.1.2.6
focus: [ session, silent ]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/authenticate-silently.test.ts › completePromptNoneRequest › Silent authentication › With a loginPolicy › should return the session with its login methods when the policy accepts them'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/authenticate-silently.test.ts › completePromptNoneRequest › Silent authentication › With a loginPolicy › should redirect login_required and drop the transaction when the session %s'
prs: [345]
---

## このページを読む目的

ログイン済みのブラウザから `prompt=none` の認可リクエストが来て、判定関数が「足りない」と答えたときの OP の応え方を、仕様の条文から確かめるためのページです。

## 判断してほしいこと

- 「仕様が決めていて選ぶ余地がない」という見立てでよいか。
- エラーコードは `login_required` でよいか。仕様が定めるコードのうち、エンドユーザーの認証が要ることを表すものを選びました。

## いま見ているところ

図の「ブラウザのセッションでログイン済みと言えるか」から、「login_required をクライアントに返す」へ進むところです。
`prompt=none` は、ログイン済みかどうかを画面を出さずに確かめたいクライアントが、認可リクエストに付ける値です。
[親の実装方針](../) では、`authenticate-silently` ステップが、セッションに残した方式を判定関数に渡します。

1 つ目のケース [ログイン済みのブラウザには、足りない方式だけを求める](../ask-only-missing-methods/) では、足りない方式をログイン画面で求めます。
`prompt=none` では画面を出せないので、代わりに何を返すかを、このケースで決めます。

## したこと

- `prompt=none` の認可リクエストでも、セッションに残した方式を判定関数に渡すようにしました。
- 「足りない」と答えたら、トランザクションを消し、`login_required` のエラーをクライアントに返します。方式の記録がないセッションでも同じです。
- 「終えてよい」と答えたら、変える前と同じ手順で、同意があるかを確かめに進みます。
- 判定関数を渡していない OP は、変える前と同じに動きます。

## 根拠

実装しているのは、`prompt=none` の認可リクエストに、いまあるセッションで応えてよいかの判断です。
足りない方式があるときに、画面を出してよいかと、出せないなら何を返すかを決める必要があります。
そこで、`prompt` の定義、認証の節、エラーコードの定義の 3 つを確かめます。

**なぜこの条文を引くか**：`prompt=none` のときに、足りない方式の画面を出してよいかを確かめます。

> The Authorization Server MUST NOT display any authentication or
> consent user interface pages.  An error is returned if an End-
> User is not already authenticated or the Client does not have
> pre-configured consent for the requested Claims or does not
> fulfill other conditions for processing the request.  The error
> code will typically be "login_required",
> "interaction_required", or another code defined in
> Section 3.1.2.6.  This can be used as a method to check for
> existing authentication and/or consent.
>
> — OIDC Core 1.0 §3.1.2.1

**この条文から決まること**：認証の画面も同意の画面も、出してはいけません（MUST NOT）。
足りない方式のフォームも認証の画面なので、出せません。

**なぜこの条文を引くか**：方式が足りないときに、エラーを返す義務があるかを確かめます。

> The Authorization Server MUST NOT interact with the End-User in the
> following case:
>
> o  The Authentication Request contains the "prompt" parameter with
>    the value "none".  In this case, the Authorization Server MUST
>    return an error if an End-User is not already Authenticated or
>    could not be silently Authenticated.
>
> — OIDC Core 1.0 §3.1.2.3

**この条文から決まること**：エンドユーザーが認証済みでなければ、エラーを返さなければなりません（MUST）。
判定関数が「足りない」と答えたセッションは、その OP では認証済みと言えないので、この場合にあたります。

**なぜこの条文を引くか**：返すエラーコードを決めます。

> The Authorization Server requires End-User authentication.  This
> error MAY be returned when the "prompt" parameter value in the
> Authentication Request is "none", but the Authentication Request
> cannot be completed without displaying a user interface for End-
> User authentication.
>
> — OIDC Core 1.0 §3.1.2.6

**この条文から決まること**：これは `login_required` の定義です。
認証の画面を出さないと認可リクエストを終えられないときに返すコードなので、足りない方式があるときに当てはまります。

3 つの条文を合わせて読むと、画面を出すことも、足りないまま認可コードを返すこともできません。
残るのは、認証が要ることを `login_required` でクライアントに伝えることだけです。

## 確かめ方

`authenticate-silently.test.ts` の `With a loginPolicy` で、次の 3 つを確かめます。

- 判定関数が「終えてよい」と答えたら、済ませた方式の付いたセッションで先へ進むこと。
- 「足りない」と答えたら、`login_required` をリダイレクトで返し、トランザクションを消すこと。
- 方式の記録がないセッションでも、`login_required` を返すこと。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #345 で、記録を足し、実装した。
