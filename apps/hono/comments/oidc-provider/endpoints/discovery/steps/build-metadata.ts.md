## buildDiscoveryMetadata

OP のメタデータを組み立てて返す。

エンドポイントの URL は、すべて設定の `issuer` をもとに作る。
ここで書く項目はどの OP にもあるもので、機能はそれぞれ、自分の項目（エンドポイント、扱うグラントタイプ、署名するレスポンスモード）を、その機能の feature.ts の `discovery` で加える。
配列の項目は値を重複させずにつなぎ、それ以外の項目は機能の値で置き換える（`discoveryOf()`）。
つないだ後に要素が 0 になった配列の項目は、文書から除く（OIDC Discovery 1.0 §4.2、RFC 8414 §3.2）。

@throws {Error} `buildProviderMetadata()` が設定の誤り（`issuer` が正しい URL でない、ID トークンの署名鍵がないか RS256 の鍵を含まないなど）を見つけたとき。
@spec OIDC Discovery 1.0 §3
@spec OIDC Discovery 1.0 §4.2
@spec RFC 8414

[^1]: `code_challenge_methods_supported` は OIDC Discovery 1.0 の項目ではなく、PKCE（RFC 7636）と OAuth 2.1 の項目なので、ここで加える。そのうえで、有効な機能の項目を加える。
[^2]: 要素が 0 の配列の項目は除く（OIDC Discovery 1.0 §4.2、RFC 8414 §3.2 の MUST）。`buildProviderMetadata()` は自分で組み立てる項目でそうしているが、機能が設定から作る配列（`request-object` の機能の `request_object_signing_alg_values_supported` など）は、設定によって要素が 0 になる。機能が追加した認証方式も含め、実際に使える方式だけを各エンドポイントに載せる。
