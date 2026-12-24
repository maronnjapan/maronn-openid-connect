## noStore

レスポンスの記述に、キャッシュを禁じるヘッダーを足して返す。

`Cache-Control: no-store` と `Pragma: no-cache` を足すので、失効エンドポイントのレスポンスはキャッシュされない。
記述がすでに持つヘッダーは、そのまま残す。

@spec RFC 7009 §2.2
