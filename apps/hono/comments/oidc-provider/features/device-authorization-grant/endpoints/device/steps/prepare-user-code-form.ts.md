## prepareDeviceUserCodeForm

ユーザーコードの入力フォームを出す結果を返す。

`GET /device` の処理である。
`userCode` はクエリの `user_code`（request.ts の `deviceUserCodeQueryOf()`）で、入力欄にあらかじめ入れるために、そのまま結果に入れる。
フォームが送られるまで何も調べず、何も書き換えないので、`verification_uri_complete` を開くだけでは、コードは使われず、有効かどうかも分からない。

@spec RFC 8628 §3.3.1
