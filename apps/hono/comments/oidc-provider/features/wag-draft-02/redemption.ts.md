## redeemPresentedWagDraft02

`jwt-bearer` グラントのリクエストが提示した Workload Authorization Grant（WAG）を、その Agent のアクセストークンに引き換える。

呼ぶ側（トークンエンドポイントの WAG のブロック）が、`grant_type` が `jwt-bearer` グラントの URN（RFC 7523 §2.1）であることを確かめてから呼ぶ。
アサーションの `typ` が `oauth-wag+jwt` のときに応答する。
`typ` がほかの値のアサーション（と、`assertion` のないリクエスト、JWS として読めないアサーション）は、有効な機能の中に `jwt-bearer` を受けるほかの機能（`id-jag`）があれば `undefined` を返してそこへ渡し、なければ拒否する（draft-02 §6.1 の MUST）。

クライアントは認証しない。`client_id` も読まない（draft-02 §5）。
リクエストが送ったクライアントの資格情報は、呼ぶ前に、クライアントの認証のブロックが検証している（RFC 7523 §3.1 の MUST）。

検証は次の順で、それぞれ `@maronn-openid-connect/experimental/wag-draft-02` の独立した関数である。一つずつ差し替えたり、間に独自の確認を挟んだりできる。
1. 登録の一覧（`wagDraft02Config.registrations`）を検査し、アサーションに一致する登録を一つ探す（draft-02 §6.1、§6.3）。
2. 一致した登録の鍵でだけ、署名を検証する（draft-02 §6.1）。
3. クレームを検証する。`aud` は、この OP の issuer identifier か、トークンエンドポイントの URL である（draft-02 §5.1）。
4. 登録の方針（`permissions`）に、`nickname` を取り除いたクレームを渡し、リクエストの `resource` と `scope` を、方針が許可した範囲と照らす（draft-02 §6.2）。`resource` は必須である。

検証を通れば、設定の `accessTokenFormat` の形式でアクセストークンを発行してストアに保存し、200 で返す。
- `sub` と `client_id` は、どちらも `<登録の id>:<アサーションの sub>` である（draft-02 §4）。
- `aud` は、求められたリソースだけである（draft-02 §5 の SHOULD）。UserInfo エンドポイントは入れない。
- 有効期間は、設定の `accessTokenExpiresIn` と、アサーションを受け付けられる残りの時間の、短いほうである（draft-02 §5 の SHOULD NOT）。
- `token_type` は `Bearer` である。`dpop` や `mtls` の機能があっても、鍵にもクライアント証明書にも束縛しない。
- リフレッシュトークンは発行しない（draft-02 §5 の MUST NOT）。ID トークンも発行しない。
- `nickname` は、トークンにもレコードにも入れない（draft-02 §10）。
- 受け付けた `jti` は覚えない。同じアサーションは、有効期間のあいだ何度でも提示できる（draft-02 §9）。

設定の `requireSenderConstrainedAccessTokens` が `true` の OP では、WAG を引き換えない。
その OP は送信者制約のあるアクセストークンだけを発行し（FAPI 2.0 Security Profile §5.3.2.1）、WAG のアクセストークンは送信者制約のない `Bearer` だからである。
アサーションを検証する前に、400 の `invalid_request` で拒否する。対処すべき側は、設定を決めた認可サーバーの管理者である。
`typ` がほかの値のアサーションをほかの機能へ渡すことは、設定が `true` でも変わらない。

失敗したときの `error_description` は、誰が対処すべきか（認可サーバーの管理者か、プラットフォームか）で始まる（draft-02 §7）。
`wagDraft02Config.errorUris` に対処すべき側のリンクがあれば、`error_uri` に入れる。
登録の一覧が検査に落ちるときと、鍵を取得できないときは、その例外をそのまま投げる（トークンエンドポイントが 500 の `server_error` で応答する）。

実験的な機能である `@maronn-openid-connect/experimental` を使う。
その API は安定しておらず、リリースの間で互換性のない変更がありうるので、本番のコードで使うときはバージョンを固定する。
従っているのは IETF の個人ドラフトの第 2 版であり、仕様そのものも変わりうる。

@spec WAG draft-02 §5
@spec WAG draft-02 §6.1
@spec WAG draft-02 §6.2
@spec WAG draft-02 §7
@spec RFC 7523 §2.1
@spec FAPI 2.0 Security Profile §5.3.2.1
@throws {TokenEndpointError} 400 の `invalid_grant`、`invalid_request`、`invalid_scope`、`invalid_target`: アサーションやリクエストが検証を通らないとき
@throws {TokenEndpointError} 400 の `invalid_request`: 設定の `requireSenderConstrainedAccessTokens` が `true` のとき

