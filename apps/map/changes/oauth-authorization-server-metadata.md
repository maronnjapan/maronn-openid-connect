# RFC 8414 の認可サーバーのメタデータを公開する

既定で有効な機能 `oauth-authorization-server-metadata` を足す。
`GET /.well-known/oauth-authorization-server` に、`/.well-known/openid-configuration` と同じステップで組み立てた文書を、同じ応答（200、`Cache-Control: public, max-age=3600`、CORS `*`）で返す。
違いは、要素が 0 の配列の項目を除くことだけである（RFC 8414 §3.2）。

RFC 8414 だけを読むクライアント（MCP のクライアントなど）が、OIDC Discovery を読まずに発行者とトークンエンドポイントを見つけられるようにするためである。
WAG（draft-02 §8）が `authorization_grant_profiles_supported` を載せる先として挙げる RFC 8414 のメタデータも、これで公開される。
パスは `openid-configuration` と同じくオリジンの直下に置き、パスを含む issuer に合わせたパスには置かない。生成するルートが、パスを含む issuer に対応していないためである。
決めたことと理由は、対応の台帳の `oauth-authorization-server-metadata` にある。

## createApp <!-- hono:oidc-provider/app.ts#createApp -->

機能が `cors: 'public'` で登録したルートに、ディスカバリーと JWKS と同じ公開の CORS（どのオリジンにも GET を許す）を適用するようにした。
これまで機能のルートが選べたのは `cors: 'protected'`（`corsOrigins` のオリジンだけを許す）か、CORS なしだけだった。
認可サーバーのメタデータは公開の文書なので、`corsOrigins` を設定した OP でも、ほかのオリジンのクライアントが読めなければならない。

`app.test.ts` に、`corsOrigins` を設定した OP で、`/.well-known/oauth-authorization-server` の GET とプリフライトが `Access-Control-Allow-Origin: *` を返すテストと、`cors: 'public'` のルートの一覧のテストを足した。

## authorizationServerMetadata <!-- hono:oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#authorizationServerMetadata -->

新しいエンドポイントの処理本体である。
ディスカバリーの 3 つのステップ（`collectAdvertisedSigningKeys`、`buildDiscoveryMetadata`、`respondDiscovery`）を同じ順に呼び、`respondDiscovery` の前に `omitEmptyArrays` を挟む。
ステップの関数はディスカバリーのものを使い回し、この機能の `steps/` のファイルは、それをこのエンドポイントの箱として説明する `meta` を持つだけである。
文書を別に組み立てると、機能を足すたびに 2 つの文書へ書く必要があるので、使い回した。

`pipeline.test.ts` が、200 と `Cache-Control`、ディスカバリーと同じ文書、設定の `issuer` をそのまま載せること、要素が 0 の配列を除くこと、GET 以外の 405 を確かめる。

## authorizationServerMetadata <!-- nextjs:app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts#authorizationServerMetadata -->

Hono の `authorizationServerMetadata` と同じブロックを、同じ順に置いた。

`route.test.ts` が、200 と `Cache-Control`、ディスカバリーと同じ文書、どのオリジンにも読ませる CORS を確かめる。

## GET <!-- nextjs:app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts#GET -->

新しい Route Handler である。
`openid-configuration` の `GET` と同じく、署名鍵を使えないときは 503 で応答し、どの応答にも `publicCors` の CORS のヘッダーを付ける。

`route.test.ts` が、200 の応答と CORS のヘッダーを確かめる。

## OPTIONS <!-- nextjs:app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts#OPTIONS -->

プリフライトに、`publicCors` のヘッダーを付けた 204 で応答する。

`route.test.ts` が、ほかのオリジンからのプリフライトに 204 と `Access-Control-Allow-Origin: *` を返すことを確かめる。

## omitEmptyArrays <!-- hono:oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/omit-empty-arrays.ts#omitEmptyArrays -->

新しいステップである。
メタデータから、値が要素 0 の配列である項目を除いた新しいオブジェクトを返す（RFC 8414 §3.2）。
機能が設定から作る配列（`request-object` の機能の `request_object_signing_alg_values_supported` など）は、設定によって要素が 0 になる。
`openid-configuration` の応答はこれまでどおりで、このステップを通さない。

`omit-empty-arrays.test.ts` が、要素 0 の配列を除くこと、`false` や空文字列を残すこと、渡したオブジェクトを変えないことを確かめる。

## omitEmptyArrays <!-- nextjs:app/_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/omit-empty-arrays.ts#omitEmptyArrays -->

Hono の `omitEmptyArrays` と同じ内容である（import の拡張子だけが違う）。

テストを変えない理由: Hono のツリーの同じ内容のファイルのテストが確かめる。Next.js では、`route.test.ts` が、この関数を通した文書を `GET /.well-known/oauth-authorization-server` で確かめる。
