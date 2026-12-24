## ClientKeyResolver.findClientKeys

クライアントが `purpose` 用に登録した公開鍵を返す。

## createClientKeyResolver

`lookup` で鍵を取得するリゾルバを作って返す。

`lookup` は、クライアント ID を受け取り、そのクライアントの用途ごとの JWK Set（{@link ClientKeysByPurpose}）を返す関数である。
設定ファイルや環境変数に書いたクライアントの鍵のように、鍵をまとめて持つ保存先に使う。

返す {@link ClientKeyResolver} の `findClientKeys()` は、呼ばれるたびに `lookup` を呼び、指定された用途の鍵の配列を複製して返す。
`lookup` が `undefined` を返したとき、またはその用途の鍵がないときは、`keys` が空の JWK Set を返す。
そのため、`lookup` が返す値を変えれば、次の呼び出しから新しい鍵が使われる。
