# 実装のコードのコメントを、コードの外の comments.json に移す

実装のコードからコメントを消し、地図と関数カタログが読む言葉だけを、リポジトリの直下の `comments.json` に移した。
実装のコードには、コメントを基本的に書かないことにするためである。
地図が表示に使う言葉は消せないので、コードには `// [^ID]` という目印の行だけを置き、地図のビルドが、目印の行をその ID の言葉に置き換えてからコードを読むようにした。

- `comments.json` は 1 つの配列で、コメント 1 つが要素 1 つになる。要素は、ID（`id`）と、言語ごとの言葉（日本語は `ja`、英語は `en`）を持つ。日本語と英語を切り替えられるようにするためである。
- 関数、インターフェースのメンバー、エンドポイントの説明は、宣言の場所を ID にした要素（`ルート:ファイル#名前`）にある。文の説明は、目印と同じ ID の要素にある。言葉は書き換えていない。
- 地図と関数カタログは、言葉を 1 つの言語で読む。既定は日本語で、ビルドの環境変数 `COMMENTS_LANG` に `en` を渡すと英語で読む。読む言語の言葉が無い要素は、書いてある言語の言葉で読む。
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

`comments.json` の要素の ID は、コードの宣言と目印に合わせる。
関数や文を消すときと、関数の名前やファイルの場所を変えるときは、`comments.json` も一緒に直す。
合っていないと、`pnpm run lint`（`.github/scripts/lint-comments.mjs`）が落ちる。

いま英語の言葉があるのは、1,934 個の要素のうち 50 個である。
`COMMENTS_LANG=en` でビルドした地図では、残りの要素が日本語のまま出る。
英語の言葉が無い要素の ID は、`node .github/scripts/lint-comments.mjs --missing en` で一覧にできる。

CLI が生成するコードには、目印もコメントも入らない。
生成されるファイルの先頭にあった利用者向けの説明も無くなった。
`db/stores.ts` の先頭にあった、書き換えるときに保つ動きは、CLI の README とガイドに移した。