[^1]: リクエストを読み、アサーションを復号して、`typ` が `oauth-wag+jwt` であることを確かめる（draft-02 §6.1 の MUST）。WAG でない `jwt-bearer` のリクエストは、`jwt-bearer` を受けるほかの機能（`id-jag`）があれば、そこへ渡す。
[^2]: 送信者制約のあるアクセストークンだけを発行する設定の OP では、WAG を引き換えない（FAPI 2.0 Security Profile §5.3.2.1）。WAG で発行するアクセストークンは、DPoP の鍵にもクライアント証明書にも束縛しない `Bearer` だからである。設定を決めるのは認可サーバーの管理者なので、対処すべき側は管理者である（draft-02 §7 の SHOULD）。
[^3]: 登録の一覧が、一つのアサーションが二つ以上の登録に一致しない形であることを確かめる（draft-02 §6.1 の MUST）。落ちるのは設定の誤りなので、500 の `server_error` になる。
[^4]: アサーションに一致する登録を探す。なければ `invalid_grant` で拒否する（draft-02 §6.1 の MUST）。登録の一覧は既定で空なので、登録を足すまでは、どのアサーションもここで拒否する。
[^5]: 一致した登録の issuer identifier に設定した鍵でだけ、署名を検証する（draft-02 §6.1 の MUST）。
[^6]: 必須のクレーム、`aud`、時刻を確かめる（draft-02 §5.1）。`aud` は issuer identifier を受け付け（MUST）、トークンエンドポイントの URL も受け付ける（MAY）。issuer identifier だけにするときは、二つ目の値を取り除く。
[^7]: 登録の方針が、この Agent に許可する範囲を決める（draft-02 §6.2）。方針には `nickname` を渡さない。認可の判断に使ってはならない値だからである（draft-02 §10 の MUST NOT）。
[^8]: `resource`（RFC 8707）を求め、方針が許可したリソースであることを確かめる（draft-02 §5、§7）。
[^9]: 発行するスコープを決める。求められたスコープのすべてを方針が許可していなければ、`invalid_scope` で拒否する（draft-02 §7）。
[^10]: Agent を表す値は、登録と `sub` の組である（draft-02 §4 の MUST）。この認可サーバーにクライアントの登録はないので、`client_id` にも同じ値を使う。
[^11]: アクセストークンが、アサーションを受け付けられる時刻より後まで有効にならないようにする（draft-02 §5 の SHOULD NOT）。
[^12]: 設定の `accessTokenFormat` に従って、アクセストークンの発行方式を選ぶ（既定は JWT）。
[^13]: 新しいトークンには、登録された鍵のうち最初の鍵で署名する（`SigningKeyProvider` の決まり）。
[^14]: `aud` は、求められたリソースだけにする（draft-02 §5 の SHOULD）。
[^15]: アクセストークンのレコードを保存し、イントロスペクションと失効のエンドポイントが読めるようにする。レコードも、登録と `sub` の組で Agent を表す（draft-02 §4 の MUST）。
[^16]: 200 でトークンレスポンスを返す。リフレッシュトークンは入れない（draft-02 §5 の MUST NOT）。ID トークンも入れない。
[^17]: `WagDraft02Error` を、RFC 6749 §5.2 の形の 400 のエラーにして投げる。`error_description` は、誰が対処すべきかで始まる（draft-02 §7 の SHOULD）。対処すべき側のリンクが設定にあれば、`error_uri` に入れる（draft-02 §7 の SHOULD）。

## readWagDraft02Request

WAG のトークンリクエストを読み、アサーションを復号して返す。

アサーションの `typ` が `oauth-wag+jwt` であることも確かめる（draft-02 §6.1 の MUST）。
署名はまだ確かめていない。ここで読むヘッダーの `typ` は、どの機能が処理するかを決めるためにだけ使う。

WAG として読めないリクエスト（`assertion` がない、JWS として読めない、`typ` がほかの値）は、有効な機能の中に `jwt-bearer` を受けるほかの機能（`id-jag`）があれば、`undefined` を返してそこへ渡す。
なければ、読めなかった理由の `WagDraft02Error` をそのまま投げる。

@throws {WagDraft02Error} `invalid_request`、`invalid_grant`: WAG として読めず、`jwt-bearer` を受けるほかの機能もないとき
@spec WAG draft-02 §6.1
@spec RFC 7523 §2.1
