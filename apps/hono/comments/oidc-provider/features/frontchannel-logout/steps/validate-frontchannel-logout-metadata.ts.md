## registerFrontchannelLogoutMetadata

登録するクライアントのメタデータに、フロントチャネルのログアウトのメタデータを入れて返す。

`frontchannel_logout_uri` は、OP がログアウトの画面の iframe で開く RP の URL で、`frontchannel_logout_session_required` は、RP がその URL に `iss` と `sid` を求めるかを示す真偽値である（Front-Channel Logout 1.0 §2）。
リクエストのメタデータ（`metadata`。ソフトウェアステートメントを適用したもの）の値を確かめ、`client.metadata` に同じ名前で入れたクライアントを `frontchannelLogoutClient` に入れて返す。
`frontchannel_logout_uri` は、送られたときだけ入れる。
`frontchannel_logout_session_required` は、省略されていれば仕様の既定値の `false` を入れる。
登録エンドポイントは、このクライアントを保存し、201 のレスポンスで登録したメタデータとして返す（RFC 7591 §3.2.1）。
保存したクライアントは `registrationMetadata` にこれらの値を持つので、iframe で開く URI を返す `frontchannelLogoutUrisOf()` が `frontchannelLogoutUriOf()` で読む。

`frontchannel_logout_uri` は、文字列で、`isRegistrableFrontChannelLogoutUri()` に通らなければならない。
つまり、絶対 URI で、フラグメントを含まず、スキーム・ホスト・ポートが、登録する `redirect_uris`（`client.redirectUris`）のどれかと同じでなければならない。
スキームは `https` で、`http` は機密クライアント（`clientType` が `confidential`）の登録にだけ認める。
動的クライアント登録は、ループバックのホストのほかには `http` の `redirect_uris` を受け付けないので、`http` の `frontchannel_logout_uri` を登録できるのは、ループバックのホストの `http` の `redirect_uris` を登録した機密クライアントだけである。
`frontchannel_logout_session_required` は真偽値でなければならない。
前のステップ（メタデータの検証）が、動的クライアント登録の設定の `customClientMetadata` でこれらの値を登録していれば、リクエストの値の代わりにその値を確かめる。
`client` も `metadata` も書き換えない。

規則に反する値は登録せず、動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）の 400 の `invalid_client_metadata`（キャッシュを禁止した JSON）のレスポンスの記述を `frontchannelLogoutRejection` に入れて返す。
既定値に置き換えて登録を続けないのは、RP が登録の応答を読み比べない限り、ログアウトが届かない理由に気付けないからである。
動的クライアント登録の機能のエラーの型を使わないのは、この機能がその機能なしでも生成されるためである（そのときもこのファイルは生成されるが、登録エンドポイントがないので、どこからも呼ばれない）。

@spec OIDC Front-Channel Logout 1.0 §2
@spec RFC 7591 §2
@spec RFC 7591 §3.2.2

## registeredValueOf

登録するメタデータの値を返す。

前のステップが `client.metadata` にその名前を入れていれば（動的クライアント登録の設定の `customClientMetadata`）その値を、入れていなければリクエストのメタデータの値を返す。

## invalidClientMetadata

400 の `invalid_client_metadata` のレスポンスの記述を返す。

本文は動的クライアント登録のエラーと同じ形の JSON で、キャッシュを禁止するヘッダーを付ける。

@spec RFC 7591 §3.2.2
