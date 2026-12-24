## AuthorizationResponseMode.respond

The authorization response that carries the parameters in this mode.

## restoreResponseMode

トランザクションのレスポンスモードを復元して返す。

トランザクションの `responseMode` にある名前に応答する機能を、有効な機能の中から探し、その機能に復元させる。
`responseMode` が無いトランザクション（パラメータをクエリに付ける通常の認可レスポンス）には `undefined` を返す。

@throws {Error} トランザクションが示すレスポンスモードに応答する機能が、有効な機能の中に無いとき。
  トランザクションが残っている間に設定を変えると起きる。
  認可エンドポイントでは、この例外は `server_error` の応答になる。

## plainQueryResponse

パラメータをクエリに付けた認可レスポンスを返す。

値のあるパラメータ（`undefined` と空文字列以外）をリダイレクト URI のクエリに設定し、`iss` も設定して、リダイレクトの認可レスポンスにする。
クライアントは `iss` で、レスポンスを作った発行者を確かめられる（RFC 9207 §2）。

@spec RFC 6749 §4.1.2
@spec RFC 6749 §4.1.2.1
@spec RFC 9207 §2
