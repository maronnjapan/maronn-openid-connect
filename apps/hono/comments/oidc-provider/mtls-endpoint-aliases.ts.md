## publishedMtlsEndpointAliases

設定した mTLS 用のエンドポイントの別名のうち、ディスカバリに出すものを返す。

設定の `mtlsEndpointAliases` から、クライアントが直接呼ぶエンドポイント（`MTLS_ALIAS_ENDPOINT_PATHS` の名前）の、空でない文字列の値だけを返す。
認可エンドポイントのようにブラウザが開くエンドポイントの別名は、設定に書いても返さない（クライアントが直接呼ばないエンドポイントの別名は意味を持たない）。
別名が一つも無ければ、空のオブジェクトを返す。

@spec RFC 8705 §5

## mtlsEndpointAliasOf

issuer の下のパスで示したエンドポイントの、mTLS 用の別名の URL を返す。

`path` は `/token` のような、issuer の下のエンドポイントのパスである。
そのエンドポイントの別名を設定していなければ、`undefined` を返す。
エンドポイントの URL と比べる検査（クライアントアサーションの `aud`、DPoP proof の `htu`）が、別名の URL も受け付けるのに使う。

@spec RFC 8705 §5
