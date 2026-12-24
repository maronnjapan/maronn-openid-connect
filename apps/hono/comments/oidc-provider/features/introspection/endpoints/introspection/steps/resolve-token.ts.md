## resolveIntrospectedToken

提示されたトークンをストアから探して返す。

アクセストークンとリフレッシュトークンのストアを探し、どちらにもなければ `null` を返す。
`token_type_hint` は探す順番を変えるだけで、`refresh_token` ならリフレッシュトークンから、それ以外ならアクセストークンから探し、見つからなければもう一方も探す。
`token` パラメータがなければ `invalid_request` の、クライアントが認証されていなければ `invalid_client` の `IntrospectionError` を投げる。

中の確認はそれぞれ core の独立した関数なので、一つずつ取り除いたり差し替えたりできる。

@spec RFC 7662 §2.1

[^1]: `token` パラメータは必須で、なければ `invalid_request` にする（RFC 7662 §2.1）。
[^2]: 呼び出し元がクライアントとして認証されていることを確かめ、されていなければ `invalid_client` にする（RFC 7662 §2.1）。
