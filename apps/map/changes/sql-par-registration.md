# 複数のインスタンスで PAR と動的クライアント登録の状態を共有する

認可の開始と完了を別のインスタンスが処理する場合も、同じ SQL データベースから要求とクライアントを読み出せるようにする。

## createProviderStores <!-- hono:oidc-provider/db/sql/stores.ts#createProviderStores nextjs:app/_oidc-provider/db/sql/stores.ts#createProviderStores -->

PAR と動的登録では、参照するキーと削除の条件が異なる。それぞれのストア契約を SQL で実装した。PAR の要求は `pushed_authorization_requests` から一つの SQL 文で取得して削除する。登録件数は `dynamically_registered_clients` の行数で求める。既存環境では新しいスキーマを先に適用する。

## pushedRequestOf <!-- hono:oidc-provider/db/sql/stores.ts#pushedRequestOf nextjs:app/_oidc-provider/db/sql/stores.ts#pushedRequestOf -->

別のインスタンスから要求を読み出すときも、受付時刻と有効期限をミリ秒単位で復元する。開始済みの認可を完了できるように行を残す期間と、新たに認可を開始できる期限を分けた。

## withDynamicallyRegisteredClients, withDynamicallyRegisteredClientKeys <!-- hono:oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClientKeys hono:oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClients nextjs:app/_oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClientKeys nextjs:app/_oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClients -->

登録、件数制限、クライアントと鍵の解決に同じ永続ストアを渡す。静的登録を優先し、動的登録のシークレットを平文のまま永続化しようとすると書き込みを拒否する。
