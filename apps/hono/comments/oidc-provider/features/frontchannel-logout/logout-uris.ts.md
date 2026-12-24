## frontchannelLogoutUrisOf

終えたセッションにログインしたクライアントのうち、`frontchannel_logout_uri` を登録したクライアントの、iframe で開く URI を返す。

ログアウトのエンドポイントがセッションを終えた後に、機能の `session.ended` として呼ばれる。
セッションにログインしたクライアント（`input.clientIds`）を、渡された並びのまま `clientResolver.findClient()` で引き、URI（`frontchannelLogoutUriOf()`）を読む。
返す URI もその並びになる。並びは `BrowserSessionStorage.listClients()` が返したもので、決まった順序はない。
URI には、登録されたクエリを残したまま、OP の Issuer Identifier を `iss` に、セッションの `sid` を `sid` に足す（`buildFrontChannelLogoutUri()`）。
`sid` は、同じセッションで発行した ID Token の `sid` と同じ値である。
`iss` と `sid` は、クライアントが登録した `frontchannel_logout_session_required` の値によらず、いつも両方を足す。

見つからないクライアント、`frontchannel_logout_uri` を登録していないクライアント、`https` と `http` のほかのスキームの URI（`isOpenableFrontchannelLogoutUri()`）は飛ばす。
セッションの記録は同じクライアントを一つとして持つので、一つのクライアントの URI は一度だけ返る。
URI がなければ、空の配列を返す。ログアウトのエンドポイントは、そのとき iframe の画面を出さない。
依存のうち `config` と `clientResolver` だけを、入力のうち `sid` と `clientIds` だけを読む。

@spec OIDC Front-Channel Logout 1.0 §2
@spec OIDC Front-Channel Logout 1.0 §3
