## respondJwks

JWK Set を JSON で返すレスポンスの記述を作り、1 時間のキャッシュを許す。

ステータスは 200 で、ボディは JWK Set である。
`Cache-Control: public, max-age=3600` を付け、キャッシュの有効期間をディスカバリーとそろえる。
