## registerBackchannelLogoutMetadata

登録するクライアントのメタデータに、バックチャネルのログアウトのメタデータを入れて返す。

`backchannel_logout_uri` は、OP がログアウトトークンを POST する RP の URL で、`backchannel_logout_session_required` は、RP がログアウトトークンに `sid` を求めるかを示す真偽値である（Back-Channel Logout 1.0 §2.2）。
リクエストのメタデータ（`metadata`。ソフトウェアステートメントを適用したもの）の値を確かめ、`client.metadata` に同じ名前で入れたクライアントを `backchannelLogoutClient` に入れて返す。
`backchannel_logout_uri` は、送られたときだけ入れる。
`backchannel_logout_session_required` は、省略されていれば仕様の既定値の `false` を入れる。
登録エンドポイントは、このクライアントを保存し、201 のレスポンスで登録したメタデータとして返す（RFC 7591 §3.2.1）。
保存したクライアントは `registrationMetadata` にこれらの値を持つので、ログアウトトークンを送る `notifyBackchannelLogout()` が `backchannelLogoutUriOf()` で読む。

`backchannel_logout_uri` は、文字列で、`isRegistrableBackchannelLogoutUri()` に通らなければならない。
つまり、絶対 URI で、フラグメントを含まず、スキームが `https` か、機密クライアント（`clientType` が `confidential`）の登録なら `http` である。
OP がログアウトトークンを送る先の規則（`isAllowedBackchannelLogoutUri()`。`https` の公開されたホストだけ）は、ここでは当てず、送る前に当てる。
そのため、機密クライアントの `http` の URI や、プライベートアドレスの URI も登録する。設定の `allowInsecureClientJwksUri` が `false` なら、OP はそこへ送らない。
`backchannel_logout_session_required` は真偽値でなければならない。
前のステップ（メタデータの検証）が、動的クライアント登録の設定の `customClientMetadata` でこれらの値を登録していれば、リクエストの値の代わりにその値を確かめる。
`client` も `metadata` も書き換えない。

規則に反する値は登録せず、動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）の 400 の `invalid_client_metadata`（キャッシュを禁止した JSON）のレスポンスの記述を `backchannelLogoutRejection` に入れて返す。
既定値に置き換えて登録を続けないのは、RP が登録の応答を読み比べない限り、ログアウトが届かない理由に気付けないからである。
動的クライアント登録の機能のエラーの型を使わないのは、この機能がその機能なしでも生成されるためである（そのときもこのファイルは生成されるが、登録エンドポイントがないので、どこからも呼ばれない）。

@spec OIDC Back-Channel Logout 1.0 §2.2
@spec RFC 7591 §2
@spec RFC 7591 §3.2.2

## isRegistrableBackchannelLogoutUri

URI が、`backchannel_logout_uri` として登録できるかを返す。

次の条件をすべて満たすときだけ `true` を返す（Back-Channel Logout 1.0 §2.2）。
- `URL` として読める（スキームを持つ絶対 URI である）。
- フラグメントを含まない。空のフラグメント（末尾の `#`）も断る。
- スキームが `https` である。`http` は `allowHttp` が `true`（機密クライアントの登録）のときだけ認める。

条文は、`http` を、クライアントの種別が機密で、OP が `http` の RP の URI を認めるときだけ使ってよいとしている。
この関数は、機密クライアントの `http` を登録で認め、送るかどうかは送る前の `isAllowedBackchannelLogoutUri()` に任せる。

@spec OIDC Back-Channel Logout 1.0 §2.2

## registeredValueOf

登録するメタデータの値を返す。

前のステップが `client.metadata` にその名前を入れていれば（動的クライアント登録の設定の `customClientMetadata`）その値を、入れていなければリクエストのメタデータの値を返す。

## invalidClientMetadata

400 の `invalid_client_metadata` のレスポンスの記述を返す。

本文は動的クライアント登録のエラーと同じ形の JSON で、キャッシュを禁止するヘッダーを付ける。

@spec RFC 7591 §3.2.2
