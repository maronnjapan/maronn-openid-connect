---
'@maronn-openid-connect/cli': minor
---

機能の `config.ts` から、フレームワークの縁にしかない部分を同じディレクトリの `feature.ts` へ移し、`features/<id>/config.ts`（Next.js は `_oidc-provider/features/<id>/config.ts`）を、Hono、Express、Fastify と Next.js のどの生成コードでも同じ内容にする。

- Hono、Express、Fastify の生成コードで、`createApp()` / `applyOidc()` のオプション（`OidcProviderOptions`）を足す `declare module '../../app.js'` が、`config.ts` から `feature.ts` へ移る（ciba の `cibaUserResolver`、dpop の `dpopNonceSecret`、dynamic-client-registration の `dynamicClientRegistration`、google-login の `googleIdTokenVerifier` と `googleAccountResolver`）。オプションの名前、型と使い方は変わらない。
- 動的クライアント登録の `config.ts` の関数を、両方の生成コードでそろえる。設定に別の値を重ねた新しい設定を返す関数は `mergeDynamicClientRegistrationConfig(base, additions)` になり、`extendDynamicClientRegistrationConfig(additions)` は、Next.js と同じく、プロセスに 1 つの設定 `dynamicClientRegistrationConfig` をその場で書き換える関数になる。Hono、Express、Fastify の生成した後のコードで `extendDynamicClientRegistrationConfig(base, additions)` を呼んでいたら、`mergeDynamicClientRegistrationConfig(base, additions)` に書き換える。
- Next.js の生成コードで、`GOOGLE_CLIENT_ID` と `GOOGLE_HOSTED_DOMAIN` を読む `readGoogleLoginConfig()` が、`features/google-login/config.ts` から `feature.ts` へ移る。生成した後のコードで `config.ts` から import していたら、`feature.ts` から import する。
- DPoP の nonce の秘密の説明を、ステップに渡す依存 `dpopNonceSecret`（`features/dpop/dependencies.ts`）にまとめる。秘密の渡し方（Hono、Express、Fastify は `dpopNonceSecret` オプション、Next.js は環境変数 `OIDC_DPOP_NONCE_SECRET`）は変わらない。
