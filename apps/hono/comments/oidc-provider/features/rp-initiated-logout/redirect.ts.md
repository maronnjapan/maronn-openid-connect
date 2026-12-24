## resolvePostLogoutRedirect

ログアウト後のリダイレクト先の URL か `null` を返す。

次のどれかに当てはまるときは `null` を返す。
- `verifiedClientId` が `null`（ヒントがないか無効）のとき。
- `postLogoutRedirectUri` が指定されていないとき。
- `postLogoutRedirectUri` が `registeredUris` のどれとも一致しないとき。
- 一致した登録値が相対 URI などで、`URL` として解析できないとき。

`null` のとき、呼び出し側はリダイレクトせず、ログアウトした後に完了画面を表示する。
生成されたコードは、`postLogoutRedirectUri` が指定されたのに `null` が返ったときは、`decideLogoutFlow()` の `requiresConfirmation` が `false` でも、先に確認画面を出す。
エンドユーザーが承認したら、ログアウトして完了画面を表示する（RP-Initiated Logout 1.0 §4 は、リダイレクトしない代わりに、ログアウトするかを尋ねることを OP に任せている）。

RP-Initiated Logout 1.0 §3 は、`id_token_hint` を伴わない要求でのリダイレクトと、登録された値と一致しない URI へのリダイレクトを禁じている（MUST NOT）。
一致は文字列の完全一致で判定し、正規化、前方一致、クエリを無視した比較はしない。
これは認可エンドポイントの `redirect_uri` の検証と同じ判定で、オープンリダイレクトを防ぐ（RFC 6749 §10.15）。

`state` が指定されていれば、`URL` の `searchParams` でクエリに付けてから URL を返す。
`state` はこの方法でだけ出力するので、URL エンコードされずにレスポンスに出ることはない。

@spec RP-Initiated Logout 1.0 §3
@spec RFC 6749 §10.15

[^1]: 登録された値が相対 URI などで `URL` を組み立てられないときは、リダイレクトしない。
