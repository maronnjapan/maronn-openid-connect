# RFC 8414 の認可サーバーのメタデータを公開する

既定で有効な機能 `oauth-authorization-server-metadata` を足す。
`GET /.well-known/oauth-authorization-server` に、`/.well-known/openid-configuration` と同じステップで組み立てた同じ文書を、同じ応答（200、`Cache-Control: public, max-age=3600`、CORS `*`）で返す。
あわせて、`openid-configuration` も、機能が加えた要素が 0 の配列の項目を除くようにした（OIDC Discovery 1.0 §4.2、RFC 8414 §3.2）。

RFC 8414 だけを読むクライアント（MCP のクライアントなど）が、OIDC Discovery を読まずに発行者とトークンエンドポイントを見つけられるようにするためである。
WAG（draft-02 §8）が `authorization_grant_profiles_supported` を載せる先として挙げる RFC 8414 のメタデータも、これで公開される。
パスは `openid-configuration` と同じくオリジンの直下に置く。
パスを含む issuer に合わせたパス（`/.well-known/oauth-authorization-server/tenant1`）には置かない。生成するルートは、パスを含む issuer に、ほかのエンドポイントでも対応していないためで、台帳のケースで人と合意した。
決めたことと理由は、対応の台帳の `oauth-authorization-server-metadata` にある。

## createApp <!-- hono:oidc-provider/app.ts#createApp -->

機能が `cors: 'public'` で登録したルートに、ディスカバリーと JWKS と同じ公開の CORS（どのオリジンにも GET を許す）を適用するようにした。
これまで機能のルートが選べたのは `cors: 'protected'`（`corsOrigins` のオリジンだけを許す）か、CORS なしだけだった。
認可サーバーのメタデータは公開の文書なので、`corsOrigins` を設定した OP でも、ほかのオリジンのクライアントが読めなければならない。

`app.test.ts` に、`corsOrigins` を設定した OP で、`/.well-known/oauth-authorization-server` の GET とプリフライトが `Access-Control-Allow-Origin: *` を返すテストと、`cors: 'public'` のルートの一覧のテストを足した。

## authorizationServerMetadata <!-- hono:oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#authorizationServerMetadata -->

新しいエンドポイントの処理本体である。
ディスカバリーの 3 つのステップ（`collectAdvertisedSigningKeys`、`buildDiscoveryMetadata`、`respondDiscovery`）を同じ順に呼ぶ。
ステップの関数はディスカバリーのものを使い回し、この機能の `steps/` のファイルは、それをこのエンドポイントの箱として説明する `meta` を持つだけである。
文書を別に組み立てると、機能を足すたびに 2 つの文書へ書く必要があるので、使い回した。

`pipeline.test.ts` が、200 と `Cache-Control`、ディスカバリーと同じ文書、設定の `issuer` を末尾の `/` も含めてそのまま載せること、要素が 0 の配列をディスカバリーと同じく除くこと、パスを含む issuer に合わせたパスには 404 を返すこと、GET 以外の 405 を確かめる。

テストを変えない理由: この関数を走らせるテストは、この PR で足した `pipeline.test.ts` である。ただ、CI のテストごとの到達の計測（MARONN_REACH）は、この関数を宣言の 25 行目ではなく 17 行目として記録するので、地図はそのテストをこの関数に結び付けられない。ディスカバリーの `discovery()` も、宣言の 19 行目ではなく 16 行目として記録され、同じように結び付かない。地図がこのエンドポイントに結び付けるほかのテスト（E2E と機能ファイルのシナリオ）は、`/.well-known/oauth-authorization-server` へリクエストを送らない。

## authorizationServerMetadata <!-- nextjs:app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts#authorizationServerMetadata -->

Hono の `authorizationServerMetadata` と同じブロックを、同じ順に置いた。

`route.test.ts` が、200 と `Cache-Control`、ディスカバリーと同じ文書、どのオリジンにも読ませる CORS を確かめる。

テストを変えない理由: この関数を走らせるテストは、この PR で足した `route.test.ts` である。ただ、CI のテストごとの到達の計測（MARONN_REACH）は、この関数を宣言の 43 行目ではなく 37 行目として記録するので、地図はそのテストをこの関数に結び付けられない。`route.test.ts` は、この関数を呼ぶ `GET` を直接呼ぶので、`GET` には結び付いている。

## GET <!-- nextjs:app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts#GET -->

新しい Route Handler である。
`openid-configuration` の `GET` と同じく、署名鍵を使えないときは 503 で応答し、どの応答にも `publicCors` の CORS のヘッダーを付ける。

`route.test.ts` が、200 の応答と CORS のヘッダーを確かめる。

## OPTIONS <!-- nextjs:app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/route.ts#OPTIONS -->

プリフライトに、`publicCors` のヘッダーを付けた 204 で応答する。

`route.test.ts` が、ほかのオリジンからのプリフライトに 204 と `Access-Control-Allow-Origin: *` を返すことを確かめる。

## buildDiscoveryMetadata <!-- hono:oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata -->

機能の項目を加えた後に、要素が 0 の配列の項目を除くようにした（OIDC Discovery 1.0 §4.2、RFC 8414 §3.2 の MUST）。
`buildProviderMetadata()` は自分で組み立てる項目でそうしていたが、機能が設定から作る配列（`request-object` の機能の `request_object_signing_alg_values_supported`）は、`requestObjectSigningAlgValuesSupported: []` と `allowUnsignedRequestObject: false` の設定で `[]` のまま `openid-configuration` に載っていた。
RFC 8414 のエンドポイントもこの関数を通るので、2 つのパスの文書は同じになる。

`build-metadata.test.ts` に、その設定で項目を除き、ほかの機能の項目（`request_parameter_supported`）は残すテストを足した。

## buildDiscoveryMetadata <!-- nextjs:app/_oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata -->

Hono の `buildDiscoveryMetadata` と同じ変更である（import の拡張子だけが違う）。

テストを変えない理由: Hono のツリーの同じ内容のファイルのテストが確かめる。Next.js では、`route.test.ts` が、この関数を通した文書を `GET /.well-known/oauth-authorization-server` と `openid-configuration` で比べて確かめる。
