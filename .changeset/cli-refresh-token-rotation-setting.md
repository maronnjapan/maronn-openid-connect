---
'@maronn-openid-connect/cli': minor
---

`refresh-token` 機能の生成コードに、リフレッシュトークンをローテーションするかを決める設定 `refreshTokenRotationEnabled` を加える。既定は `true` で、生成物の振る舞いはこれまでと変わらない。

- `true`（既定）: これまでどおり、`refresh_token` グラントのたびに新しいリフレッシュトークンを発行し、提示されたものを使用済みにする。使用済みのものが再び提示されたら、同じグラントのトークンを失効させて `invalid_grant` で拒否する（OAuth 2.1 §4.3.1 / RFC 9700 §4.14.2）。
- `false`: `refresh_token` グラントでは新しいリフレッシュトークンを発行せず、トークンレスポンスに `refresh_token` を入れない。提示されたリフレッシュトークンを使用済みにしないので、クライアントは同じものを使い続ける（RFC 6749 §6）。認可コードなど、ほかのグラントでの発行は変わらない。有効期限（`refreshTokenAbsoluteLifetime`）と、online refresh token のログインセッションへの束縛も変わらない。
- `false` にしても、送信者制約の無いパブリッククライアントへの発行は止めない（RFC 9700 §4.14.2 は、パブリッククライアントのリフレッシュトークンを、送信者制約かローテーションのどちらかで守ることを求めている）。どちらにするかは、生成した OP を使うプロジェクトが決める。
- 設定は、Hono（Express、Fastify を含む）は `createApp()` / `applyOidc()` に渡す `config` で、Next.js は `_oidc-provider/provider.ts` の `createProviderConfig()` に渡す値で変える。生成コードには、宣言を置く `features/refresh-token/config.ts`（Next.js は `_oidc-provider/features/refresh-token/config.ts`）が加わる。`[decide-refresh-token-issuance]` と `[revoke-rotated-refresh-token]` のステップ（Next.js は `decideRefreshTokenIssuance()` と `revokeRotatedRefreshToken()`）がこの設定を読む。

`refresh-token` を有効にしない生成物は変わらない。
