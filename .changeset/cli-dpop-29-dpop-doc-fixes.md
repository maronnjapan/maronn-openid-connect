---
'@maronn-openid-connect/cli': patch
---

DPoP の nonce と、自前のストアが保つレコードの項目についての説明を、生成コードの動きに合わせて正確にしました。
生成コードの動きは変わりません。変わるのは、生成するファイルのコメントと JSDoc、`--help` と `generate` / `setup` の後に出す `dpop` の案内、README です。

- `dpopNonceRequiredAtAuthorizationServer: true` のトークンエンドポイントと PAR エンドポイントについて、`DPoP-Nonce` を付けないレスポンスを書きました。`DPoP` ヘッダーの値が二つあるか、空か、空白を含むリクエストへの 400 の `invalid_dpop_proof` と、nonce の秘密が 32 バイトより短いときの 500 です。これまでの説明は、`DPoP` ヘッダーのあるリクエストへのどのレスポンスにも nonce が付くと読めました。UserInfo エンドポイント（`dpopNonceRequiredAtResourceServer: true`）の説明にも、秘密が短いときの 500 には nonce が付かないことを足しました。
- `store.ts` のストアの契約、`db/stores.ts` の先頭のコメント、README の「stores.ts を書き換えるときに保つ動き」に、トランザクション、認可コード、アクセストークン、リフレッシュトークンのストアは、受け取ったレコードの項目を、型に無いものも含めて保存して返すことを書きました（認可コードとアクセストークンの `transactionId` は、トランザクションの状態の記録に使う値なので返さなくてよい）。型に無い項目の一つが鍵への束縛の確認 `cnf` で、これを落とすストアでは、`dpop` で鍵に束縛した認可コードとリフレッシュトークンが DPoP proof 無しで使え、束縛したアクセストークンが Bearer トークンとして通ります。自前の `ProviderStores` を使っている場合や `stores.ts` を書き直した場合は、これらのレコードの `cnf` を保存して返しているかを確かめてください。
