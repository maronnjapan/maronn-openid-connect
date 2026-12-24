## toResponse

レスポンスの記述を、フレームワークのファイルが送る値にして返す。

ヘッダーには `responseHeaders`（途中のステップが決めたもの。`DPoP-Nonce` など）と `response.headers` を入れ、同じ名前なら `response.headers` の値にする。
`response.headers` の `Set-Cookie` は、OP の Cookie と同じ `cookies` に入れる。`headers` に残すと、Hono のアプリが付けた Cookie が消える。
ボディは、`text` があればそのまま、なければ `body` を JSON（`application/json`）にし、どちらもなければ `null` にする。
