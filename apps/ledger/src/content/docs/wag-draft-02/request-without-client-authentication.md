---
title: "クライアント認証のない WAG のトークンリクエスト"
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §5
  - RFC 7523 §3.1
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › parseWagDraft02Params › should return the assertion, scope and resource'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › parseWagDraft02Params › should leave out a scope and a resource that were not sent'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › parseWagDraft02Params › should reject a missing assertion with invalid_request for the platform'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should ignore a client_id that is not registered'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should reject wrong client credentials with invalid_client'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should reject a client_secret of a client that is not registered with invalid_client'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Client authentication › should accept valid client credentials and still name the Agent in the token'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenApp › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer an access token for the Agent to a request without client authentication'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenApp › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer 401 invalid_client to a Workload Authorization Grant sent with wrong client credentials'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenApp › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should still require client authentication for the other grants'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer an access token for the Agent to a request without client authentication'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer 401 invalid_client to a Workload Authorization Grant sent with credentials of an unknown client'
---

## したこと

WAG のトークンリクエストは、クライアント認証がなくても受け付けます。Agent ごとのクライアントの登録は要りません。リクエストに `client_id` だけがあっても、意味を持たせずに無視します。登録していない `client_id` でも拒否しません。

リクエストがクライアントの資格情報（`Authorization: Basic` ヘッダー、`client_secret`、`client_assertion`）を送ったときは、ほかのグラントと同じ手順で検証し、正しくなければ 401 の `invalid_client` で拒否します。検証を通ったクライアントは、発行するトークンには現れません。

そのために、WAG のブロックは、トークンエンドポイントのクライアント認証のステップより前に置きます。

## 根拠

> An Agent
> MAY make the token request without client authentication ([RFC7523],
> Section 3.1), and this specification attaches no meaning to
> client_id.  An Authorization Server MUST NOT require a client
> registration per Agent.
>
> — WAG draft-02 §5

> However, if client credentials are present in the request, the
> authorization server MUST validate them.
>
> — RFC 7523 §3.1

Agent ごとのクライアントの登録を求めてはならないことと、送られた資格情報を検証しなければならないことは、どちらも仕様が決めています。

## 確かめ方

apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
