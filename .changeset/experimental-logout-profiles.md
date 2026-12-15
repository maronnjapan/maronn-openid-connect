---
'@maronn-openid-connect/experimental': patch
---

RP-Initiated Logout は、CLI が実装を `features/rp-initiated-logout/`（Next.js は `_oidc-provider/features/rp-initiated-logout/`）に生成します。`parseEndSessionRequest()` と `extractIdTokenHintAudience()` は `end-session-request.ts` に、`decideLogoutFlow()` は `decision.ts` に、`resolvePostLogoutRedirect()` は `redirect.ts` に、名前と振る舞いを変えずに生成されます。

旧版の `@maronn-openid-connect/experimental` で提供していた `/rp-initiated-logout` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。
