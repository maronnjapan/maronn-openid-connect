## prepareCibaDevice

保留中の一覧か、ログインフォームを出す結果を返す。

`GET /ciba` の処理である。
ストアは依存（`deps`）から、`Cookie` ヘッダーの値は `input`（`request.ts` の `cibaDeviceRequestOf()`）から受け取る。
`Cookie` ヘッダーが示す OP のセッションがストアにあれば、そのユーザー宛ての保留中のリクエストを `listPendingRequests()` で取得し、`pending_requests` の結果を返す。
セッションがなければ、ログイントランザクションを作ってストアに保存し、フォームに埋め込むトランザクション ID と CSRF トークン、バインディング Cookie を持つ `login` の結果を返す。
ログインフォームの送信（`POST /ciba/login`）には、このバインディング Cookie が必要である。
