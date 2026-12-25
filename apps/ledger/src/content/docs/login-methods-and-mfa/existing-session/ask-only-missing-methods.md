---
title: "ログイン済みのブラウザには、足りない方式だけを求める"
description: ログイン済みのブラウザから認可リクエストが来て、判定関数が方式の不足を示したときに、OP が最初からログインさせるか、足りない方式だけを求めるかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §3.1.2.3
focus: [ session, screen ]
agreed: { on: 2026-12-25, how: bulk, where: chat, timing: before, chose: 案 A }
tests:
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/reuse-session.test.ts › reuseExistingSession › With a loginPolicy › should reuse the session with its login methods when the policy accepts them'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/reuse-session.test.ts › reuseExistingSession › With a loginPolicy › should keep the login methods in the transaction when the consent screen comes next'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/reuse-session.test.ts › reuseExistingSession › With a loginPolicy › should continue on the login screen for the missing methods only'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/reuse-session.test.ts › reuseExistingSession › With a loginPolicy › should ask for a whole login when the session does not say how the End-User signed in'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/reuse-session.test.ts › reuseExistingSession › With a loginPolicy › should ask for a whole login for %s'
  - 'apps/hono/src/oidc-provider/endpoints/authorize/steps/reuse-session.test.ts › reuseExistingSession › Session reused › should return the session when the End-User already consented to the requested scopes'
  - 'apps/hono/src/oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should ask a browser with an OP session only for the method it lacks (db/%s)'
  - 'apps/nextjs/src/app/_oidc-provider/endpoints/login/login-flow.test.ts › Login from the authorization request to the ID Token › should ask a browser with an OP session only for the method it lacks'
prs: [345]
---

## このページを読む目的

ログイン済みのブラウザから、多要素認証を求めるクライアントの認可リクエストが来たときの、OP の動きを決めたページです。
たとえば、パスワードだけで足りるクライアントにログインした後で、同じブラウザから、TOTP も求めるクライアントに入る場面を扱います。

## 判断してほしいこと

人が選んだ案 A（足りない方式だけを求める）のとおりに実装しました。
次の点を確かめてください。

- 足りない方式を済ませた後に、新しいセッションを作り、前から済ませていた方式もそこへ移す形でよいか。
- 方式の記録がないセッションを、ログインしていないものとして扱う形でよいか。動いている OP に判定関数を足すと、それまでにログインしたエンドユーザーは、一度だけ最初の方式からログインし直します。

## いま見ているところ

図の「ブラウザのセッションでログイン済みと言えるか」の箱です。
認可エンドポイントの `reuse-session` ステップは、変える前は、`max_age` に収まり、`id_token_hint` が指すエンドユーザーと合うセッションなら、どれでも使い回していました。
[親の実装方針](../) では、このステップが、セッションに残した方式を判定関数に渡し、ログインを終えてよいかを聞きます。
このケースは、判定関数が「足りない」と答えたときに、OP が次に何をするかを決めます。
済ませた方式をセッションのどこに残すかは、次のケース [済ませた方式を、ブラウザのセッションの列に残す](../session-record-place/) が決めます。

## したこと

- 判定関数を渡していない OP は、変える前と同じにセッションを使い回します。
- 判定関数を渡した OP は、セッションに残した方式、クライアント、求められた `acr` を判定関数に渡します。「終えてよい」と答えたら、セッションを使い回します。
- 「足りない」と答えたら、済ませた方式をトランザクションに書き、`/login` で、足りない方式だけを出します。済ませたら、前からの方式と合わせて、新しいセッションに残します。
- 方式の記録がないセッションは、ログインしていないものとして扱い、最初の方式から求めます。
- `prompt=login`、`max_age` を超えたセッション、`id_token_hint` と合わないセッションでは、変える前と同じに、最初からログインさせます。

## 根拠

実装しているのは、いまあるセッションをこの認可リクエストに使ってよいかの判断です。
仕様が、どういうセッションなら認証済みとみなすかと、足りないときに求める認証の範囲を決めていれば、選ぶ余地はありません。
そこで、認可サーバーがエンドユーザーを認証する節を確かめます。

**なぜこの条文を引くか**：セッションを使い回してよいかは、「すでに認証されているか」で決まります。
その判断を仕様がどこまで決めているかを確かめるために引きます。

> If the request is valid, the Authorization Server attempts to
> Authenticate the End-User or determines whether the End-User is
> Authenticated, depending upon the request parameter values used.  The
> methods used by the Authorization Server to Authenticate the End-User
> (e.g., username and password, session cookies, etc.) are beyond the
> scope of this specification.
>
> — OIDC Core 1.0 §3.1.2.3

**この条文から決まること**：認可サーバーは、エンドユーザーがすでに認証されているかを確かめます。
どの方式で認証すれば認証済みと言えるかは、この仕様の範囲の外に置かれています。

**なぜこの条文を引くか**：認証済みと言えないときに、OP が何をしなければならないかを確かめます。

> The Authorization Server MUST attempt to Authenticate the End-User in
> the following cases:
>
> o  The End-User is not already Authenticated.
>
> — OIDC Core 1.0 §3.1.2.3

**この条文から決まること**：認証済みと言えなければ、OP はエンドユーザーの認証を試みなければなりません（MUST）。
すでに済ませた方式をもう一度求めるかは、書かれていません。

2 つの条文を合わせて読むと、判定関数が「足りない」と答えたセッションをそのまま使い回すことはできません。
足りない方式だけを求めるか、最初から求めるかは、OP が選べます。

## 比べた案

- **案 A（推奨）**：足りない方式だけを求める。得るものは、エンドユーザーが同じパスワードをもう一度入力せずに済むことである。失うものは、認可エンドポイントがトランザクションに途中の状態を書くぶん、処理が増えることである。
- **案 B**：判定関数が「足りない」と答えたら、最初の方式からログインさせる。得るものは、`/login` に入る道が一つで済み、実装が短いことである。失うものは、ログイン済みのエンドユーザーに、パスワードからやり直させることである。クライアントごとに求める方式が違う OP では、クライアントを移るたびに起きる。

どちらの案でも、判定関数に聞かずにセッションを使い回すことはしません。
聞かずに使い回すと、パスワードだけで作ったセッションで、多要素認証を求めるクライアントに入れてしまうからです。

## 確かめ方

- `reuse-session.test.ts` の `With a loginPolicy`：「終えてよい」ならセッションを使い回し、「足りない」なら済ませた方式をトランザクションに書いてログイン画面へ進むこと。記録がないセッション、`prompt=login`、`max_age` を超えたセッション、`id_token_hint` と合わないセッションでは、最初から求めること。
- `reuse-session.test.ts` の `Session reused`：判定関数がなければ、変える前と同じに使い回すこと。
- `login-flow.test.ts`：パスワードだけでログインしたブラウザが、TOTP も求めるクライアントに入るとき、ログイン画面に TOTP のフォームだけが出て、ID Token に両方の方式が伝わること。メモリ、SQL、KV の 3 つのストアで通します。

## 合意

- 2026-12-25：会話でまとめて「案 A」で合意した。4 つの問いをまとめて尋ねた返事として、「おすすめで。」と言った。問い 1 で推した案（ログイン済みの人が多要素認証も求めるクライアントに入るとき、足りない方式だけを求める）を選んだことになる。

## 経緯

- PR #345 で、記録を足し、人の答えを待ってから実装した。
