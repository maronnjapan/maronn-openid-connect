## createGoogleLoginNonceStore

`upstreamLogins` を使う `nonce` のストアを返す。

返すのは `@maronn-openid-connect/google-login` の `GoogleLoginNonceStore` の実装で、レコードは OP のストアのうち外部でのログインを記録するもの（`db/` の `upstreamLoginStore`）に保存する。
パッケージはキーを `'google_login_nonce:'` と `nonce` をつないだ値にするが、ストアには接頭辞を除いた `nonce` だけを、送り先の ID プロバイダの名前（`'google'`）と一緒に保存する。
`get()` は、レコードがないときと、ID プロバイダが `'google'` でないときに `null` を返す。

レコードはトランザクションと同じ期限（`expiresAt`）まで有効で、`login_uri` の処理が最初に使ったときに削除する。
`put()` は `ttlSeconds` を使わず、期限には `expiresAt` を使う。

## googleAccountToFederatedIdentity

Google アカウントから `FederatedIdentity` を作る。

`provider` は `'google'`、`subject` は Google の `sub` にする。
クレームは、Google が値を入れたプロフィールとメールアドレスのクレーム（`name`、`given_name`、`family_name`、`picture`、`locale`、`email`、`email_verified`）だけを写す。
UserInfo エンドポイントが、Google がそのアカウントについて示した値だけを返すようにするためである。
