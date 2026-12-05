# リフレッシュトークンのローテーションを設定で止められるようにする

refresh-token 機能に、`refresh_token` グラントでリフレッシュトークンをローテーションするかを決める設定 `refreshTokenRotationEnabled` を足す。既定は `true` で、生成 OP の振る舞いは前と同じである。
`false` では、`refresh_token` グラントで新しいリフレッシュトークンを発行せず、提示されたものを使用済みにもしない。クライアントは同じリフレッシュトークンを使い続け、トークンレスポンスには `refresh_token` が入らない（RFC 6749 §6）。
設定はローテーションの有無を切り替えるだけで、特定のプロファイルの要件とは結び付けない。どちらにするかは、OP を使うプロジェクトが決める。
設定は機能の `config.ts` で宣言し、既定値を `feature.ts` の `config` に置く（client-credentials、request-object の設定と同じ形）。二つのステップは設定を `config` から読むので、ステップの引数とパイプラインの配線は変わらない。

## decideRefreshTokenIssuance <!-- hono:oidc-provider/features/refresh-token/steps/decide-refresh-token-issuance.ts#decideRefreshTokenIssuance nextjs:app/_oidc-provider/features/refresh-token/token.ts#decideRefreshTokenIssuance -->

`refresh_token` グラントで、設定が `false` なら発行しないと決めるようにした。

- 発行しないので、`issueRefreshToken` はレコードを作らず、トークンレスポンスの `refresh_token` は `undefined` のまま JSON から落ちる。RFC 6749 §6 は、リフレッシュで新しいリフレッシュトークンを発行するかを AS に任せており（MAY）、発行しないときクライアントは手元のものを使い続ける
- 認可コードなど、ほかのグラントでの発行は変えない。最初のリフレッシュトークンを渡さなければ、使い続けるものが無いためである
- 提示されたレコードを書き換えないので、失効時刻（`refreshTokenAbsoluteLifetime`）、online refresh token のログインセッションへの束縛、DPoP の鍵への束縛、スコープは、レコードにあるものがそのまま続く。`scope` を狭めたリフレッシュでも、狭まるのはそのリクエストで発行するアクセストークンだけである
- 束縛していないリフレッシュトークンを、パブリッククライアントが DPoP proof を付けてリフレッシュしても、束縛は増えない。RFC 9449 §5 が鍵への束縛を求めるのは発行するリフレッシュトークンで、この設定ではリフレッシュで発行しないためである

## revokeRotatedRefreshToken <!-- hono:oidc-provider/features/refresh-token/steps/revoke-rotated-refresh-token.ts#revokeRotatedRefreshToken nextjs:app/_oidc-provider/features/refresh-token/token.ts#revokeRotatedRefreshToken -->

設定が `false` なら、提示されたリフレッシュトークンを使用済みにしないようにした。

- 使用済みにすると、新しいものを渡さないこの設定では、クライアントの次のリフレッシュが再利用として検知され、グラントのトークンまで失効する（RFC 9700 §4.14.2）
- 発行するかは `decideRefreshTokenIssuance` が、使用済みにするかはこのステップが、同じ設定を読んで決める。片方だけが読むと、新しいものを渡さずに古いものを失効させるか、新旧の両方が使える状態になる。両方のテストで設定が `false` の場合を確かめ、トークンエンドポイントのテスト（Hono）で、同じリフレッシュトークンで 2 回リフレッシュできることを確かめる
- 使用済みにしないので、`revokeRefreshToken` が使用済みのものを拒否することによる、同時のリフレッシュの排除も働かない。ローテーションしないなら、同じリフレッシュトークンでの並行したリフレッシュはどれも成功してよい
- RFC 9700 §4.14.2 は、パブリッククライアントのリフレッシュトークンを、送信者制約かローテーションのどちらかで守ることを求めている。`false` でも、送信者制約の無いパブリッククライアントへの発行は止めない。設定を選ぶプロジェクトの判断に委ね、設定の JSDoc とドキュメントにそう書いた
