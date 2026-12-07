---
'@maronn-openid-connect/cli': minor
---

Express と Fastify の生成コードの `web-router.ts` から、プロバイダが使わない Hono 互換のメソッドを消す。`WebContext` の `text()`、`html()`、`redirect()` と、`WebRequest` の `text()` が無くなる。プロバイダの応答は `endpoints/handler.ts` の `sendResponse()` が `c.json()`、`c.body()`、`c.header()` で作るので、生成コードの振る舞いは変わらない。生成した後のコードでこれらを呼んでいたら、応答は `c.header()` で `Content-Type` や `Location` を置いてから `c.body()` で作り、本文は `c.req.raw.text()` で読む。
