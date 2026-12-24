## parseSessionId

`Cookie` ヘッダーの `session_id` の値を返す。

ヘッダーがないとき、または `session_id` の Cookie がないときは `undefined` を返す。
値が空の `session_id` には空文字列を返す。

## buildSessionCookie

ブラウザセッションの `Set-Cookie` の値を作って返す。

属性は `HttpOnly`（JavaScript から読めない）、`Secure`（HTTPS でだけ送る）、`SameSite=Lax`、`Path=/` である。
`SameSite=Strict` にしないのは、`Strict` ではほかのサイトから認可エンドポイントへ移るリダイレクトでブラウザが Cookie を送らず、フローが途中で止まるからである。

## buildTransactionCookie

トランザクションの `Set-Cookie` の値を作って返す。

ブラウザにトランザクションを渡すときに使う。
属性は、セッションの Cookie と同じ `HttpOnly`（JavaScript から読めない）、`Secure`（HTTPS でだけ送る）、`SameSite=Lax`、`Path=/` に、`Max-Age` を加えたものである。
ブラウザは `http://localhost` を信頼できるオリジンとして扱うので、`Secure` の Cookie も手元の開発環境で使える。
`SameSite=Strict` にしないのは、`Strict` ではフローを始めるほかのサイトからの遷移でブラウザが Cookie を送らなくなるからである。
`Secure` と `Path=/` を付けて `Domain` を付けないのは、`__Host-` の接頭辞の要件でもある。
`Max-Age` をトランザクションの有効期間（`ttlSeconds`）に合わせるので、途中でやめたフローの Cookie は残らない。

## buildClearedTransactionCookie

トランザクションの Cookie を消す `Set-Cookie` を返す。

トランザクションが終わったとき（認可コードを発行したとき、またはアクセスが拒否されたとき）に使う。
値を空にして `Max-Age=0` を付けるので、ブラウザは Cookie を削除する。
ブラウザは `Secure` と `Path=/` のない `__Host-` の Cookie の書き込みを、削除も含めて無視するので、この二つも付ける。

## parseTransactionId

`Cookie` ヘッダーのトランザクション ID を返す。

トランザクション ID は `__Host-oidc_txn` の Cookie の値である。
ヘッダーがないとき、その Cookie がないとき、値が空のときは `undefined` を返す。

## urlTransactionIdOf

URL のクエリにある `transaction_id` の値から、照合に使う一つの値を返す。

値がちょうど一つで、空でないときだけ、その値を返す。
値がないとき、空のとき、繰り返されているときは `undefined` を返す。
呼び出し側は、これを Cookie のトランザクション ID と照合する（core の `validateTransactionId()`）。

## isSameOriginFormPost

OP 自身のページから送られた POST なら true を返す。

`/login` と `/consent` へのフォームの POST を確かめるのに使う。
この検査は、トランザクションの Cookie にも `csrf_token` にもよらない。
リクエストの送り元はブラウザ自身がヘッダーで示し、ページのスクリプトはそのヘッダーを書き換えられないからである。
そのため、同じ親ドメインの別のサブドメインがトランザクションの Cookie を仕込み、その `csrf_token` を知っている場合でも、この検査で拒否できる。
同じサイト（同じ親ドメインの別のサブドメイン）からの POST には `SameSite=Lax` が働かないので、それを拒否できるのはこの検査だけである。

判定は次のとおりである。
- `Sec-Fetch-Site` ヘッダー（フェッチメタデータ）があれば、`same-origin` と `none` のときだけ `true` を返す。
  `none` は再読み込みのようにユーザー自身が始めたリクエストで、ほかのサイトからは起こせない。
  `same-site`（同じ親ドメインの別のサブドメイン）と `cross-site` には `false` を返す。
- `Sec-Fetch-Site` がなければ、ブラウザがどの POST にも付ける `Origin` ヘッダーが、発行者のオリジンと一致するときだけ `true` を返す。
  `Origin` が `null`（不透明なオリジン）なら一致しない。
- どちらのヘッダーもなければ `true` を返す。
  ブラウザのページ以外（`curl` や HTTP クライアント）か、とても古いブラウザからのリクエストであり、トランザクションの Cookie と `csrf_token` の検証は引き続き行われる。

比較には設定の `issuer` を使い、リクエストの URL は使わない。
実行環境によってはリクエストの URL を `Host` ヘッダーから求めるので、送り手がその値を変えられるからである。

## buildClearedSessionCookie

セッションの Cookie を消す `Set-Cookie` を返す。

値を空にして `Max-Age=0` を付けるので、ブラウザは Cookie を削除する。
ログアウトのルートは、これと `browserSessionStore.delete()` を組にして使い、ストアのセッションと Cookie を一緒に消す（RP-Initiated Logout 1.0 §2）。
