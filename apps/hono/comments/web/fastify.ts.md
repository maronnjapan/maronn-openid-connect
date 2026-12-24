## applyOidc

既存の Fastify のアプリに OP を組み込む。

OP の各パスを、`METHODS` のどの HTTP メソッドでも受け付けるルートとして登録する。
受け付けない HTTP メソッドへの 405 とプリフライトへの応答は OP が返すので、ここではメソッドを選ばない。
処理の途中で投げられたエラーは、Fastify のエラーハンドラー（`setErrorHandler()`）へ伝わる。

ルートは専用のプラグインの中に登録し、そのプラグインでは、ボディをバイト列のまま渡すものだけをボディの解析に使う。
フォームと JSON のボディは、OP が自分で解析するからである。
インスタンスのほかのルートのボディの解析は変わらない。

## toProviderRequest

Fastify のリクエストを、OP が受け取る値に変換して返す。

ボディは、`applyOidc()` のプラグインがバイト列のまま受け取ったものである。

## sendResponse

OP の応答を、Fastify の `reply` に書き込んで送る。

ボディは `Buffer` にして渡す。
文字列のまま渡すと、Fastify が JSON の `Content-Type` に `charset` を足すからである。
ハンドラーが `reply` を返せるように `reply` を返す。返さないと、`onSend` フックが非同期のアプリで、Fastify が応答を二度送ろうとする。
ヘッダーの値は、`reply` に書き込む前に検査する。
ヘッダーに使えない値（登録された `redirect_uri` の ASCII でない文字など）を書き込んでから失敗すると、その値が `reply` に残り、アプリの `setErrorHandler()` の応答も送れなくなるからである。
