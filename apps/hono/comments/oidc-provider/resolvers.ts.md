## GrantAwareConsentResolver.recordGrant

クライアントへの同意にグラント ID を記録する。

## createStoreResolvers

ストアの上に core のリゾルバを作って返す。

返すのは、認可コード、アクセストークン、リフレッシュトークン、ユーザーのクレーム、セッション、同意の各リゾルバと、`revokeConsentAndTokens()` である。
どのエンドポイントも、core が定めた同じインターフェースを通してストアを読み書きする。

- 認可コードとリフレッシュトークンを失効させるとき（`revokeAuthorizationCode`、`revokeRefreshToken`）は、レコードを消さずに使用済みにする（`consume()`）。
- `revokeTokensByGrantId` は、そのグラントのアクセストークンとリフレッシュトークンをすべて失効させる。
- ブラウザのセッションは、`sessionResolver` がリクエストから取り出した `Cookie` ヘッダーの値（`SessionRequestInput.cookie`、session.ts）の `session_id` から読み、`authenticationSessionResolver` が保存したセッション ID から読む。
- 同意を取り消すとき（`revokeConsent` と `revokeConsentAndTokens()`）は、同意を消し、その同意に記録したグラントのトークンも失効させる。

[^1]: オンラインのリフレッシュトークンを結び付けたセッションを、セッション ID から読むリゾルバを作る。`sessionResolver` はブラウザのリクエストの Cookie からセッションを読むが、トークンエンドポイントへのリクエストにはエンドユーザーの Cookie が付かないので、保存したセッション ID から直接読むこのリゾルバが要る。終了したセッションには、必ず `null` を返すようにする。返し続けると、ログアウトしたあともオンラインのリフレッシュトークンが使えてしまう。

## revokeConsentAndTokens

同意を取り消し、その同意に記録したグラントのアクセストークンとリフレッシュトークンを失効させる。
