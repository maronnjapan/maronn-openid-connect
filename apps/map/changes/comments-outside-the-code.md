# 実装のコードのコメントを、コードの外のコメントのファイルに移す

実装のコードからコメントを消し、地図と関数カタログが読む言葉だけを、ソースファイルごとのコメントのファイル（`apps/hono/comments/<パス>.ts.md` など）に移した。
実装のコードには、コメントを基本的に書かないことにするためである。
地図が表示に使う言葉は消せないので、コードには `// [^1]` という目印の行だけを置き、地図のビルドが、目印の行をコメントのファイルの説明に置き換えてからコードを読むようにした。

- 関数、インターフェースのメンバー、エンドポイントの説明は、コメントのファイルの `## 名前` の節にある。文の説明は `[^1]: 説明` の行にある。言葉は書き換えていない。
- OP の振る舞いは変えていない。コメントを除いてコンパイルした JavaScript と型定義は、変更の前後で一致した。
- この PR の地図には、関数カタログの関数がすべて変更として出る。どの関数も、JSDoc を消したか、コメントを消すか目印に置き換えたかの変更である。それで、下の 3 つの関数のほかは、関数ごとの節を書いていない。

## defaultLogoutNotificationPage <!-- hono:oidc-provider/features/rp-initiated-logout/views.tsx#defaultLogoutNotificationPage -->

JSX の中のコメント（`{/* … */}`）を消した。
地図は JSX の式の変更として出すが、コンパイルした JavaScript は変わらない。

## renderConsentPage <!-- nextjs:app/_oidc-provider/endpoints/consent/pages.tsx#renderConsentPage -->

JSX の中のコメント（`{/* … */}`）を消した。
地図は JSX の式の変更として出すが、コンパイルした JavaScript は変わらない。

## renderLoginPage <!-- nextjs:app/_oidc-provider/endpoints/login/pages.tsx#renderLoginPage -->

JSX の中のコメント（`{/* … */}`）を消した。
地図は JSX の式の変更として出すが、コンパイルした JavaScript は変わらない。

## 気をつけること

コメントのファイルの節の名前と `[^1]` の番号は、コードの宣言と目印に合わせる。
関数や文を消すときと、関数の名前を変えるときは、コメントのファイルも一緒に直す。
合っていないと、`pnpm run lint`（`.github/scripts/lint-comments.mjs`）が落ちる。

CLI が生成するコードには、目印もコメントも入らない。
生成されるファイルの先頭にあった利用者向けの説明も無くなった。
`db/stores.ts` の先頭にあった、書き換えるときに保つ動きは、CLI の README とガイドに移した。
