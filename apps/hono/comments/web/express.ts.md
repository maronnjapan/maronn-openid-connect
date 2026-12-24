## applyOidc

既存の Express のアプリに OP を組み込む。

OP の各パスを、すべての HTTP メソッドを受け付けるルートとして登録する。
受け付けない HTTP メソッドへの 405 とプリフライトへの応答は OP が返すので、ここではメソッドを選ばない。
処理の途中で投げられたエラーは `next()` に渡す。

## toProviderRequest

Express のリクエストを、OP が受け取る値に変換して返す。

ボディは OP がストリームから読む。
アプリのミドルウェア（`express.urlencoded()` など）が先に読んでいればもう読めないので、空のボディとして扱わずにエラーを投げる。

## sendResponse

OP の応答を、Express のレスポンスに書き込んで送る。

`res.send()` は、`Content-Type` に `charset` を足し、`ETag` を付けるので使わない。
