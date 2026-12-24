## TransactionStorage.recordTokenIssued

トークンを発行したことをトランザクションに記録する。

## AuthorizationCodeStorage.set

認可コードを、発行した内容とともに保存する。

## AuthorizationCodeStorage.get

認可コードのレコードを返す。

## AuthorizationCodeStorage.consume

認可コードを使用済みにする。

## AccessTokenStorage.set

発行したアクセストークンを保存する。

## AccessTokenStorage.revokeByGrantId

グラントのアクセストークンをすべて失効させる。

## AccessTokenStorage.revoke

アクセストークンを一つ失効させる。

## RefreshTokenStorage.set

発行したリフレッシュトークンを保存する。

## RefreshTokenStorage.consume

リフレッシュトークンを使用済みにする。

## RefreshTokenStorage.revokeByGrantId

グラントのリフレッシュトークンをすべて失効させる。

## RefreshTokenStorage.revoke

リフレッシュトークンを一つ失効させる。

## AuthSessionStorage.set

トランザクションでログインしたユーザーを保存する。

## AuthSessionStorage.get

トランザクションでログインしたユーザーを返す。

## BrowserSessionStorage.set

セッション ID をキーに、OP のセッションを保存する。

## BrowserSessionStorage.get

セッション ID に対応する OP のセッションを返す。

## BrowserSessionStorage.addClient

セッションに、ログインしたクライアントを記録する。

## BrowserSessionStorage.listClients

セッションに記録したクライアントの ID を、重複なく返す。

## BrowserSessionStorage.delete

セッションと、そのセッションに記録したクライアントを削除する。

## ConsentStorage.hasConsent

要求したスコープがすべて同意済みなら true を返す。

## ConsentStorage.recordGrant

クライアントへの同意にグラント ID を記録する。

## ConsentStorage.revoke

同意を削除し、記録したグラント ID を返す。

## UserStorage.authenticate

ユーザー名とパスワードが合えば、クレームを返す。

## UserStorage.getClaims

サブジェクトのユーザーのクレームを返す。

## UserStorage.linkFederatedIdentity

外部アカウントのユーザーを探すか作り、クレームを返す。

## ClientAssertionJtiStorage.consume

`key` を `expiresAt`（Unix epoch 秒）まで覚え、初めての `key` なら `true`、覚えている `key` なら `false` を返す。

## PushedAuthorizationRequestStore.read

認可の完了まで再表示を許す場合に使う。消費は完了時に一度だけ成功させる。

## PushedAuthorizationRequestStore.save

レコードを保存する。同じ requestUri で二度呼ばれることは想定しない。

## PushedAuthorizationRequestStore.consume

取得と同時に削除する（単回使用。RFC 9126 §7.3 の SHOULD を本実装では必須運用にする）。
存在しない場合は null を返す。

## DynamicallyRegisteredClientStore.save

新しい登録をストアに保存する。

## DynamicallyRegisteredClientStore.count

動的に登録されたクライアントの数を返す。
