## resolveRevocationTokenTarget

提示されたトークンをストアから探して返す。

提示されたトークンの値（`token`）と、アクセストークンとリフレッシュトークンのストアを探した結果（`resolved`）を返し、どちらにもなければ `resolved` を `null` にする。
`token_type_hint` は探す順番を変えるだけで、`refresh_token` ならリフレッシュトークンから、それ以外ならアクセストークンから探し、見つからなければもう一方も探す。
リフレッシュトークンは、リゾルバに探す関数と失効させる関数の両方があるときだけ探す。
`token` パラメータがなければ `invalid_request` の、クライアントが識別されていなければ `invalid_client` の `RevocationError` を投げる。

中の確認はそれぞれ core の独立した関数なので、一つずつ取り除いたり差し替えたりできる。

@spec RFC 7009 §2.1

[^1]: `token` パラメータは必須で、なければ `invalid_request` にする（RFC 7009 §2.1）。
[^2]: 呼び出し元のクライアントが識別されていることを確かめ、されていなければ `invalid_client` にする（RFC 7009 §2.1）。
