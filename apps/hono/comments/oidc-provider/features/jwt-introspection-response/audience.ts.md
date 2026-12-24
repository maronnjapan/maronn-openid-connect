## restrictIntrospectionResponseToCaller

呼び出し元宛てでなければ `{ active: false }` を返す。

`active` が true のレスポンスは、認証済みの呼び出し元の `client_id`（`callerClientId`）が、トークンの発行先（`client_id` メンバー）か `aud` メンバー（文字列か配列）に一致するときだけ、そのまま返す。
どちらにも一致しなければ、`INACTIVE_INTROSPECTION_RESPONSE`（`{ active: false }`）を返す。
`active` が false のレスポンスは、常にそのまま返す。
受け取ったオブジェクトは変更しない。

一致しないときに `{ active: false }` だけを返すのは、制限で隠したレスポンスを、存在しないトークンのレスポンスと区別できないようにするためである（RFC 7662 §2.2 と同じ考え方）。
区別できると、呼び出し元は、ほかのクライアント宛てのトークンが有効であるかどうかを、レスポンスの違いから推測できる。

@spec RFC 9701 §5
@spec RFC 7662 §2.2
