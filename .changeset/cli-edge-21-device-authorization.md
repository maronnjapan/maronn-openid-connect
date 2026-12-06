---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、デバイス認可エンドポイント（`--enable device-authorization-grant` の `/device_authorization`）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取り、応答の記述（`EndpointResponse`）を返す。`pipeline.ts` のブロックは名前付きの関数 `deviceAuthorization(deps, request)` に移り、ルートは `dependenciesOf(c)` と `c.req.raw` を渡して、返った記述を `sendResponse()` でレスポンスにする。

- リクエストの値は、マッパー（`features/device-authorization-grant/endpoints/device-authorization/request.ts` の `deviceAuthorizationRequestOf()`）が Web 標準の `Request` から取り出す。`parseDeviceAuthorizationRequest(input)` は同期の関数になる。
- `authenticateDeviceClient(deps, params, authorization)`、`validateDeviceAuthorizationRequest(deps, params, client)`、`issueDeviceCodes(deps, client, scope)`、`respondDeviceAuthorization(deps, record)` は、使う依存を受け取る。
- `respondDeviceAuthorization()` と `respondDeviceAuthorizationError(error)` は、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。`response.ts` の `noStore(response)` は、ヘッダーを設定する代わりに、記述にそのヘッダーを足して返す。`DeviceAuthorizationEndpointResponse` は `EndpointResponse` と同じ型になる。

デバイス認可エンドポイントは、ボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読む。デバイス認可エンドポイントの前で自分のミドルウェアがボディを読むと、ボディを読めないので 500 の `server_error` で応答する。そのときは、読んだボディを返すよう `deviceAuthorizationRequestOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。

`pipeline.ts` やデバイス認可のステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
