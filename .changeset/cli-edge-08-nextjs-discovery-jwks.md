---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードのディスカバリー（`.well-known/openid-configuration/route.ts`）と JWKS（`.well-known/jwks.json/route.ts`）の Route Handler が、Hono、Express、Fastify の生成コードと同じステップの関数で応答する。ステップの関数は `_oidc-provider/endpoints/discovery/steps/` と `_oidc-provider/endpoints/jwks/steps/` に、Hono などの生成コードの `endpoints/<エンドポイント>/steps/` と同じ内容で置く（import の拡張子だけが違う）。ステップの説明を書く `step()` は `_oidc-provider/endpoints/step.ts` にある。Route Handler は `dependencies()` で依存を受け取り、ステップが返す応答の記述を `toResponse()` でレスポンスにする。marker と step id は Hono などと同じ並び（ディスカバリーは `collect-signing-algorithms`、`build-metadata`、`respond`、JWKS は `collect-public-keys`、`export-jwks`、`respond`）になり、ディスカバリーの `[load-signing-keys]` のブロックはなくなる。JWKS の Route Handler にも、ステップを並べた `endpoint.ts` を置く。

認可リクエストの検証、動的クライアント登録のメタデータの検証、ディスカバリーは、どの生成コードでも、OP が応答する `response_type` の一覧を `features/feature.ts`（Next.js では `_oidc-provider/features/feature.ts`）の `supportedResponseTypesOf(features)` から得る。Hono、Express、Fastify の生成コードの `endpoints/authorize/response-type.ts` の `supportedResponseTypes()` は、これに置き換わる。自分で書いたコードが `supportedResponseTypes()` を呼んでいたら、`supportedResponseTypesOf(features)` を呼ぶ。

ディスカバリーと JWKS の応答は変わらない。ただし Next.js の JWKS で鍵を JWK に書き出せないときは、処理されない例外の代わりに、Hono などと同じ 500 の `server_error` の JSON で応答する。
