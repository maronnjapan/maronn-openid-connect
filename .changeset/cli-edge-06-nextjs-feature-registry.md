---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードで、機能のフックの定義（`_oidc-provider/feature.ts`）を `_oidc-provider/features/feature.ts` に、有効な機能の一覧（`_oidc-provider/features.ts`）を `_oidc-provider/features/enabled.ts` に移す。Hono、Express、Fastify の生成コードの `features/feature.ts` と `features/enabled.ts` と同じ相対パスになり、どのフレームワークでも同じステップのファイルが同じ import で機能の一覧を読めるようにする。

ファイルの中身と OP の振る舞いは変わらない。生成した後で機能を手で外すときは、`_oidc-provider/features/enabled.ts` にあるその機能の import の行と一覧の行を消す。生成し直す前に `_oidc-provider/feature.ts` や `_oidc-provider/features.ts` に手を加えていたら、新しい場所のファイルへその変更を移し、古いファイルを消す。
