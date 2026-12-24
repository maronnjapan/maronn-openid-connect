## transactionErrorOutcome

トランザクションのエラーを、画面に出すエラーに変える。

ステータスコードには、エラーの `httpStatusCode` を使う。
トランザクションが見つからないとき（すでに終わったものを含む）と期限切れのときは 400、`csrf_token` がトランザクションのものでないときは 403 になる。

このエラーは OP のエラーページに表示し、クライアントの `redirect_uri` へはリダイレクトしない。
トランザクションと `csrf_token` を確かめるまでは、誰のリクエストかを OP が判別できないためである。

@throws 受け取った `error` が `AuthTransactionError` でないときは、それをそのまま投げる。
