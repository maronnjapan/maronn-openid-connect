---
'@maronn-openid-connect/cli': minor
---

生成する OP に、FAPI 2.0 Security Profile の認可サーバーに要る 3 つの設定と、mTLS（RFC 8705）の証明書束縛のアクセストークンと証明書によるクライアント認証（`self_signed_tls_client_auth`）を足す拡張機能 `mtls` を加えた。
どの設定も既定は `false`、`mtls` は既定で無効なので、設定も `--enable mtls` もしない OP の応答は変わらない。
生成コードは `@maronn-openid-connect/core` 0.14.0 以上を使う。

**`ProviderConfig` の設定（FAPI 2.0 Security Profile §5.3.2.1）**

- `requireIssuerAsClientAssertionAudience`。`true` にすると、クライアントアサーションの `aud` が issuer と同じ文字列のときだけ受け付ける。エンドポイントの URL、その mTLS 用の別名、配列（issuer だけを入れた配列も含む）は `invalid_client` で拒否する。
- `requireSenderConstrainedAccessTokens`。`true` にすると、トークンエンドポイントは、発行するアクセストークンを DPoP の鍵にもクライアント証明書にも束縛できないリクエストを、どのグラントでも 400 の `invalid_request` で拒否する。認可エンドポイントは `token` を含む `response_type` を `unsupported_response_type` で拒否し、Discovery の `response_types_supported` と、動的クライアント登録が受け付ける `response_types` からも外す。
- `requireConfidentialClients`。`true` にすると、`token_endpoint_auth_method` が `none` のクライアントを受け付けない。動的クライアント登録は `none` の登録を 400 の `invalid_client_metadata` で拒否し、Discovery は `token_endpoint_auth_methods_supported` に `none` を出さない。登録済みのパブリッククライアントのリクエストは、クライアントを認証するエンドポイントでは `invalid_client`、認可エンドポイントでは `unauthorized_client` で拒否する。
- `mtlsEndpointAliases`。クライアントが直接呼ぶエンドポイントの mTLS 用の別名（RFC 8705 §5）。設定すると、クライアントアサーションの `aud` と DPoP proof の `htu` の確認が、別名の URL も受け付ける。Discovery の `mtls_endpoint_aliases` に出すのは、`mtls` を有効にした OP だけである。

**拡張機能 `mtls`（`--enable mtls`）**

- OP は TLS を終端せず、証明書を検証しない。OP の前の TLS 終端が受け取ったクライアント証明書を、RFC 9440 の `Client-Cert` ヘッダーから読む。ほかの渡し方の環境では、生成コードの `features/mtls/request.ts` を書き換える。
- トークンエンドポイントは、`tlsClientCertificateBoundAccessTokens: true`（クライアントメタデータの `tls_client_certificate_bound_access_tokens`）で登録したクライアントのアクセストークンを、どのグラントでも提示された証明書に束縛する（`cnf` の `x5t#S256`）。そのクライアントの、証明書の無いリクエストと `DPoP` ヘッダーのあるリクエストは、400 の `invalid_request` で拒否する。登録していないクライアントのトークンは、証明書を提示していても束縛しない。リフレッシュトークンは証明書に束縛しない。
- UserInfo エンドポイントは、証明書に束縛したアクセストークンを、同じ証明書を提示したリクエストにだけ使わせる（証明書が無いか別の証明書なら 401 の `invalid_token`）。
- `dynamic-client-registration` と一緒に有効にすると、`POST /register` は `tls_client_certificate_bound_access_tokens` を検証して登録する。`dpop_bound_access_tokens` と両方が `true` の登録は 400 の `invalid_client_metadata` で拒否する。
- クライアントを認証するエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA のバックチャネル認証）は、`tokenEndpointAuthMethods` に `self_signed_tls_client_auth` を登録したクライアントを、リクエストのクライアント証明書で認証する（RFC 8705 §2.2）。クライアントは `client_id` で自分を名乗り、OP は提示された証明書の SHA-256 を、クライアントが登録した証明書（用途 `self_signed_tls_client_auth` の鍵の `x5c` の先頭、または `jwks_uri` の鍵の `x5c` の先頭）の SHA-256 と比べる。証明書が無いか、登録したどれとも一致しなければ 401 の `invalid_client` で拒否する。証明書の鍵が JWK の鍵と同じかどうかは確かめない。
- `jwks_uri` で証明書を登録したクライアントが証明書を入れ替えたときは、キャッシュした鍵に一致する証明書が無ければ、`jwks_uri` を取り直してからもう一度比べる（取り直しの間隔は `clientJwksUriRefetchIntervalSeconds` に従う）。
- `dynamic-client-registration` は、`jwks` の鍵の `x5c` を登録に残す。`self_signed_tls_client_auth` を `token_endpoint_auth_method` として登録できるようにするには、動的クライアント登録の設定の `tokenEndpointAuthMethods` に足す（既定では受け付けない）。
- Discovery は `tls_client_certificate_bound_access_tokens: true` と `mtls_endpoint_aliases` を返し、`token_endpoint_auth_methods_supported` に `self_signed_tls_client_auth` を加える。`introspection_endpoint_auth_methods_supported` と `revocation_endpoint_auth_methods_supported` には加えない。
- 認証局が発行した証明書によるクライアント認証（`tls_client_auth`）には、この版では対応していない。

**設定とデータベース**

- `clientJwksUriPurposes` と、動的クライアント登録の `jwksPurposes` の既定値に、用途 `self_signed_tls_client_auth` を加えた。`jwks_uri` を登録したクライアントと、動的に登録したクライアントの鍵は、この用途でも読まれる。
- `--db sql` の `client_auths.client_auth_type` の CHECK に、`tls_client_auth` と `self_signed_tls_client_auth` を加えた。`--db kv` のクライアントのレコードの `client_auths` は、この 2 つの方式をシークレットの無い要素で持つ。前の CLI で作った SQL のデータベースは CHECK が古いままなので、この 2 つの方式のクライアントを登録する前に、`client_auths` と `client_secrets` を作り直す（手順は README の「SQL のテーブル（--db sql）」にある）。この 2 つの方式を使わなければ、作り直さなくてよい。

**生成コードの形**

- トークンエンドポイントのパイプラインに、`[require-sender-constraint]`（`endpoints/token/steps/require-sender-constraint.ts`）が加わる。`mtls` を有効にすると、クライアントの認証の後に `[bind-client-certificate]`、UserInfo に `[verify-certificate-bound-access-token]`、動的クライアント登録に `[validate-mtls-client-metadata]` が加わる。
- `mtls` を有効にすると、クライアントを認証する 6 つのエンドポイントのパイプラインで、`[authenticate-client]` の前に `[authenticate-mtls-…-client]`（`features/mtls/steps/authenticate-mtls-*.ts`）が加わる。`[authenticate-client]` のステップは、その結果（`mutualTls`）を最後の引数で受け取る。`mtls` を有効にしない生成コードでは、その値は `undefined` である。
- `confidential-clients.ts` と `mtls-endpoint-aliases.ts` が加わり、`client-auth.ts` がこれらを読む。

使い方は README の「FAPI 2.0 Security Profile の設定」と「拡張機能」、ドキュメントの mTLS と FAPI 2.0 Security Profile のガイドにある。
