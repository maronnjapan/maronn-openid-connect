---
'@maronn-openid-connect/cli': minor
---

Next.js の生成コードの認可エンドポイント（`app/authorize/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`authorize(deps, request, edge)` のブロックは、それらのパイプライン（`processAuthorizationRequest()`）と同じ marker を同じ順に並べ、`_oidc-provider/endpoints/authorize/steps/` と各機能の `steps/` のステップを呼ぶ。これらのステップと、`endpoints/authorize/outcome.ts`、`request.ts`、`response-type.ts`、implicit-flow と hybrid-flow の `response-type.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`GET` と `POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す結果（`AuthorizationOutcome`）を `respond()` でレスポンスにする。`endpoint.ts` のステップの並びも、ステップの `meta` と同じ値を読み書きする形になる。署名鍵を読み込む `[load-signing-keys]` のブロックは無くなる。

- OP のセッションを探す値を足す関数 `customSessionRequestInputOf` と、それを持つ `edge`（新しいファイル `_oidc-provider/edge.ts` の `ProviderEdge`）が `provider.ts` に入る。`declare module` で `SessionRequestInput`（`_oidc-provider/session.ts`）に項目を足したら、この関数でその値を返し、`resolvers.ts` の `sessionResolver` で読む。項目を足すと、この関数がその値を返すまで型検査で落ちる。生成したままでは空のオブジェクトを返すので、`sessionResolver` が受け取る値は今までどおり `Cookie` ヘッダーの値（`cookie`）だけである。
- 機能が `authorize.responseTypes` に足すものが、`response_type` の名前から、その応答を作るハンドラ（`_oidc-provider/endpoints/authorize/response-type.ts` の `AuthorizationResponseTypeHandler`）に変わる。`prompt=none` と同意済みの SSO で認可コードを発行するステップは、ハンドラのある `response_type` ならハンドラの結果を返す。implicit-flow と hybrid-flow は、`features/<id>/response-type.ts` のハンドラを登録する。
- 各機能の `authorize.ts`（dpop、form-post-response-mode、hybrid-flow、implicit-flow、jarm、par、request-object）と、`http.ts` の `isFormUrlEncoded()`、`uniqueParams()` は無くなる。

署名鍵を読み込めないときは、`POST` の `Content-Type` が違うリクエストにも、400 ではなく 503 の `server_error` で応答する（依存を受け取ってからリクエストを読むため）。`POST` のボディは、`Content-Type` を確かめる前に読む。応答は変わらない。

生成した後で `authorize/route.ts`、消えたファイル、`features/feature.ts` を変えていたら、同じ変更を対応するステップに移す。独自の機能で `authorize.responseTypes` に `response_type` の名前を足している場合は、その名前（`names`）と応答を作る関数（`respond(deps, input)`）を持つハンドラに書き換える。
