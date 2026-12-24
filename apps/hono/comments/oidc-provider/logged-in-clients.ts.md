## recordLoggedInClient

ブラウザのセッションに、グラントを渡したクライアントを記録する。

機能のどれかがブラウザのセッションをクライアントに示すとき（`identifiesSessionsOf(features)`）だけ記録する。
セッション ID がないとき（`sessionResolver` を差し替え、`sessionId` を返さないときなど）も記録しない。
記録したクライアントには、ログアウトのエンドポイントがセッションを終えたときに、機能がログアウトを知らせる。

@spec OIDC Back-Channel Logout 1.0 §2.3
@spec OIDC Front-Channel Logout 1.0 §3

## idTokenSidOf

ID トークンに入れる `sid` を返す。

機能のどれかがブラウザのセッションをクライアントに示すとき（`identifiesSessionsOf(features)`）だけ、セッション ID から計算した値（`sessionIdClaimOf()`）を返す。
それ以外のときは `undefined` を返す。
セッション ID がないとき（`offline_access` のリフレッシュトークン、`sessionId` を返さない `sessionResolver` など）も `undefined` を返す。
トークンエンドポイント、認可エンドポイント、同意のエンドポイントの ID トークンは、どれもこの値を入れるので、同じセッションの ID トークンの `sid` は揃う。

@spec OIDC Front-Channel Logout 1.0 §3
@spec OIDC Back-Channel Logout 1.0 §2.1
