---
title: "クライアント認証のない WAG のトークンリクエスト"
description: クライアントの資格情報のない WAG のトークンリクエストを受け付け、資格情報を送ったリクエストはほかのグラントと同じ手順で検証すること。
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §5
  - RFC 7523 §3.1
focus: [dispatch, authenticate, dispatchAuth]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › parseWagDraft02Params › should return the assertion, scope and resource'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › parseWagDraft02Params › should leave out a scope and a resource that were not sent'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › parseWagDraft02Params › should reject a missing assertion with invalid_request for the platform'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should answer a request without client authentication with the access token of the Agent'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should ignore a client_id that is not registered'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should reject an assertion that matches no registration without asking for a client'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should leave a request with a Basic Authorization header to client authentication'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should leave a request with a client_secret to client authentication'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should leave a request with a client_assertion to client authentication'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-authenticated-wag-draft-02.test.ts › redeemAuthenticatedWagDraft02 › should answer the request of an authenticated client with the access token of the Agent'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-authenticated-wag-draft-02.test.ts › redeemAuthenticatedWagDraft02 › should reject an assertion that matches no registration'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenRoute › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer an access token for the Agent to a request without client authentication'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenRoute › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer 401 invalid_client to a Workload Authorization Grant sent with wrong client credentials'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenRoute › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer an access token for the Agent to a Workload Authorization Grant sent with valid client credentials'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenRoute › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_grant to a Workload Authorization Grant of an issuer that is not registered, sent with valid client credentials'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenRoute › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should still require client authentication for the other grants'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer an access token for the Agent to a request without client authentication'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer 401 invalid_client to a Workload Authorization Grant sent with credentials of an unknown client'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer 401 invalid_client to a Workload Authorization Grant sent with a wrong client secret'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer an access token for the Agent to a Workload Authorization Grant sent with valid client credentials'
prs: [304]
---

## このページを読む目的

WAG のトークンリクエストに、クライアント認証を求めるかを決めたページです。
[方針 1](../) が WAG のブロックをクライアント認証の前と後の 2 か所に置いたのは、このケースの振る舞いのためです。
資格情報のないリクエストと、資格情報を送ったリクエストのそれぞれに、OP が何をするかを残します。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- 資格情報のないリクエストを受け付け、`client_id` だけを送ったリクエストも、`client_id` を読まずに受け付けることでよいか。
- 資格情報を送ったリクエストは、ほかのグラントと同じ手順で検証し、正しくなければ 401 の `invalid_client` で拒否することでよいか。
- 仕様が決めていて選ぶ余地がない、という見立てでよいか。

## いま見ているところ

図の 2 つの WAG のブロックと、その間の「クライアントを認証する」です。
[方針 1](../) の「パイプラインに、2 つのブロックを足す」と、2 つのステップのコードから出てきた検討です。
1 つ目のブロックのステップ `redeemWagDraft02()` は、資格情報を送らないリクエストにだけ応答し、送ったリクエストは「クライアントを認証する」へ進めます。
2 つ目のブロックのステップ `redeemAuthenticatedWagDraft02()` は、認証を通ったリクエストの WAG を引き換えます。
同じ jwt-bearer のリクエストのうち、どれを WAG として処理するかは、[typ が oauth-wag+jwt でない jwt-bearer のアサーション](../jwt-bearer-routing/) で扱います。

## したこと

WAG のトークンリクエストは、クライアント認証がなくても受け付けます。Agent ごとのクライアントの登録は要りません。リクエストに `client_id` だけがあっても、意味を持たせずに無視します。登録していない `client_id` でも拒否しません。

リクエストがクライアントの資格情報（`Authorization: Basic` ヘッダー、`client_secret`、`client_assertion`）を送ったときは、ほかのグラントと同じ手順で検証し、正しくなければ 401 の `invalid_client` で拒否します。検証を通ったリクエストの WAG は、資格情報のないリクエストと同じように引き換えます。検証を通ったクライアントは、発行するトークンには現れません。クライアントが登録したグラントタイプも確かめません。

そのために、WAG のブロックを、トークンエンドポイントに二つ置きます。一つ目は、クライアント認証のステップより前にあり、資格情報を送らないリクエストに応答します。二つ目は、クライアント認証のステップのすぐ後にあり、資格情報を送って認証を通ったリクエストに応答します。資格情報の検証は、どのグラントでも、クライアント認証のステップだけが行います。

## 根拠

実装しているのは、WAG のトークンリクエストを、クライアント認証との関係でどう受けるかです。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
クライアント認証のないリクエストを受け付けなければならないかと、リクエストが資格情報を送ったときにそれをどう扱うかです。

**なぜこの条文を引くか**：まず、WAG のトークンリクエストにクライアント認証が要るかを確かめます。
WAG のトークンリクエストを定めるのは、draft-02 §5 です。

> An Agent
> MAY make the token request without client authentication ([RFC7523],
> Section 3.1), and this specification attaches no meaning to
> client_id.  An Authorization Server MUST NOT require a client
> registration per Agent.
>
> — WAG draft-02 §5

**この条文から決まること**：Agent は、クライアント認証なしでトークンリクエストを送ってよく、認可サーバーは Agent ごとのクライアントの登録を求めてはなりません（MUST NOT）。
資格情報のないリクエストを拒否すると、Agent ごとにクライアントを登録させることになるので、受け付けるしかありません。
`client_id` には意味がないので、送られても読みません。

**なぜこの条文を引くか**：次に、リクエストが資格情報を送ったときの扱いを確かめます。
§5 が参照する RFC 7523 §3.1 は、JWT を認可グラントとして使うときの処理を定め、クライアント認証との関係もそこに書いています。

> However, if client credentials are present in the request, the
> authorization server MUST validate them.
>
> — RFC 7523 §3.1

**この条文から決まること**：送られた資格情報は、検証しなければなりません（MUST）。
WAG のリクエストだからといって、送られた資格情報を読み飛ばすことはできません。
検証の手順は書かれていないので、ほかのグラントと同じ「クライアントを認証する」のステップに任せています。

引いた 2 つの条文を合わせて読むと、資格情報のないリクエストは受け付け、送られた資格情報は検証する、という振る舞いに決まります。
選ぶ余地は残りません。

## 確かめ方

apps/hono の二つのステップ（`redeemWagDraft02()`、`redeemAuthenticatedWagDraft02()`）のテストと、apps/hono と apps/nextjs のトークンエンドポイントのテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「トークンエンドポイントに、クライアント認証の前と後の WAG のブロックを置く」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
