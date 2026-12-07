---
'@maronn-openid-connect/cli': minor
---

機能の設定（`features/<id>/config.ts` の `cibaConfig`、`deviceAuthorizationConfig`、`dynamicClientRegistrationConfig`、`idJagConfig`、`jarmConfig`、`parConfig`、`rpInitiatedLogoutConfig`、`tokenExchangeConfig`）と、秘密を設定しないときの DPoP の nonce の鍵（`features/dpop/nonce.ts`）を、Hono、Express、Fastify と Next.js のどの生成コードでも、名前ごとに `globalThis` に置く（`__oidcParConfig` など）。フレームワークがモジュールを二度以上読み込んでも（Next.js のモジュール層、開発サーバーの読み込み直し）、どのモジュールも同じ設定と鍵を使うので、アプリが起動するところで書き換えた設定がどのリクエストにも届く。設定の説明も、両方の生成コードで同じ文にそろえる。

- Next.js の生成コードから `_oidc-provider/shared.ts`（`shared()`）が無くなる。`--force` で生成し直しても、前に生成した `shared.ts` は消えずに残るので、使っていなければ消す。生成した後のコードで `shared()` を使っていたら、`globalThis` に置く形（`features/par/config.ts` など）に書き換える。
- 生成されたままの設定の値は、各ファイルで `globalThis` に置くオブジェクト（`parConfigDefaults` など。`dynamicClientRegistrationConfig` は `??=` の右に書いたオブジェクト）にある。値を変えるときは、今までどおりそのファイルを直すか、アプリが起動するところで設定のオブジェクトを書き換える。
