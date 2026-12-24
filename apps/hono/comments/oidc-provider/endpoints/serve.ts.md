## ServeOptions.inputOf

Builds what the handler of the request takes. It runs only for a method
the path accepts, and returns undefined when the signing keys cannot be
used.

## serveRoute

ルートのパスに届いたリクエストに応答する。

次の順に処理する。
- CORS: `cors` のあるルートでは、プリフライト（`OPTIONS`）に 204 で応答し、ほかの応答にも CORS のヘッダーを付ける。
- HTTP メソッドの検査: パスで受け付けない HTTP メソッドには、`Allow` ヘッダーを付けて 405 で応答する。
  GET を受け付けるパスでは HEAD も受け付け、GET のハンドラーの応答からボディを除いて返す。
- 依存の組み立て: `inputOf()` を呼び、署名鍵を使えなければ 503 で応答する。
- ハンドラーの実行: そのメソッドのハンドラーの応答を返す。

ハンドラーと `inputOf()` が投げたエラーは、そのまま呼び出し側へ伝わる。

## answer

CORS のヘッダーを付ける前の応答を返す。

## handlerFor

HTTP メソッドのハンドラーを返し、パスで受け付けないメソッドなら `undefined` を返す。

GET を受け付けるパスでは、HEAD にも GET のハンドラーを返す。
汎用のサーバーは、GET を受け付けるところで HEAD も受け付けなければならず（RFC 9110 §9.1 の MUST）、HEAD の意味は GET と同じである（RFC 9110 §9.3.2）。

## signingKeysUnavailable

署名鍵を使えないときの 503 のエラーレスポンスを返す。

ボディは `server_error` のエラーの JSON である。
署名鍵を読み込めないとき（鍵のプロバイダの障害など）と、読み込んだ鍵の集合が OP の署名に使えないときに使う。
