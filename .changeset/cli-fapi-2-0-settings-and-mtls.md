---
'@maronn-openid-connect/cli': minor
---

生成する OP に、FAPI 2.0 Security Profile の認可サーバーに要る 3 つの設定と、mTLS（RFC 8705）の証明書束縛のアクセストークンを足す拡張機能 `mtls` を加えた。
どの設定も既定は `false`、`mtls` は既定で無効なので、設定も `--enable mtls` もしない OP の応答は変わらない。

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
- Discovery は `tls_client_certificate_bound_access_tokens: true` と `mtls_endpoint_aliases` を返す。
- 証明書によるクライアント認証（`tls_client_auth`、`self_signed_tls_client_auth`）には、この版では対応していない。

**生成コードの形**

- トークンエンドポイントのパイプラインに、`[require-sender-constraint]`（`endpoints/token/steps/require-sender-constraint.ts`）が加わる。`mtls` を有効にすると、クライアントの認証の後に `[bind-client-certificate]`、UserInfo に `[verify-certificate-bound-access-token]`、動的クライアント登録に `[validate-mtls-client-metadata]` が加わる。
- `confidential-clients.ts` と `mtls-endpoint-aliases.ts` が加わり、`client-auth.ts` がこれらを読む。

使い方は README の「FAPI 2.0 Security Profile の設定」と「拡張機能」、ドキュメントの mTLS と FAPI 2.0 Security Profile のガイドにある。
