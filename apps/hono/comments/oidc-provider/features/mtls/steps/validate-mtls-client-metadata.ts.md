## registerMtlsClientMetadata

登録するクライアントのメタデータに、mTLS のメタデータ（`tls_client_certificate_bound_access_tokens` と、`tls_client_auth` のクライアントの証明書の主体）を入れて返す。

`tls_client_certificate_bound_access_tokens` は、クライアントが証明書束縛のアクセストークンを使うかを示す真偽値のクライアントメタデータで、省略したときは `false` である（RFC 8705 §3.4）。
リクエストのメタデータ（`metadata`。ソフトウェアステートメントを適用したもの）の値を検証し、省略していれば `false` にして、`client.metadata` に `tls_client_certificate_bound_access_tokens` の名前で入れたクライアントを `mtlsClient` に入れて返す。
登録エンドポイントは、このクライアントを保存し、201 のレスポンスで登録したメタデータとして返す（RFC 7591 §3.2.1）。
保存したクライアントは `registrationMetadata` にこの値を持つので、トークンエンドポイントの `tlsClientCertificateBoundAccessTokensOf()` が読む。

`token_endpoint_auth_method` が `tls_client_auth` のクライアントは、証明書の主体も登録する（{@link registeredSubjectMetadataOf}）。
主体は、`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email` のどれか一つで、`client.metadata` に同じ名前で入れる。保存したクライアントの `registrationMetadata` から、`registeredCertificateSubjectOf()`（subject.ts）が読む。
ほかの認証方式のクライアントでは、これらのメタデータを読まない（知らないメタデータとして、これまでどおり登録に残さない）。

`client` には、前のブロック（DPoP の機能）が登録するメタデータを足したクライアントを渡す。
前のステップが同じ名前のメタデータを登録していれば（動的クライアント登録の設定の `customClientMetadata` にその名前の検証関数を置いたとき）、リクエストの値の代わりにその値を検証する。
`client` も `metadata` も書き換えない。

次の登録は受け付けず、動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）の 400 の `invalid_client_metadata`（キャッシュを禁止した JSON）のレスポンスの記述を `mtlsRejection` に入れて返す。
- `tls_client_certificate_bound_access_tokens` が真偽値でない（文字列の `"true"`、`null` など）。
- `tls_client_certificate_bound_access_tokens` と `dpop_bound_access_tokens` の両方が `true` である。一つのトークンに付ける束縛は一つだけで、どちらに束縛するかが決まらないためである。`dpop_bound_access_tokens` は、登録するクライアントのメタデータと、リクエストのメタデータの両方で見る。
- `tls_client_auth` のクライアントの主体が登録できない（{@link registeredSubjectMetadataOf}）。
動的クライアント登録の機能のエラーの型を使わないのは、mTLS の機能がその機能なしでも生成されるためである（そのときもこのファイルは生成されるが、登録エンドポイントがないので、どこからも呼ばれない）。

@spec RFC 8705 §2.1.2
@spec RFC 8705 §3.4
@spec RFC 7591 §2
@spec RFC 7591 §3.2.2

## registeredSubjectMetadataOf

`tls_client_auth` のクライアントが登録する証明書の主体のメタデータを検証し、登録するメタデータ（`metadata`）か、登録できない理由（`rejection`）を返す。

登録するクライアントの `token_endpoint_auth_method`（`registered`。既定値を適用したもの）が `tls_client_auth` でなければ、何も読まずに空のメタデータを返す。
`tls_client_auth` のクライアントは、証明書の主体を、次のメタデータのどれか一つで登録する（RFC 8705 §2.1.2 の MUST）。値は、`registered` に同じ名前があればその値を、無ければリクエストのメタデータ（`requested`）の値を読む。
- `tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_email`: 空でない文字列
- `tls_client_auth_san_ip`: IPv4 か IPv6 のアドレスとして読める文字列（`parseIpAddress()`、subject.ts）

次のときは、理由の文を `rejection` に入れて返す。
- `tls_client_auth_subject_dn` がある。この OP は主体の DN を比べないので、DN で登録したクライアントは認証できない。ほかのメタデータがあっても登録を受け付けない
- 4 つのメタデータのどれかが、上の形でない
- 4 つのメタデータが一つも無い、または二つ以上ある

@spec RFC 8705 §2.1
@spec RFC 8705 §2.1.2

## invalidClientMetadata

400 の `invalid_client_metadata` のレスポンスの記述を返す。

動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2）の、キャッシュを禁止した JSON である。

@spec RFC 7591 §3.2.2
