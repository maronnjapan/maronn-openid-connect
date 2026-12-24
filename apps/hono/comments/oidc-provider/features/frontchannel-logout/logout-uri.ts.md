## buildFrontChannelLogoutUri

OP が iframe の `src` に描く、RP のログアウトの URI を返す。

`issuer` と `sessionId` を渡したときは、登録された URI のクエリを残したまま、`iss` と `sid` のクエリパラメーターを足す。
Front-Channel Logout 1.0 §2 は、OP がこの二つを付けてよく（MAY）、どちらかを付けるなら両方を付けなければならない（MUST）としている。
片方だけを渡したときは `TypeError` を投げる。
どちらも渡さなければ、登録された URI をそのまま返す。

@spec OIDC Front-Channel Logout 1.0 §2

## isRegistrableFrontChannelLogoutUri

`frontchannel_logout_uri` として登録できる値かを返す。

Front-Channel Logout 1.0 §2 が定める次の条件をすべて満たすときだけ `true` を返す。
- 絶対 URI で、フラグメントを含まない。
- スキーム、ホスト、ポートが、登録されたリダイレクト URI のどれかと同じである。
- スキームは `https` である。`http` は、機密クライアントで、かつ OP が `http` を許すとき（`allowHttp`）だけ認める。

@spec OIDC Front-Channel Logout 1.0 §2
