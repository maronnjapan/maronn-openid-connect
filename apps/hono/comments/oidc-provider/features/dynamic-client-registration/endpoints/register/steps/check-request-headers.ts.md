## isJson

メディアタイプが `application/json` なら true を返す。

`Content-Type` の値の `;` より前の部分を小文字にして比べるので、`charset` などのパラメータが付いていても true を返す。
登録リクエストのボディは `application/json` でなければならない（RFC 7591 §3.1）。

@spec RFC 7591 §3.1

## checkRegistrationRequestHeaders

登録リクエストのメディアタイプと、`Content-Length` が宣言するボディの大きさを確かめる。

登録リクエストのボディは `application/json` でなければならない（RFC 7591 §3.1）。
`charset` などのパラメータは付いていてもよい。
メディアタイプを限ると、CORS のプリフライトなしで送れる別オリジンの `text/plain` のフォーム送信で、JSON の形をしたボディを作られることも防げる。

`Content-Length` が `maxRegistrationBodyBytes` より大きい値を宣言していれば拒否する。
ハンドラはこのステップの後でボディを読むので、ここで拒否したリクエストのボディは読まず、大きすぎるリクエストをメモリに読み込まずに済む。
ヘッダーの値は偽れるので、最終的な判定は、ボディそのものの UTF-8 のバイト数で次のステップ（`parseRegistrationRequest()`）が行う。

@spec RFC 7591 §3.1
@throws {RegistrationEndpointError} 400 の `invalid_client_metadata`: `Content-Type` が `application/json` でないとき、または `Content-Length` が上限を超えるとき
