## resolveJarmResponseMode

`response_mode` を JARM の値かどうかで分類して返す。

認可リクエストの `response_mode` の値に応じて、次を返す。
- `query.jwt` と `jwt` なら、JARM のモード（`{ kind: 'jarm', mode: 'query.jwt' }`）。
  JARM §2.3.4 では `response_type=code` の既定が `query.jwt` なので、省略形の `jwt` は `query.jwt` と同じ意味になる。
- 指定がないとき、文字列でないとき、`query`、`form_post`、`fragment` など `.jwt` で終わらない値なら、`{ kind: 'plain' }`。
- `fragment.jwt`、`form_post.jwt` など、そのほかの `.jwt` で終わる値なら、対応していないモード（`{ kind: 'unsupported-jwt-mode', requested }`）。

`.jwt` で終わらない値を `{ kind: 'plain' }` にするのは、JARM を有効にしても、この OP がこれまで `response_mode` を無視してきた動作を変えないためである。
JARM は `.jwt` で終わる値にだけ意味を加える拡張なので、それ以外の値の扱いを変える必要はない。

値は大文字と小文字を区別して比べる。
OAuth 2.0 Multiple Response Type Encoding Practices §2.1 で、`response_mode` の値は大文字と小文字を区別すると定められているためである。

@spec JARM §2.3.4
@spec OAuth 2.0 Multiple Response Type Encoding Practices §2.1

[^1]: `params` から `response_mode` の値を取り出す。引数を `object` で受けるのは、core の `AuthorizationRequestParams`（インデックスシグネチャがない）も `Record<string, string>` も、そのまま渡せるようにするためである。値が文字列でなければ（フレームワークがクエリを配列にしたときなど）、解釈せずに `{ kind: 'plain' }` を返す。
