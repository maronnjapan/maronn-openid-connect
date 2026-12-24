## resolveFormPostResponseContext

`response_mode=form_post` ならそのモードを返す。

値は大文字と小文字を区別して比べる（OAuth 2.0 Multiple Response Type Encoding Practices §2.1）。
ほかの値のときと指定がないときは `undefined` を返す。
そのときのレスポンスモードは、ほかの機能が決めるか、パラメータをクエリに付ける通常のレスポンスになる。

パイプラインは、リクエストオブジェクトのクレームでクエリの値を上書きしたパラメータを渡す（core の `mergeRequestObjectParams()`）。
そのため、リクエストオブジェクトに `response_mode` があればその値で判定し、クエリの値は使わない（OIDC Core 1.0 §6.3.3）。

@spec OAuth 2.0 Form Post Response Mode §2
@spec OIDC Core 1.0 §6.3.3
