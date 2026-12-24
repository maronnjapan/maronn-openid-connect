## resolveFragmentResponseContext

フラグメントで返すリクエストならそのモードを返す。

次のどちらかに当たるリクエストに、フラグメントのレスポンスモードを返す。
- `response_mode=fragment` を指定している（OAuth 2.0 Multiple Response Type Encoding Practices §2.1）。
- `response_type` の既定のレスポンスモードがフラグメントである（OAuth 2.0 Multiple Response Type Encoding Practices §3、§5）。

既定がフラグメントになるのは、ID トークンかアクセストークンを返すレスポンスタイプである。
インプリシットフローの `id_token` と `id_token token` のほか、`hybrid-flow` 機能が扱うハイブリッドフローの `code id_token`、`code token`、`code id_token token` も当たる（`hybrid-flow` 機能はこの機能を必要とする）。
どちらにも当たらないリクエストには `undefined` を返し、パラメータをクエリに付ける通常のレスポンスに任せる。

パイプラインは、リクエストオブジェクトのクレームでクエリの値を上書きしたパラメータを渡す（core の `mergeRequestObjectParams()`）。
そのため、リクエストオブジェクトに `response_mode` があればその値で判定する（OIDC Core 1.0 §6.3.3）。
`response_type` は上書きしないので、既定のモードはクエリの `response_type` で決まる。
リクエストオブジェクトの `response_type` がクエリと違うリクエストは、後の `validate-request` ステップが `invalid_request` で拒否する（OIDC Core 1.0 §6.1）。

パイプラインは、名前で要求されるレスポンスモード（JARM、`form_post`）のステップのあとに、このステップを呼ぶ。
どのステップの結果も、レスポンスモードがまだ決まっていないときだけ使うので、`response_mode=form_post` を指定したインプリシットフローのリクエストはフォームで POST される。
ここでレスポンスモードが決まると、以降のエラーはフラグメントで返る（OIDC Core 1.0 §3.2.2.6）。
`validate-implicit-request` ステップが `response_mode=query` を拒否するエラーも同じである。

@spec OAuth 2.0 Multiple Response Type Encoding Practices §2.1
