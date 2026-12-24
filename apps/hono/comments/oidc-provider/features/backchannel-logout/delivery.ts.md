## sendLogoutRequest

ログアウトトークンを、クライアントの `backchannel_logout_uri` へ一度だけ POST し、RP がログアウトしたと答えたかを返す。

送る前に、宛先を `isAllowedBackchannelLogoutUri()` で、クライアントの `jwks_uri` と同じ規則に照らす。
`https` でない URI と、`localhost` やループバック・私設・リンクローカルの IP リテラルを指す URI には送らない（設定の `allowInsecureClientJwksUri` が `true` なら送る）。
本文は `application/x-www-form-urlencoded` の `logout_token` だけで（`buildLogoutRequestBody()`）、依存の `outboundFetch`（なければ `globalThis.fetch`）で送る。
リダイレクトには従わず（`redirect: 'manual'`）、`backchannelLogoutConfig.requestTimeoutMs`（既定 5000 ミリ秒）で打ち切る。
リダイレクト先は、宛先の規則に照らしていないからである。
応答の本文は読まずに捨て、200 と 204 を成功とする（`isSuccessfulLogoutResponse()`）。

送らなかったときと失敗したとき（ほかの状態コード、リダイレクト、打ち切り、接続の失敗）は、宛先のホストと理由だけを `console.warn` に書いて `false` を返す。
トークンと URI の全体はログに書かない。
投げず、送り直さない。

@spec OIDC Back-Channel Logout 1.0 §2.5
@spec OIDC Back-Channel Logout 1.0 §2.8
@spec RFC 8725 §3.10

[^1]: `redirect: 'error'` は、すべての実行環境の fetch が受け付けるわけではない（Cloudflare Workers）。そのため `manual` にし、リダイレクトは 3xx（か opaqueredirect）の応答として失敗にする。

## notifyBackchannelLogout

終えたセッションにログインしたクライアントのうち、`backchannel_logout_uri` を登録したクライアントへ、ログアウトトークンを並べて送る。

クライアントは依存の `clientResolver` で探し、`backchannelLogoutUriOf()` で `backchannel_logout_uri` を読む。
見つからないクライアントと、`backchannel_logout_uri` を登録していないクライアントには送らない。
クライアントごとに、そのクライアントの ID トークンと同じ鍵（`selectLogoutTokenSigningKey()`）で `signLogoutToken()` が署名し、`sendLogoutRequest()` で送る。
`sub` には、セッションのエンドユーザーをそのまま入れる。
この OP の `sub` は `public` の Subject Identifier だけで（ディスカバリーの `subject_types_supported`）、ID トークンもセッションのエンドユーザーをそのまま `sub` に入れるからである。
`sid` には、ID トークンと同じ値（`input.sid`）を入れる。
発行する時刻は、すべてのトークンで同じにする。

送信はすべて同時に始め、すべてが終わるか打ち切られるまで待つ。
1 件ずつ順に送ると、遅い RP の数だけエンドユーザーの待つ時間が延びるからである。
クライアントを探せないとき、署名できないとき（その `alg` の鍵がない）も、宛先のホスト（分かれば）と理由だけを `console.warn` に書いて、ほかのクライアントへの送信を続ける。
どの失敗でも投げない。

@spec OIDC Back-Channel Logout 1.0 §2.3
@spec OIDC Back-Channel Logout 1.0 §2.4
@spec OIDC Back-Channel Logout 1.0 §2.5

## hostOf

URI のホスト（ポートを含む）を返し、URL として読めなければ `an invalid URL` を返す。

ログに、パスやクエリや userinfo を含む URI の全体を書かないために使う。

## errorNameOf

投げられた値の名前（`TimeoutError`、`TypeError` など）を返し、名前がなければ `Error` を返す。

ログに失敗の種類だけを書き、元のメッセージは書かないために使う。
