---
'@maronn-openid-connect/cli': minor
---

既定で有効な機能 `oauth-authorization-server-metadata` を追加した。
生成した OP が、RFC 8414 の認可サーバーのメタデータを `GET /.well-known/oauth-authorization-server` で返す。

- 返す文書は、`/.well-known/openid-configuration` と同じステップで組み立てたもので、要素が 0 の配列の項目だけを除く（RFC 8414 §3.2）。OIDC Discovery の項目も載せる（RFC 8414 §2 が許す）。応答は `openid-configuration` と同じく、200、`Cache-Control: public, max-age=3600`、CORS `*` である。
- パスは `openid-configuration` と同じくオリジンの直下である。パスを含む issuer に合わせたパスには置かない。
- 既定の生成物に `features/oauth-authorization-server-metadata/`（Next.js は `_oidc-provider/features/oauth-authorization-server-metadata/` と `app/(oauth-authorization-server-metadata)/.well-known/oauth-authorization-server/`）が加わる。`.maronn-openid-connect.json` の `features` に `"oauthAuthorizationServerMetadata": true` が加わる。
- 要らなければ `--disable oauth-authorization-server-metadata` で外せる。外した生成物は、これまでと同じである。
- 機能のルートの `cors` に `'public'` を指定できるようになった。ディスカバリーと JWKS と同じく、どのオリジンにも GET を許す。
