---
'@maronn-openid-connect/core': patch
'@maronn-openid-connect/cli': patch
---

リクエストオブジェクト（`request`、`request_uri`）の中の `response_mode` で認可レスポンスを返すようにする。OIDC Core 1.0 §6.3.3 は、リクエストオブジェクトとクエリの両方にあるパラメータにはリクエストオブジェクトの値を使うと定めているが、`mergeRequestObjectParams()` が上書きするパラメータに `response_mode` が無く、クエリの値しか使っていなかった。0.14.0 の `form-post-response-mode` の変更履歴は「`response_mode` は Request Object の中にあっても読む」と書いていたが、そのとおりには動いていなかった。

- 検証できたリクエストオブジェクトに `response_mode` があれば、クエリの値より優先して使う。`form_post`、フラグメント（`implicit-flow`）、JARM の `query.jwt` と `jwt`（`--enable jarm`）のどれも同じである。
- リクエストオブジェクトを検証した後に見つけたエラー（`prompt=none` の `login_required`、`response_type` か `client_id` がクエリと違うときの `invalid_request` など）も、そのモードで返る。
- 検証できないリクエストオブジェクトのエラー（`invalid_request_object` など）は、これまでどおりリダイレクトせずに OP のエラー画面か JSON で返し、どのレスポンスモードも使わない。
- 生成コードは、レスポンスモードを決める関数（Hono、Express、Fastify の `resolveFormPostResponseContext()`、`resolveJarmResponseContext()`、`resolveFragmentResponseContext()`、Next.js の同じ名前の関数）の JSDoc だけが変わる。振る舞いは、生成物が使う `@maronn-openid-connect/core` を新しい版にすると変わる。

`response_mode` をリクエストオブジェクトに置かないクライアントへの応答は変わらない。リクエストオブジェクトに `response_mode` を置くクライアントへの応答は、クエリの値か response type の既定のモードから、リクエストオブジェクトの値のモードに変わる。
