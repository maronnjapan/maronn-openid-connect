## frontchannelLogoutUriOf

クライアントが登録した `frontchannel_logout_uri` を返す。

設定やデータベースに登録したクライアントは `RegisteredClient` の `frontchannelLogoutUri`（`config.ts` が足すメンバー）で、動的クライアント登録のクライアントは `registrationMetadata` の `frontchannel_logout_uri` で値を持つ。
両方にあるときは、メンバーの値を使う。
値がないか、文字列でないか、空の文字列のときは `undefined` を返す。
返す URI を iframe で開いてよいかは、ここでは確かめない（`isOpenableFrontchannelLogoutUri()` が確かめる）。

@spec OIDC Front-Channel Logout 1.0 §2

## isOpenableFrontchannelLogoutUri

URI が、ログアウトの画面が iframe で開いてよい `frontchannel_logout_uri` かを返す。

`URL` として読める絶対 URI で、スキームが `https` か `http` のときだけ `true` を返す。
`javascript:` などのほかのスキームの URI を iframe の `src` に置くと、OP のオリジンでスクリプトが動きうるからである。

動的クライアント登録で受け付けた値は、登録のステップ（`registerFrontchannelLogoutMetadata()`）がもっと厳しい規則で確かめている。
この関数は、登録のときに確かめない、設定やデータベースに登録したクライアントの値も、開く前に止めるために使う。
Front-Channel Logout 1.0 §2 のほかの条件（フラグメントがないこと、オリジンがリダイレクト URI のどれかと同じであること）は、ここでは確かめない。

@spec OIDC Front-Channel Logout 1.0 §2
