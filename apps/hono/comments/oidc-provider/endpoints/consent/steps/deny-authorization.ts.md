## denyAuthorizationRequest

トランザクションを削除し、`access_denied` を返す。

エンドユーザーが拒否したときに呼ぶ。
ストアからトランザクションと認証セッションを削除し、`error=access_denied` と `state` を含む認可レスポンスを返す。
認可レスポンスには、トランザクションの Cookie を消す `Set-Cookie` の値を付ける。

@spec OIDC Core 1.0 §3.1.2.6

[^1]: エラーも、認可リクエストが求めたレスポンスモードで返す。JARM ではエラーにも署名するので（JARM §2.1）、クライアントは、拒否したのが信頼している OP であることを検証できる。
