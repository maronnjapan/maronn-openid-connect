---
'@maronn-openid-connect/cli': patch
---

`--flow` で読むフロー文書の検査が、生成したパイプラインで実行されなくなる並びと、DPoP（RFC 9449）の検査を飛ばす並びを拒否するようになった。どちらも、Hono、Express、Fastify の生成物で、ステップの並びを変えた文書から生成するときの話である。

- 応答するステップ（`kind` が `respond` のステップ。`respond` や `/authorize` の `continue-to-login`）より後にステップを置いた文書を、`endpoint "<エンドポイント>": step "<ステップ>" must come before step "<応答するステップ>", which answers the request` のエラーで拒否し、何も書き込まない。これまでは受け付け、そのステップのブロックをパイプラインの `return` の後に置いたため、そのステップは実行されなかった。たとえば `/revoke` の `revoke-token` を `respond` の後に置いた文書から生成した OP は、トークンを失効させずに 200 で応答するものになっていた。失敗の応答を返すステップ（`respond-error`）と、ほかのステップが呼ぶステップ（`/authorize` の `issue-authorization-code`）は、どこに置いても実行されるかどうかが変わらないので、この検査の対象にしない。
- `dpop` を有効にした文書では、UserInfo エンドポイントの `verify-dpop-access-token` を `resolve-claims` より前に、トークンエンドポイントの `verify-dpop-proof` を `dispatch-id-jag-issuance`（`id-jag`）より前に置くことを求める。これまでは、`verify-dpop-access-token` を `respond` の後に置いた文書を受け付け、そこから生成した OP は、DPoP の鍵に束縛したアクセストークンを Bearer として提示されても、別の鍵の DPoP proof と一緒に提示されても受け付けるものになっていた（RFC 9449 §7.1 / §7.2 の MUST に反する）。`dispatch-id-jag-issuance` を `verify-dpop-proof` より前に置いた文書も受け付け、そこから生成した OP は、ID-JAG を求めるトークン交換の `DPoP` ヘッダーを検査せず、`dpop_bound_access_tokens` を登録したクライアントが `DPoP` ヘッダーを付けずに求めても ID-JAG を発行するものになっていた（RFC 9449 §5 / §5.2 の MUST に反する）。ほかの機能のグラントのステップは、`verify-dpop-proof` が決める束縛（`tokenBinding`）を読むので、これまでもその後に置くことを求めていた。
- 生成コードの変更は、`--enable dpop` の Hono、Express、Fastify の生成物の `features/dpop/steps/verify-dpop-access-token.ts` の `meta` に `before: ['resolve-claims']` が、`features/dpop/steps/verify-dpop-proof.ts` の `meta` の `before` に `'dispatch-id-jag-issuance'` が加わることだけである。生成した OP の動きは変わらない。`dpop` を有効にしない生成物と Next.js の生成物には、この変更は入らない。
- `maronn-oidc --help` と CLI の README のフロー文書の説明に、応答するステップより後にステップを置けないことを足した。

`maronn-oidc graph --format json` が書いたままの文書と、コマンドラインの機能フラグだけで生成するときは、これまでと同じ出力になる。応答するステップより後にステップを置いた文書を使っていた場合は、そのステップを応答するステップより前に移す。Next.js の生成物は、ステップの並びを変えた文書をもともと受け付けないので、生成できる文書は変わらない。
