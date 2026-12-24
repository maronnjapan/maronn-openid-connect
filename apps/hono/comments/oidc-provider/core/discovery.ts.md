## validateIssuer

`issuer` を発行者の識別子として検証する。

次のどれかに当てはまれば `Error` を投げる。
- 空文字列である
- URL として解析できない
- スキームが `https` でない（開発用に、ループバックのホストの `localhost`、`127.` で始まる IPv4 アドレス、`[::1]` は除く）
- クエリを含む
- フラグメントを含む

@spec OIDC Discovery 1.0 §3
@throws {Error} 上のどれかに当てはまるとき

## buildProviderMetadata

設定を検証し、OP のメタデータを組み立てて返す。

返す値はディスカバリーのメタデータで、設定のキャメルケースの名前を、仕様のスネークケースの名前（`authorization_endpoint` など）に置き換えたものである。
次の設定がないか空なら `Error` を投げる。
- `issuer`（発行者の識別子としての条件も検証する）
- `authorizationEndpoint`、`tokenEndpoint`、`jwksUri`
- `responseTypesSupported`、`subjectTypesSupported`、`idTokenSigningKeys`

`idTokenSigningKeys` には、RS256 の鍵が少なくとも 1 つ必要である（OIDC Core 1.0 §15.1）。
`id_token_signing_alg_values_supported` には、鍵の集合から求めたアルゴリズムを、重複を除いて鍵の順に並べる。

任意の項目のうち、配列は要素があるときだけ、真偽値は指定されたときだけ、エンドポイントの URL は空でないときだけ含める。
`claimTypesSupported` に指定できる値は `normal` だけである。
`tokenEndpointAuthMethodsSupported` に `private_key_jwt` か `client_secret_jwt` があれば、`tokenEndpointAuthSigningAlgValuesSupported` は必須で、空にできない。

@spec OIDC Discovery 1.0 §3
@spec OIDC Core 1.0 §15.1
@spec RFC 8414 §2
@throws {Error} 必須の設定がないか空のとき、`issuer` が条件を満たさないとき、RS256 の鍵がないとき、RSASSA-PKCS1-v1_5 でも ECDSA でもない鍵があるとき、`claimTypesSupported` に `normal` 以外の値があるとき、`tokenEndpointAuthMethodsSupported` に `private_key_jwt` か `client_secret_jwt` があるのに `tokenEndpointAuthSigningAlgValuesSupported` が無いか空のとき、または `tokenEndpointAuthSigningAlgValuesSupported` に `none` があるとき

[^1]: 鍵の集合に RS256 の鍵が 1 つもなければ例外を投げる（OIDC Core 1.0 §15.1）。
[^2]: 公開するアルゴリズムを、実際の鍵の集合から重複を除いて求める。鍵の順を保つので、同じ順の鍵からは毎回同じ一覧ができる。
[^3]: 推奨の項目を、設定されていれば含める。
[^4]: 要素のない配列の項目は含めない（OIDC Discovery 1.0 の MUST）。
[^5]: `normal` 以外の値があれば例外を投げる（OIDC Core 1.0 §5.6）。この OP は通常のクレームしか返さない（`filterClaimsByScope()` は `_claim_names` も `_claim_sources` も出力しない）ので、ほかの種類を公開すると実際の振る舞いと食い違う。
[^6]: 任意の項目を、設定されていれば含める。
[^7]: `private_key_jwt` か `client_secret_jwt` を公開するのに、署名のアルゴリズムの一覧が無いか空なら例外を投げる（RFC 8414 §2 の MUST）。一覧を省いても既定のアルゴリズムは決まらないので、クライアントはアサーションに署名するアルゴリズムを選べないためである。
[^8]: `none` を含めていれば例外を投げる（OIDC Discovery 1.0 §3、RFC 8414 §2 の MUST NOT）。署名の無いクライアントアサーションは、クライアント認証にならないためである。
[^9]: 認可レスポンスに発行者の識別子（`iss`）を付けるかどうかを公開する（RFC 9207 §3）。
[^10]: RFC 8414 の項目を、設定されていれば含める。対応する `*_auth_methods_supported` の一覧を公開するにはエンドポイントの URL も必要だが（RFC 8414 §2）、この関数はそれを確かめない。
