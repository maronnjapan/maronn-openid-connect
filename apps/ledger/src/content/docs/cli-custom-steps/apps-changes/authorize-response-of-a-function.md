---
title: "/authorize に差し込んだ関数が応答を返したとき"
description: 認可エンドポイントに差し込んだ関数が応答を返したときに、そのままブラウザに返すか、クライアントへのエラーのリダイレクトに変えるか。
status: implemented
assessment: needs-choice
specs:
  - RFC 6749 §4.1.2.1
  - OIDC Core 1.0 §3.1.2.6
  - OIDC Core 1.0 §3.1.2.1
focus: [ run, reply ]
tests:
  - 'packages/cli/src/__tests__/steps-runtime.test.ts › a generated provider with functions in steps.config.ts › should answer an authorization request with the response of the function'
agreed: { on: 2026-12-24, how: individual, where: chat, timing: before, chose: 案 A }
---

## このページを読む目的

`/authorize` に差し込んだ関数の応答を、クライアントへのリダイレクトに変えず、そのままブラウザに返すことにした理由を、仕様の条文から辿るページです。
関数がリクエストを断ったことが、クライアントに伝わらない点も分かります。

## 判断してほしいこと

2026-12-24 の会話で、そのまま返す案 A に決まりました。
`prompt=none` のリクエストと `access_denied` の定義（下の「根拠」）を伝えた後にも、案 A のままでよいという答えでした。
差し込んだ関数が何を返すかは利用者が決めることで、その結果が仕様に合うかまでは、CLI は担保しません。
このケースに、残っている判断はありません。

## いま見ているところ

図の「そのステップの直後に、利用者の関数が動く」と「関数の応答を返し、処理を終える」です。
[親の実装方針](../) で、`/authorize` の結果に種類 `response` を足し、`respond()` が `toResponse(outcome.response)` で応答にするようにしました。
この 1 行で、関数の応答をそのまま返すか、ほかの形に変えるかを決めるケースです。

ほかのエンドポイントの応答は、リクエストしたクライアントに直接届きます。
`/authorize` だけは、リクエストしたクライアントではなく、エンドユーザーのブラウザに届くので、別に決める必要がありました。

関数がいつ動いてよいかは、[クライアント認証より前の位置に差し込んだ関数](../../value-ledger-and-types/position-before-client-authentication/) で決めています。

## したこと

関数が返した応答を、ステータス、ヘッダー、ボディとも、そのままブラウザに返すようにしました。
応答を返せるのは、`canRespond: true` を付けた関数だけです。
クライアントへはリダイレクトしません。
認可レスポンス（認可コードやエラー）も送らないので、クライアントには、リクエストが終わったことが伝わりません。
`prompt=none` のリクエストでも同じです。

`redirect_uri` が決まる前の位置でも、後の位置でも、返し方は変えません。

関数の側で、エラーをクライアントへのリダイレクトとして作ることは、正しくはできません。
関数は `redirectUri` を受け取れますが、リクエストの `state` は受け取らないためです。

## 根拠

実装しているのは、`/authorize` の処理の途中で、利用者の関数が応答を返したときの返し方です。
これを決めるには、認可リクエストを最後まで処理しないときに、仕様が OP に何を求めているかを確かめる必要がありました。
クライアントへ知らせることを必ず求めていれば、関数の応答をそのまま返す案は選べないからです。

**なぜこの条文を引くか**：認可リクエストが失敗したときの返し方は、RFC 6749 §4.1.2.1 が、`redirect_uri` を信用できるかどうかで分けて定めています。

> If the request fails due to a missing, invalid, or mismatching
> redirection URI, or if the client identifier is missing or invalid,
> the authorization server SHOULD inform the resource owner of the
> error and MUST NOT automatically redirect the user-agent to the
> invalid redirection URI.
>
> If the resource owner denies the access request or if the request
> fails for reasons other than a missing or invalid redirection URI,
> the authorization server informs the client by adding the following
> parameters to the query component of the redirection URI using the
> "application/x-www-form-urlencoded" format, per Appendix B:
>
> — RFC 6749 §4.1.2.1

**この条文から決まること**：`redirect_uri` かクライアントの識別子に誤りがあれば、リダイレクトしてはならず（MUST NOT）、OP で応答します。
ほかの理由で失敗したときは、`redirect_uri` にエラーを付けて、クライアントに知らせます。
関数がリクエストを断ったことを「失敗」と読むと、そのまま返す案は、この後半に従いません。
関数が成功の応答や、ほかのページへのリダイレクトを返すときのことは、書かれていません。

**なぜこの条文を引くか**：同じ節は、クライアントに知らせるときのエラーコードも定めています。
関数が断ったことに当たるコードがあるかを確かめるために引きます。

> access_denied
>
> The resource owner or authorization server denied the
> request.
>
> — RFC 6749 §4.1.2.1

**この条文から決まること**：認可サーバーがリクエストを断ったときのコードは `access_denied` です。
関数は OP の中で動くので、関数が断ったことを、認可サーバーが断ったことと読めば、案 B がこれに当たります。
OP の外で書いた関数を、認可サーバーの一部と見るかは書かれていません。

