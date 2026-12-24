# CLI で、ステップの間に利用者の関数を差し込めるようにする

CLI が生成する `steps.config.ts` に関数を書くと、その呼び出しが生成コードの pipeline に入る。
差し込める位置を増やすために、アプリの側で要る変更だけをここに書く。

## discovery <!-- hono:oidc-provider/endpoints/discovery/pipeline.ts#discovery -->

`steps.config.ts` の関数は Promise を返せるので、差し込んだ関数を待てるように非同期にした。
メタデータの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## authorizationServerMetadata <!-- hono:oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#authorizationServerMetadata -->

`steps.config.ts` の関数は Promise を返せるので、差し込んだ関数を待てるように非同期にした。
メタデータの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## discovery <!-- nextjs:app/_oidc-provider/endpoints/discovery/pipeline.ts#discovery -->

`steps.config.ts` の関数は Promise を返せるので、差し込んだ関数を待てるように非同期にした。
メタデータの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## authorizationServerMetadata <!-- nextjs:app/_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#authorizationServerMetadata -->

`steps.config.ts` の関数は Promise を返せるので、差し込んだ関数を待てるように非同期にした。
メタデータの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## respond <!-- hono:oidc-provider/endpoints/authorize/page.ts#respond -->

`/authorize` の pipeline は `EndpointResponse` ではなく `AuthorizationOutcome` を返すので、差し込んだ関数の応答をそのまま返せるように、種類 `response` を足した。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## handleDiscoveryRequest <!-- hono:oidc-provider/endpoints/discovery/pipeline.ts#handleDiscoveryRequest -->

`discovery()` を非同期にしたので、結果を待ってから応答にする。

## handleAuthorizationServerMetadataRequest <!-- hono:oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#handleAuthorizationServerMetadataRequest -->

`authorizationServerMetadata()` を非同期にしたので、結果を待ってから応答にする。

## respond <!-- nextjs:app/_oidc-provider/endpoints/authorize/pages.ts#respond -->

`/authorize` の pipeline は `EndpointResponse` ではなく `AuthorizationOutcome` を返すので、差し込んだ関数の応答をそのまま返せるように、種類 `response` を足した。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## handleDiscoveryRequest <!-- nextjs:app/_oidc-provider/endpoints/discovery/pipeline.ts#handleDiscoveryRequest -->

`discovery()` を非同期にしたので、結果を待ってから応答にする。

## handleAuthorizationServerMetadataRequest <!-- nextjs:app/_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#handleAuthorizationServerMetadataRequest -->

`authorizationServerMetadata()` を非同期にしたので、結果を待ってから応答にする。
