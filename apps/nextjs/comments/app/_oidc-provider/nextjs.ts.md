## routeHandlers

エンドポイントのルートから、`route.ts` が export する Next.js のルートハンドラを作って返す。

作るのは、ルートが受け付ける HTTP メソッドごとの関数と、`cors` のあるルートではプリフライトに応答する `OPTIONS` である。
どの関数も、リクエストを OP が受け取る値にして `handleRequest()` に渡し、返った値を `Response` にして返す。
export していない HTTP メソッドには、Next.js が 405 で応答する。

## pageComponent

OP の画面から、`page.tsx` が default export する Next.js のページを作って返す。

ページは、ヘッダーとクエリを OP が受け取る値にして `handlePage()` に渡し、返った画面を描画する。
応答が 404 なら `notFound()` を呼び、同じディレクトリの `not-found.tsx` を 404 で表示させる。
応答が 307 なら `redirect()` を呼ぶ。

## toProviderRequest

ルートハンドラのリクエストを、OP が受け取る値に変換して返す。

## toPageRequest

ページが受け取るヘッダーとクエリを、OP が受け取る値に変換して返す。

クエリに同じ名前が複数あれば、そのすべてを入れる。

## toNextResponse

OP の応答を、ルートハンドラが返す `Response` に変換して返す。
