## createFragmentResponseMode

`fragment` のレスポンスモードを作って返す。

作ったレスポンスモードの `respond()` は、認可レスポンスのパラメータと `iss` をリダイレクト URI のフラグメントに付け、その URL へのリダイレクトを返す。
フラグメントは `application/x-www-form-urlencoded` の形式で、値が `undefined` か空文字列のパラメータは含めない（core の `buildFragmentResponseUrl()`）。

@spec OAuth 2.0 Multiple Response Type Encoding Practices §2.1

## implicitResponseModeOf

渡されたモードか、なければフラグメントのモードを返す。

インプリシットフローのレスポンスは、リクエストで要求されたレスポンスモード（`form_post` などの `responseMode`）で送り、要求がなければフラグメントで送る。
どちらでもトークンはクエリに含まれない（OAuth 2.0 Multiple Response Type Encoding Practices §3、§5、§7）。
