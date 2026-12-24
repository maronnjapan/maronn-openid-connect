## sessionResponseExtrasOf

成功の認可レスポンスに機能が足すパラメーターと Cookie を返す。

有効な機能の `session.authorizationResponse` を、機能の順に呼ぶ（`authorizationResponseExtrasOf()`）。
セッション ID がないとき（`sessionId` を返さない `sessionResolver` に差し替えたときなど）は、機能を呼ばず、空のパラメーターと空の配列を返す。

@spec OpenID Connect Session Management 1.0 §2
