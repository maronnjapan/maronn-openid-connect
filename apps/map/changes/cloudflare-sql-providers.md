# Workers の mTLS と複数インスタンスで使う SQL ストア

Cloudflare Workers では、クライアント登録、認可画面、コードの発行を別々のインスタンスが処理することがある。TLS 接続の検証を Cloudflare に任せ、後続のリクエストが必要とする状態を SQL に残す。

## mtlsRequestOf, readClientCertificate <!-- hono:oidc-provider/features/mtls/certificate.ts#readClientCertificate hono:oidc-provider/features/mtls/request.ts#mtlsRequestOf nextjs:app/_oidc-provider/features/mtls/certificate.ts#readClientCertificate nextjs:app/_oidc-provider/features/mtls/request.ts#mtlsRequestOf -->

TLS 終端が接続について記録した値と、クライアントが送れる HTTP ヘッダーの出所を分ける。Cloudflare モードでは、検証成功、証明書の提示、失効していないことのすべてを確認できたときだけ指紋を使う。検証結果が欠けていてもヘッダーには切り替えない。

テストを変えない理由: 証明書ヘッダー用の既存テストはそのままにし、Workers の検証結果と同時に偽のヘッダーを渡すケースをリクエストのテストに追加した。

## presentsRegisteredSubject <!-- hono:oidc-provider/features/mtls/subject.ts#presentsRegisteredSubject nextjs:app/_oidc-provider/features/mtls/subject.ts#presentsRegisteredSubject -->

Cloudflare から DER を渡さずに PKI ベースの認証を使えるよう、静的登録に限り検証済みの主体 DN を照合する。別の主体を誤って受け入れないよう完全一致とし、SAN との併記も拒否する。

## createProviderStores <!-- hono:oidc-provider/db/sql/stores.ts#createProviderStores nextjs:app/_oidc-provider/db/sql/stores.ts#createProviderStores -->

PAR と動的登録は寿命が異なる。共通のテーブルで機能ごとにキーを分け、期限を指定したレコードだけを掃除する。並行した認可のうち一つだけを完了させるため、消費時の削除と読み出しを同じ SQL 文で行う。既存環境では新しいスキーマを先に適用する。

## persistentParStore, decodePushedRequest <!-- hono:oidc-provider/features/par/store.ts#decodePushedRequest hono:oidc-provider/features/par/store.ts#persistentParStore nextjs:app/_oidc-provider/features/par/store.ts#decodePushedRequest nextjs:app/_oidc-provider/features/par/store.ts#persistentParStore -->

認可中に別のインスタンスへ移っても要求を開き直せるようにした。保存値を読むときに日時を復元する。要求 URL を新たに開ける期限を延ばさず、すでに始めたログインや同意はトランザクションの寿命まで完了できるようにする。

テストを変えない理由: 非公開の日時復元関数を単独で公開せず、新しい SQL ストアのテストで、別インスタンスから読んだ日時が保存前の Date と一致することを確かめた。

## persistentClientStore, withDynamicallyRegisteredClients, withDynamicallyRegisteredClientKeys <!-- hono:oidc-provider/features/dynamic-client-registration/store.ts#persistentClientStore hono:oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClientKeys hono:oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClients nextjs:app/_oidc-provider/features/dynamic-client-registration/store.ts#persistentClientStore nextjs:app/_oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClientKeys nextjs:app/_oidc-provider/features/dynamic-client-registration/store.ts#withDynamicallyRegisteredClients -->

登録、件数制限、クライアントと鍵の解決に同じ永続ストアを渡す。静的登録を優先し、動的登録の秘密値を平文のまま永続化しようとすると書き込みを拒否する。

## dpopNonceKeyOf, decodeJsonObject <!-- hono:oidc-provider/features/dpop/nonce.ts#dpopNonceKeyOf hono:oidc-provider/features/dpop/proof.ts#decodeJsonObject nextjs:app/_oidc-provider/features/dpop/nonce.ts#dpopNonceKeyOf nextjs:app/_oidc-provider/features/dpop/proof.ts#decodeJsonObject -->

Workers の Web Crypto と TextDecoder の型に合わせ、秘密値のバイト列を独立したバッファに確保し、UTF-8 の BOM の処理に既定値を明示する。署名やクレームの検証条件は維持する。

テストを変えない理由: 既存の nonce と不正な proof の試験の期待値を維持する。生成物を Workers の型で検査し、DPoP に束縛したトークンの取得と再利用の拒否も確認した。

## sendLogoutRequest, endSessionFormRequestOf <!-- hono:oidc-provider/features/rp-initiated-logout/request.ts#endSessionFormRequestOf nextjs:app/_oidc-provider/features/rp-initiated-logout/request.ts#endSessionFormRequestOf hono:oidc-provider/features/backchannel-logout/delivery.ts#sendLogoutRequest nextjs:app/_oidc-provider/features/backchannel-logout/delivery.ts#sendLogoutRequest -->

Workers では Response の種別とフォーム値に使える型の範囲がブラウザと異なる。リダイレクトを追わない処理と、同名フィールドの最後の値を読む処理を維持したまま両環境で扱える型にそろえる。

テストを変えない理由: 応答のステータスやフォームの値の解釈は変えていない。既存のログアウト試験と Workers 向けの型検査で互換性を確認した。
