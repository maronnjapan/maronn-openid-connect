## withCookies

レスポンスに Cookie を足して返す。

`cookies` の値は、それぞれ別の `Set-Cookie` ヘッダーになる。
画面を描くビューは、Cookie を扱わなくてよい。

## redirectWithCookies

`location` へリダイレクトし、Cookie を設定する。

ステータスコードは `status` で、渡さなければ 302 である。
`cookies` の値は、それぞれ別の `Set-Cookie` ヘッダーになる。
