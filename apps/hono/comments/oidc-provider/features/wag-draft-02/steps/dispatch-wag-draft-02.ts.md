## redeemWagDraft02

クライアントの資格情報を送らないリクエストが提示した Workload Authorization Grant（WAG）を、その Agent のアクセストークンに引き換える。

`grant_type` が `jwt-bearer` グラントの URN（RFC 7523 §2.1）で、アサーションの `typ` が `oauth-wag+jwt` のときに応答し、ほかのグラントタイプには `undefined` を返す。
`undefined` のときは、パイプラインは次のブロックに移る。

パイプラインは、このステップをクライアントの認証より前に実行する。
WAG のトークンリクエストにはクライアント認証が要らず、Agent ごとのクライアントの登録を求めてはならないからである（draft-02 §5 の MUST NOT）。
`client_id` には意味を持たせない。登録のない `client_id` を送ったリクエストにも応答する。

クライアントの資格情報を送ったリクエストには、ここでは応答せず、`undefined` を返す。
資格情報は、クライアントの認証のブロックが、ほかのグラントと同じ手順で検証する（RFC 7523 §3.1 の MUST）。
認証を通ったリクエストの WAG は、その後ろのブロック（`dispatch-authenticated-wag-draft-02`）が引き換える。

検証することと、発行するアクセストークンは、`redeemPresentedWagDraft02()`（redemption.ts）に書いてある。

@spec WAG draft-02 §5
@spec WAG draft-02 §6.1
@spec RFC 7523 §2.1
@spec RFC 7523 §3.1
@throws {TokenEndpointError} 400 の `invalid_grant`、`invalid_request`、`invalid_scope`、`invalid_target`: アサーションやリクエストが検証を通らないとき

[^1]: クライアントの資格情報を送ったリクエストは、クライアントの認証のブロックへ進める（RFC 7523 §3.1 の MUST）。`client_id` だけのリクエストは、資格情報を送っていないので、ここで応答する。

## presentsClientCredentials

トークンリクエストが、クライアントの資格情報を送っているかどうかを返す。

資格情報は、`Authorization: Basic` ヘッダー、`client_secret`、`client_assertion` のどれかである。
`client_id` だけでは、資格情報を送ったことにならない（RFC 6749 §3.2.1 の、クライアントを示すだけの識別子）。

@spec RFC 7523 §3.1
