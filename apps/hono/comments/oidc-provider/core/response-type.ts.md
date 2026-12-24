## normalizeResponseType

`response_type` の値を決まった順に並べ直して返す。

`response_type` は半角空白で区切った値の並びで、値の順序は問わない（`token id_token` と `id_token token` は同じ）。
比べられるように、値を `code`、`id_token`、`token` の順に並べ、半角空白 1 つでつないだ文字列を返す。
これら以外の値は、その後ろに文字コード順で並べる。

同じ値が重なっていても取り除かない。
空白が続いているときや前後に空白があるとき（1 つの半角空白で区切る形に反する値、RFC 6749 §3.1.1）にできる空の値も、これら以外の値として残す。
どちらの場合も、並べ直した文字列は OP が扱うどの `response_type` とも一致しない。

@spec OAuth 2.0 Multiple Response Type Encoding Practices §1.2
@spec RFC 6749 §3.1.1

## responseTypeIncludes

`response_type` が `value` を含むなら true を返す。

`responseType` を半角空白で分けた値のどれかが `value` と一致すれば true を返し、`responseType` が `undefined` なら false を返す。
「`code` を含む `response_type`」（OIDC Core 1.0 §11）や、「`token` か `id_token` を含む `response_type`」（OAuth 2.0 Multiple Response Type Encoding Practices §3、§5）を判定するのに使う。

## isImplicitResponseType

インプリシットフローの値なら true を返す。

`responseType` が、値の順序を問わずに `id_token` か `id_token token` と一致すれば true を返す。
`responseType` が `undefined` なら false を返す。

@spec OIDC Core 1.0 §3.2

## isHybridResponseType

ハイブリッドフローの値なら true を返す。

`responseType` が、値の順序を問わずに `code id_token`、`code token`、`code id_token token` のどれかと一致すれば true を返す。
`responseType` が `undefined` なら false を返す。

@spec OIDC Core 1.0 §3.3

## defaultResponseModeOf

`response_type` の既定のレスポンスモードを返す。

既定のレスポンスモードは、`response_mode` を指定しないリクエストに認可レスポンスを返すときの返し方である。
- `token` か `id_token` を含む `response_type`（インプリシットフローとハイブリッドフロー）には `fragment` を返す。
- それ以外の `response_type`（`code` など）には `query` を返す（OAuth 2.0 Multiple Response Type Encoding Practices §2.1）。

`token` か `id_token` を含む `response_type` では、アクセストークンと ID トークンをクエリに含めないように、`query` で返してはならない（OAuth 2.0 Multiple Response Type Encoding Practices §3、§5、§7）。
成功の認可レスポンスもエラーレスポンスも、このレスポンスモードで返す（OAuth 2.0 Multiple Response Type Encoding Practices §3、§5、OIDC Core 1.0 §3.2.2.6、§3.3.2.6）。

@spec OAuth 2.0 Multiple Response Type Encoding Practices §2.1
@spec OAuth 2.0 Multiple Response Type Encoding Practices §3
@spec OAuth 2.0 Multiple Response Type Encoding Practices §5