**なぜこの条文を引くか**：エラーをリダイレクトで返すときに付けるパラメータも、同じ節にあります。
関数の側で、このリダイレクトを正しく作れるかを確かめるために引きます。

> state
>
> REQUIRED if a "state" parameter was present in the client
> authorization request. The exact value received from the
> client.
>
> — RFC 6749 §4.1.2.1

**この条文から決まること**：リクエストに `state` があれば、エラーにも同じ値を付けなければなりません（REQUIRED）。
値の台帳に `state` は無いので、関数の側ではこれを満たせません。

**なぜこの条文を引くか**：OpenID Connect が、認証エラーの返し方に別の決まりを足していないかを確かめます。
OIDC Core 1.0 §3.1.2.6 が、上の節を受けて定めています。

> If the End-User denies the request or the End-User authentication
> fails, the OP (Authorization Server) informs the RP (Client) by using
> the Error Response parameters defined in Section 4.1.2.1 of OAuth 2.0
> [RFC6749]. (HTTP errors unrelated to RFC 6749 are returned to the
> User Agent using the appropriate HTTP status code.)
>
> Unless the Redirection URI is invalid, the Authorization Server
> returns the Client to the Redirection URI specified in the
> Authorization Request with the appropriate error and state
> parameters.
>
> — OIDC Core 1.0 §3.1.2.6

**この条文から決まること**：エンドユーザーが断ったときと、認証に失敗したときは、クライアントへ知らせます。
一方、RFC 6749 と関わりのない HTTP のエラーは、HTTP のステータスコードでブラウザに返します。
利用者が足した処理の応答が、どちらに当たるかは書かれていません。

**なぜこの条文を引くか**：`prompt=none` のリクエストは、エンドユーザーに画面を見せずに結果を受け取るためのものです。
関数の応答をそのまま返してよいかに関わるので、`prompt` の値を定める OIDC Core 1.0 §3.1.2.1 を確かめます。

> The Authorization Server MUST NOT display any authentication or
> consent user interface pages. An error is returned if an End-User
> is not already authenticated or the Client does not have
> pre-configured consent for the requested Claims or does not
> fulfill other conditions for processing the request.
>
> — OIDC Core 1.0 §3.1.2.1

**この条文から決まること**：`prompt=none` のリクエストに、OP は認証や同意の画面を出してはなりません（MUST NOT）。
関数がログインや同意の画面を返すと、これに反します。
関数が何を返すかは利用者が決めることなので、CLI は止めません。仕様に合う応答を返すことは、利用者に任せます。
403 の JSON のような、画面ではない応答をブラウザに返してよいかは、この条文では決まりません。

2 つの仕様を合わせて読むと、OP が認可リクエストの失敗と判断したときの返し方は決まっていますが、OP の外で書いた関数の応答をどう扱うかは決まっていません。
関数の応答を失敗と読んでクライアントに知らせるか、HTTP の応答としてそのまま返すかに、選ぶ余地が残ります。

## 比べた案

- **案 A（推奨、選んだ案）**：そのまま返す。403 の JSON も、利用者のページへの 302 も返せる。関数が断ったことはクライアントに伝わらず、`state` を渡さないので、関数の側で正しいエラーのリダイレクトも作れない。
- **案 B**：`redirect_uri` が決まった後の位置では、`error=access_denied` と `state` を付けて、クライアントへリダイレクトする。断られたことはクライアントに伝わるが、`/authorize` では任意の応答を返せなくなる。

## 確かめ方

`packages/cli/src/__tests__/steps-runtime.test.ts` で、`/authorize` の `validate-request` の直後に関数を差し込んだ Hono の OP を生成し、リクエストを送ります。
関数が 403 を返すと、403 と関数のボディがそのまま返り、何も返さないと、応答が 302 になることを確かめています。
テストは 302 の行き先を比べていません。
4 つのフレームワークで生成した OP を手元で起動し、同じ 403 が返ることと、302 の行き先がログイン画面であることを確かめました。
OIDF Conformance Suite は、差し込んだ関数を検査しません。

## 合意

- 2026-12-24：会話で個別に「案 A」で合意した。/authorize に差し込んだ関数の応答をそのままブラウザに返す案 A と、クライアントへのエラーのリダイレクトに変える案 B を並べて尋ね、クライアント認証より前の位置の質問と合わせて「どちらも推奨の案で進めて」と答えた。推奨は案 A だった。

## 経緯

- この記録を、実装の前に書き、案 A で実装しました。
- 実装の後のレビューで、根拠に `access_denied` の定義と `prompt=none` の条文を書き足しました。振る舞いは変えていません。
- 2026-12-24 の会話で、`prompt=none` のリクエストで関数がログインの画面を返すと仕様に反することと、`access_denied` の定義からは案 B が仕様に近いとも読めることを伝え、案 A のままでよいかを尋ねました。「A のままでよく、利用者が独自にカスタマイズした後の動作までは担保しない」という答えだったので、振る舞いは変えていません。
- 同じ日の会話で、応答を返すのはフラグを付けた関数だけにすることになりました。フラグを付けた関数の応答の返し方は変えていません。画面のエンドポイントに差し込んだ関数の応答も、この案 A と同じに、そのままブラウザに返します。
