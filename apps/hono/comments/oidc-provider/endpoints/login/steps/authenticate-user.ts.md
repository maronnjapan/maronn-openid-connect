## authenticateEndUser

認証情報を確かめ、エンドユーザーの `sub` を返す。

リクエストのユーザーストアの `authenticate()` を呼ぶ。
認証情報が誤っていれば `undefined` を返す。
