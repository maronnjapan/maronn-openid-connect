---
title: "クライアント認証より前の位置に差し込んだ関数"
description: トークンエンドポイントなどで、クライアントを認証するステップより前の位置に差し込んだ関数を、認証していないリクエストでも動かすか。
status: implemented
assessment: needs-choice
specs:
  - RFC 6749 §3.2.1
  - RFC 7009 §2.1
  - RFC 7662 §2.1
focus: [ positions, run ]
tests:
  - 'packages/cli/src/__tests__/steps.test.ts › the values of each position › should give a value after the step that makes it'
agreed: { on: 2026-12-24, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

クライアントを認証するエンドポイントで、認証より前の位置にも関数を差し込めるようにした理由を、仕様の条文から辿るページです。
差し込んだ関数の応答が、認証していない相手に届くことがある点と、それを利用者にどう伝えるかが分かります。

## 判断してほしいこと

2026-12-24 の会話で、差し込めるようにする案 A に決まりました。
このケースに、残っている判断はありません。

## いま見ているところ

図の「差し込める位置と、位置ごとに使える値を決める」と「利用者の関数が動く」です。
[親の実装方針](../) の `positionsOf()` は、`pipeline.ts` のブロックを上から読み、応答を返すステップのほかは、すべて差し込める位置にします。
`/token`、`/introspect`、`/revoke` などの `pipeline.ts` では、`parse-request` が `authenticate-client` より前にあります。
そのため、`parse-request` の直後も位置になり、そこに差し込んだ関数は、クライアントを認証する前に動きます。

[`/authorize` に差し込んだ関数が応答を返したとき](../../apps-changes/authorize-response-of-a-function/) は、応答の返し方を決めるケースです。
このケースは、応答の返し方ではなく、関数がいつ動いてよいかを決めます。

## したこと

クライアント認証より前の位置にも、関数を差し込めるようにしました。
そこに置いた関数は、認証していないリクエストでも動きます。
関数が応答を返すと、その後の認証のステップは動かず、応答が認証していない相手にそのまま届きます。
成功の応答（200 など）でも、CLI は止めません。

この位置で関数が受け取る値は、`/token` の `grantType` だけです。
ほかのエンドポイントでは、値を何も受け取りません。
トークンや資格情報は、どの位置の関数にも渡しません。

利用者には、README とドキュメントサイトで、関数が OP と同じプロセスで動くことと、クライアント認証より前の位置に置いた関数が、認証していないリクエストでも動くことを知らせています。

## 根拠

実装しているのは、エンドポイントのステップの間で利用者の関数を動かす仕組みです。
これを決めるには、仕様が、クライアントを認証する前に何かを動かすことや、応答することを禁じているかを確かめる必要がありました。
禁じていれば、認証より前の位置を除くしかなく、禁じていなければ、許すかどうかを選ぶことになるからです。

**なぜこの条文を引くか**：認証より前の位置で関数が値（`grantType`）を受け取るのは、トークンエンドポイントだけです。
そこでのクライアント認証を定めるのは、RFC 6749 §3.2.1 です。

> Confidential clients or other clients issued client credentials MUST
> authenticate with the authorization server as described in
> Section 2.3 when making requests to the token endpoint.
>
> — RFC 6749 §3.2.1

**この条文から決まること**：資格情報を持つクライアントは、トークンエンドポイントで認証しなければなりません（MUST）。
OP がトークンを返す条件は、この対応では変えていません。
OP のトークンは、認証のステップを通ったリクエストに返されます。
例外は、実験的な機能 `wag-draft-02` を有効にしたときで、資格情報のないリクエストには、認証より前の `dispatch-wag-draft-02` がトークンを返します。
一方、この条文は、認証の前に OP がほかの処理をすることや、リクエストを断ることを禁じていません。
関数が認証の前に 200 を返すことまでは、想定していません。

**なぜこの条文を引くか**：`/revoke` でも、`parse-request` が認証より前にあります。
失効のリクエストで、認証と処理の順を定めるのは RFC 7009 §2.1 です。

> The authorization server first validates the client credentials (in
> case of a confidential client) and then verifies whether the token
> was issued to the client making the revocation request. If this
> validation fails, the request is refused and the client is informed
> of the error by the authorization server as described below.
>
> — RFC 7009 §2.1

**この条文から決まること**：OP がすることの順は、クライアントの資格情報を確かめ、次にトークンがそのクライアントのものかを確かめる、と決まっています。
OP のステップの順は変えないので、この順を守ります。
関数が認証の前に応答すると、OP はどちらも確かめず、トークンも失効させません。

**なぜこの条文を引くか**：`/introspect` は、トークンが有効かどうかを答えるエンドポイントです。
認証していない相手に答えてはならない理由が、RFC 7662 §2.1 に書かれています。

> To prevent token scanning attacks, the endpoint MUST also require
> some form of authorization to access this endpoint, such as client
> authentication as described in OAuth 2.0 [RFC6749] or a separate
> OAuth 2.0 access token such as the bearer token described in OAuth
> 2.0 Bearer Token Usage [RFC6750].
>
> — RFC 7662 §2.1

**この条文から決まること**：イントロスペクションの答えは、認可した相手にだけ返さなければなりません（MUST）。
OP がトークンの情報を集めるステップは認証より後にあり、この位置の関数には、OP の持つトークンの情報も、届いたトークンも渡しません。
ただし、関数は OP と同じプロセスで動くので、関数がストアを自分で import して、その中身を返すことは、CLI では防げません。

3 つの条文を合わせて読むと、OP が認証しなければならないことは決まっていますが、OP の外で書いた関数を認証の前に動かしてよいかは書かれていません。
許すかどうかに、選ぶ余地が残ります。
PAR、デバイス認可、CIBA のエンドポイントにも認証より前の位置がありますが、それぞれの仕様の条文は確かめていません。

## 比べた案

- **案 A（推奨、選んだ案）**：差し込めるようにする。特定の `grant_type` を、クライアントを調べる前に断れる。関数が 200 を返すと、認証していない相手に届く。CLI では止めず、README で知らせる。
- **案 B**：`authenticate-client` があるエンドポイントでは、それより前の位置を `steps.config.ts` に出さない。認証していない相手に応答する誤りは防げるが、認証の前に断る処理を書けなくなる。

## 確かめ方

`packages/cli/src/__tests__/steps.test.ts` で、`/token` の `parse-request` の直後が位置になり、そこで増える値が `grantType` だけであることを確かめています。
生成した Hono の OP で、この位置に 200 を返す関数を置き、クライアントシークレットが違うトークンリクエストにも関数の 200 が返ることを、手元で確かめました。
この動きを確かめる自動テストはありません。
OIDF Conformance Suite は、差し込んだ関数を検査しません。

## 合意

- 2026-12-24：会話で個別に「案 A」で合意した。クライアント認証より前の位置にも差し込める案 A と、差し込めないようにする案 B を並べて尋ね、/authorize の応答の質問と合わせて「どちらも推奨の案で進めて」と答えた。推奨は案 A だった。

## 経緯

- この記録を、実装の前に書き、案 A で実装しました。
- 実装の後のレビューで、`wag-draft-02` を有効にしたときの例外と、関数がストアを自分で読む場合を書き足しました。振る舞いは変えていません。
