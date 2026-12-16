# 複数のインスタンスで PAR と動的クライアント登録の状態を共有する

認可の開始と完了を別のインスタンスが処理する場合も、同じ SQL データベースから要求とクライアントを読み出せるようにする。

## createProviderStores <!-- hono:oidc-provider/db/sql/stores.ts#createProviderStores nextjs:app/_oidc-provider/db/sql/stores.ts#createProviderStores -->

PAR と動的登録は寿命が異なる。共通のテーブルで機能ごとにキーを分け、期限を指定したレコードだけを掃除する。並行した認可のうち一つだけを完了させるため、消費時の削除と読み出しを同じ SQL 文で行う。既存環境では新しいスキーマを先に適用する。

## persistentParStore, decodePushedRequest <!-- hono:oidc-provider/features/par/store.ts#decodePushedRequest hono:oidc-provider/features/par/store.ts#persistentParStore nextjs:app/_oidc-provider/features/par/store.ts#decodePushedRequest nextjs:app/_oidc-provider/features/par/store.ts#persistentParStore -->

認可中に別のインスタンスへ移っても要求を開き直せるようにした。保存値を読むときに日時を復元する。要求 URL を新たに開ける期限を延ばさず、すでに始めたログインや同意はトランザクションの寿命まで完了できるようにする。

テストを変えない理由: 非公開の日時復元関数を単独で公開せず、新しい SQL ストアのテストで、別インスタンスから読んだ日時が保存前の Date と一致することを確かめた。

## persistentClientStore, withDynamicallyRegisteredClients, withDynamicallyRegisteredClientKeys <!-- hono:oidc-provider/features/dynamic-client-registration/store.ts#persistentClientStore hono:oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClientKeys hono:oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClients nextjs:app/_oidc-provider/features/dynamic-client-registration/store.ts#persistentClientStore nextjs:app/_oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClientKeys nextjs:app/_oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClients -->

登録、件数制限、クライアントと鍵の解決に同じ永続ストアを渡す。静的登録を優先し、動的登録の秘密値を平文のまま永続化しようとすると書き込みを拒否する。
