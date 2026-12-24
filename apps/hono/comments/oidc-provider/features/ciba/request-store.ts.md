## CibaAuthenticationRequestStore.findByAuthReqId

`auth_req_id` のレコードを返す。

## CibaAuthenticationRequestStore.listPendingBySubject

サブジェクト宛ての、保留中で期限内のレコードを返す。

## CibaAuthenticationRequestStore.update

同じ `authReqId` のレコードを渡したものに置き換える。

## CibaAuthenticationRequestStore.consume

`auth_req_id` のレコードを返すと同時に削除する。

## CibaLoginTransactionStore.save

ログイントランザクションを新しく保存する。

## CibaLoginTransactionStore.findById

`id` のログイントランザクションを返す。

## CibaLoginTransactionStore.update

ログイントランザクションを渡したレコードで置き換える。

## createInMemoryCibaAuthenticationRequestStore

認証リクエストのレコードをメモリに置くストアを作る。

動作確認のためのもので、本番では永続的なストア（Redis、KV、データベースなど）に置き換える。
`consume` は取り出しと削除を 1 つの同期処理で行うので、不可分であるという要件を満たす。
`save` を呼ぶたびに、有効期限から 600 秒を過ぎたレコードを削除する。

[^1]: 有効期限を過ぎてから、有効期間 1 つ分に当たる 600 秒を待って、レコードを破棄する。期限切れのあとも 600 秒は `expired_token` を返せるようにしつつ、放置されたストアが際限なく大きくならないようにする。

## createInMemoryCibaLoginTransactionStore

ログイントランザクションをメモリに置くストアを作る。

動作確認のためのもので、本番では永続的なストアに置き換える。
`save` を呼ぶたびに、有効期限を過ぎたログイントランザクションを削除する。
