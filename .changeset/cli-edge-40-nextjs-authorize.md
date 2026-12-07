---
'@maronn-openid-connect/cli': minor
---

Next.js の生成コードの認可エンドポイント（`app/authorize/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`authorize(deps, request, edge)` のブロックは、それらのパイプライン（`processAuthorizationRequest()`）と同じ marker を同じ順に並べ、`_oidc-provider/endpoints/authorize/steps/` と各機能の `steps/` のステップを呼ぶ。これらのステップと、`endpoints/authorize/outcome.ts`、`request.ts`、`response-type.ts`、implicit-flow と hybrid-flow の `response-type.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`GET` と `POST` は `provider.ts` の `dependencies()` で依存を受け取り、ステップが返す結果（`AuthorizationOutcome`）を `respond()` でレスポンスにする。`endpoint.ts` のステップの並びも、ステップの `meta` と同じ値を読み書きする形になる。署名鍵を読み込む `[load-signing-keys]` のブロックは無くなる。

- OP のセッションを探す値を足す関数 `customSessionRequestInputOf` と、それを持つ `edge`（新しいファイル `_oidc-provider/edge.ts` の `ProviderEdge`）が `provider.ts` に入る。`declare module` で `SessionRequestInput`（`_oidc-provider/session.ts`）に項目を足したら、この関数でその値を返し、`resolvers.ts` の `sessionResolver` で読む。項目を足すと、この関数がその値を返すまで型検査で落ちる。生成したままでは空のオブジェクトを返すので、`sessionResolver` が受け取る値は今までどおり `Cookie` ヘッダーの値（`cookie`）だけである。
- `customSessionRequestInputOf` は、`prompt=none` のブロックと SSO のブロックがそれぞれ呼ぶので、`prompt=none` でないリクエストでは 2 回呼ばれる。リクエストから値を取り出して返すだけにし、ボディを読まず、例外を投げない。投げると、クライアントへのエラーレスポンスではなく、OP 上の 500 の `server_error` で応答する。
- 認可エンドポイントは、OP のセッションと同意のリゾルバ、トランザクションと認可コードのストアを、`provider.ts` の `resolvers` と `stores` からではなく、依存から読む。`provider.ts` の依存でこれらを差し替えていれば、`/authorize` もそれを使う。同意のリゾルバの `recordGrant` は無くてもよく、無ければグラントを記録せずに応答する。
- 機能が `authorize.responseTypes` に足すものが、`response_type` の名前から、その応答を作るハンドラ（`_oidc-provider/endpoints/authorize/response-type.ts` の `AuthorizationResponseTypeHandler`）に変わる。`prompt=none` と同意済みの SSO で認可コードを発行するステップは、ハンドラのある `response_type` ならハンドラの結果を返す。implicit-flow と hybrid-flow は、`features/<id>/response-type.ts` のハンドラを登録する。
- 各機能の `authorize.ts`（dpop、form-post-response-mode、hybrid-flow、implicit-flow、jarm、par、request-object）と、`http.ts` の `isFormUrlEncoded()`、`uniqueParams()` は無くなる。

応答は、次の点で変わる。

- 署名鍵を読み込めないときは、どの `POST` にも 503 の `server_error` で応答する（依存を受け取ってからリクエストを読むため）。これまでは、`Content-Type` が違うリクエストには 400 で、ボディを読めないリクエストには Next.js が既定で返す 500 で応答していた。`POST` のボディは `Content-Type` を確かめる前に読むが、それによる応答の違いは無い。
- ボディを読めないフォームの `POST` には、Next.js が既定で返す 500 ではなく、500 の JSON（`{"error":"server_error"}`）で応答する。
- レスポンスモードを指定しないリクエストが空の `state`（`state=`）を送ったとき、認可レスポンスに `state` を付けない。値の無いパラメータは送られなかったものとして扱う（RFC 6749 §3.1）。同意画面からの認可レスポンス、フラグメントのレスポンスモード、Hono などの生成コードと同じ扱いになる。
- インプリシットフローとハイブリッドフローのトークンは、リクエストの初めに読み込んだ署名鍵で署名する。発行の前に署名鍵を読み込み直さないので、そこで読み込みに失敗して 500 で応答することは無くなる。

生成した後で `authorize/route.ts`、消えたファイル、`features/feature.ts` を変えていたら、同じ変更を対応するステップに移す。独自の機能で `authorize.responseTypes` に `response_type` の名前を足している場合は、その名前（`names`）と応答を作る関数（`respond(deps, input)`）を持つハンドラに書き換える。
