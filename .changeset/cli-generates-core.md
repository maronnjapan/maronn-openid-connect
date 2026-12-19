---
'@maronn-openid-connect/cli': minor
---

生成するコードに core を含めるようにした。`@maronn-openid-connect/core` は npm で配るのをやめ、npm にある 0.14.1 が最後の版になる。

- **生成物の `core/`**：`generate` が、core のソース（テスト以外のファイル）を、生成するコードの `core/`（Next.js は `_oidc-provider/core/`）に写す。生成したコードは、npm の `@maronn-openid-connect/core` の代わりに、`'../core/index.js'` のような相対パス（Next.js は拡張子の無い `'../core'`）で core を import する。core のファイルも、生成したコードの一部として読み、変えられる。
- **インストールの案内**：`generate` の最後に表示するコマンドから core を消した。Hono は `pnpm add hono`、Express は `pnpm add express hono && pnpm add -D @types/express`、Fastify は `pnpm add fastify hono`、Next.js は `pnpm add -D next react react-dom` を表示する。`--enable` した機能が npm のパッケージを使うときは、`pnpm add` にそのパッケージが足される。
- **以前の CLI で生成した OP**：npm の core 0.14.1 を import したまま動き続ける。core の新しい版は npm に出ない。新しい CLI で生成し直すと、`core/` が生成される。手で書いたコードの core の import を `core/` に向けてから、`package.json` から `@maronn-openid-connect/core` を外す。npm の core と生成物の `core/` が両方読み込まれると、片方の `TokenError` などのエラーを、もう片方の `instanceof` が認めない。
- **`maronn-oidc explain`**：core の関数は、これまでどおり `core client-auth.ts:368` のように示される。生成物の `core/client-auth.ts`（Next.js は `_oidc-provider/core/client-auth.ts`）の同じ行である。
