# @maronn-openid-connect/experimental

## 0.0.26

### Patch Changes

- 8258bd0: 生成するコードと、パッケージの型定義から、コメントを取り除いた。動きは変わらない。
  
  - **生成コードの変更**：`generate` と `setup` が書くファイルに入るコメントは、ステップの印（`// [step-id] Label — Spec`）と、ツールが読む指示（`// eslint-disable-next-line` など）だけになった。関数の説明、ファイルの先頭の説明、文の説明は入らない。`--update` で生成し直すと、生成した後に変えていないファイルは、コメントの無いものに置き換わる。
  - `db/stores.ts` の先頭のコメントに書いていた、書き換えるときに保つ動きは、README の「stores.ts を書き換えるときに保つ動き」に移した。
  - `@maronn-openid-connect/experimental` と `@maronn-openid-connect/google-login` の型定義（`.d.ts`）に JSDoc が入らなくなった。エディターで関数にカーソルを合わせても、説明は出ない。
  - `maronn-oidc explain` が表示する関数の説明と仕様の節は、これまでと同じである。
- ee8412f: デバイス認可グラント（`device-authorization-grant`）から、ログインの失敗を数える処理を消した。生成する OP が、`/device` のログインにも `/login` を使うようになったためである。
  
  - `recordDeviceLoginFailure()` と、`DeviceAuthorizationRecord` の `loginAttempts` は無くなった。以前の CLI で生成した `/device` のコードはこの関数を import しているので、CLI も新しくして生成し直す。
  - `approveDeviceAuthorization()` に、承認した人のログインで使った方式を `amr` で渡せるようにした。値は `processDeviceCodeGrant()` の結果の `amr` で受け取れる。

## 0.0.25

### Patch Changes

- 9ed1b62: experimental と google-login は、`@maronn-openid-connect/core` に依存しなくなった。
  peerDependencies から core を外したので、core のバージョンを気にせずに入れられる。
  公開している関数の名前、引数、戻り値は変わらない。
  
  - experimental は、使う core の関数と型の写しを、パッケージの中（`src/internal/`）に持つ。写しは `exports` に載せないので、import できない。
  - ID-JAG の発行（`resolveIdJagSubjectFromRefreshToken()`）は、写した `TokenError` と、`name` が `'TokenError'` の例外を、`invalid_request` に替える。渡したリゾルバが core の `TokenError` を投げたときも、これまでどおり `invalid_request` で拒否する。
  - google-login は、nonce を、core と同じく Web Crypto の `crypto.getRandomValues()` で作る。nonce の長さと文字の種類は変わらない。
- 154091c: README のインストールのコマンドと JSDoc から、`@maronn-openid-connect/core` というパッケージの名前を消した。core は npm で配るのをやめ、CLI が生成するコードの `core/` に core のソースを写すためである。パッケージのコードは変わらない。

## 0.0.24

### Patch Changes

- c21fa99: peer dependency の `@maronn-openid-connect/core` の下限を 0.14.1 に上げた。
  次に出す core 0.14.1 だけを相手にビルドとテストをしているため。

## 0.0.23

### Patch Changes

- 9c8d556: RP-Initiated Logout は、CLI が実装を `features/rp-initiated-logout/`（Next.js は `_oidc-provider/features/rp-initiated-logout/`）に生成します。`parseEndSessionRequest()` と `extractIdTokenHintAudience()` は `end-session-request.ts` に、`decideLogoutFlow()` は `decision.ts` に、`resolvePostLogoutRedirect()` は `redirect.ts` に、名前と振る舞いを変えずに生成されます。
  
  旧版の `@maronn-openid-connect/experimental` で提供していた `/rp-initiated-logout` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。

## 0.0.22

### Patch Changes

- 9f0aa2d: core 0.14.0（mTLS のクライアント認証の結果を受け取る `ClientAuthContext.mutualTls`、`readJwkCertificateChain()` など）と組み合わせてビルド・テストするパッケージとして、core の peerDependencies の下限を `>=0.14.0 <1.0.0` に上げる。リリース契約に従い、experimental と google-login の互換性情報を core と同時に公開する。
  
  experimental は、core 0.14.0 の API を使う次の変更を含む。
  
  - PAR エンドポイントの `handlePushedAuthorizationRequest()` と `resolveParClient()` のコンテキストに `mutualTls` を加え、core の `extractClientCredentials()` に渡す。
  - 動的クライアント登録は、`jwks` の鍵の `x5c`（RFC 7517 §4.7）が読める形なら、その `x5c` を鍵に残して登録し、201 のレスポンスにも返す。これまでは `x5c` を必ず落としていた。読めない形の `x5c` は、これまでどおり鍵から落とす。
- 60926fb: CLI の `--fapi2` で既存の認証、PAR、PKCE、mTLS、DPoP などの設定をまとめて選べます。`--enable request-object,jarm` を加えると、PAR の署名付き要求と署名付きの認可応答が必須になります。PS256 の検証に対応し、JARM と署名付き照会に ES256 を選べるようにしました。通常の生成では従来の選択を保ちます。認可応答は登録済みクエリの符号化を保持し、DPoP の有効期間と要求オブジェクトの未対応の JOSE ヘッダーも検証します。
  
  PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。
  
  旧版の `@maronn-openid-connect/experimental` で提供していた `/par`、`/jarm`、`/jwt-introspection-response`、`/dynamic-client-registration`、`/ciba` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。

## 0.0.21

### Patch Changes

- fe9101b: `@maronn-openid-connect/experimental/wag-draft-02` を追加した。
  Workload Authorization Grant（draft-carleton-workload-authz-grant-02、IETF の個人ドラフトの第 2 版）の、認可サーバーの役割の検証である。
  CLI の `--enable wag-draft-02` が生成するトークンエンドポイントのステップが使う。
  
  - アサーションの検証を、一つずつ呼べる関数に分けて公開する。リクエストの解析（`parseWagDraft02Params`）、アサーションの復号と `typ` の確認（`decodeWagDraft02Assertion`）、登録の一覧の検査と照合（`validateWagDraft02Registrations`、`matchWagDraft02Registration`）、署名の検証（`verifyWagDraft02Signature`）、クレームの検証（`validateWagDraft02Claims`）、リソース・スコープ・有効期間の決定（`resolveWagDraft02Resource`、`resolveWagDraft02Scope`、`resolveWagDraft02ExpiresIn`）、Agent を表す値（`wagDraft02AgentSubject`）である。
  - エラーは `WagDraft02Error` で、エラーコードと、対処すべき側（認可サーバーの管理者か、プラットフォームか）を持つ。`errorDescription` は対処すべき側で始まる。
  - 持つのは認可サーバーの役割だけである。Workload Authorization Grant の発行（Workload Identity Provider の役割）と、リソースサーバーの役割は持たない。
  - 版を取り違えないよう、公開する名前はすべて `wag-draft-02`（`WagDraft02` / `WAG_DRAFT_02`）を含む。ドラフトが改版されたら、別の入口として追加する。

## 0.0.20

### Patch Changes

- df0db0a: core 0.12.1（リクエストオブジェクトの `response_mode` を使う修正）と組み合わせてビルド・テストするパッケージとして、core の peerDependencies の下限を `>=0.12.1 <1.0.0` に上げる。リリース契約に従い、experimental と google-login の互換性情報を同時に公開する。
- ae4ad91: core 0.13.0（`SessionResolver` と `resolvePromptNoneSession()` の型引数）と組み合わせてビルド・テストするパッケージとして、core の peerDependencies の下限を `>=0.13.0 <1.0.0` に上げる。リリース契約に従い、experimental と google-login の互換性情報を core と同時に公開する。

## 0.0.19

### Patch Changes

- 54e642a: core 0.12.0 と組み合わせてビルド・テストするパッケージとして、core の peerDependencies 下限を `>=0.12.0 <1.0.0` に更新する。リリース契約に従い、experimental と google-login の互換性情報を同時に公開する。

## 0.0.18

### Patch Changes

- `packages/experimental/src` の変更をリリースする。experimental のバージョンは変更内容に関わらず patch を 1 つ上げるだけに固定しており、未リリースの変更が複数たまっている場合も 1 回の patch に吸収する。
  
  このリリースに含まれる変更:
  
  - packages/experimental/src/ciba/backchannel-authentication-request.ts
  - packages/experimental/src/device-authorization-grant/device-authorization-request.ts
  - packages/experimental/src/device-authorization-grant/index.ts
  - packages/experimental/src/par/par-request.ts

## 0.0.17

### Patch Changes

- 4aa963a: クライアントシークレットをハッシュで登録できるようにし、クライアントごとに要求できる scope を制限できるようにする
  
  クライアントの登録内容に、任意の項目を 2 つ追加する。
  どちらも登録しなければ、これまでと同じ挙動になる。
  
  - **core: `TokenClientInfo.clientSecretHash` を追加した**。`hashClientSecret(clientSecret)` の戻り値（`sha256:` に続けて、SHA-256 ダイジェストを base64url で表したもの）を登録すると、`verifyClientSecret()` は提示された client_secret のハッシュを登録値と定数時間で比較する（RFC 6819 §5.1.4.1.3）。`clientSecret` と両方を登録した場合は `clientSecretHash` だけを照合に使う。部品関数として `hashClientSecret()` と `verifyClientSecretHash()` を公開した
  - **core: `ClientInfo.allowedScopes` と `validateClientScope()` を追加した**。`validateClientScope(scope, allowedScopes, redirectUri, state)` は、登録された一覧に無い scope を `invalid_scope` で拒否する（RFC 7591 §2 のクライアントメタデータ `scope`）。`allowedScopes` が `undefined` のクライアントは制限しない
  - **cli: 生成される認可エンドポイントが `validateClientScope()` を呼ぶ**。`applyOfflineAccessPolicy()` の後に置いているため、許可条件を満たさず無視された `offline_access` は `invalid_scope` にならない。`config.ts` の `RegisteredClient` の説明に 2 つの項目を追記し、契約テストに `clientSecretHash` と `allowedScopes` のケースを追加した
  
  クライアント認証を行う生成コードと experimental のエンドポイントはすべて `verifyClientSecret()` を呼んでいるため、`clientSecretHash` で登録したクライアントはどのエンドポイントでも認証できる。
  `allowedScopes` を検査するのは認可エンドポイントだけで、device authorization grant と CIBA のリクエストエンドポイントは検査しない。
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。
- 7d06ac2: core 0.11.0 のリリースに合わせて `@maronn-openid-connect/core` の peer range 下限を `>=0.11.0` へ上げる（RELEASE.md「peer range は『下限』を宣言する」）。

## 0.0.16

### Patch Changes

- 9b8d022: Hybrid Flow（OIDC Core 1.0 §3.3）の `response_type=code id_token`、`code token`、`code id_token token` に答えるための部品関数を追加する
  
  - `HYBRID_RESPONSE_TYPES` と `isHybridResponseType` を追加する。`AuthorizationResponseType` にこの 3 つの値が加わり、`validateResponseType` の最後の引数に `HYBRID_RESPONSE_TYPES` を加えて渡すと受け付ける
  - `requireHybridNonce` を追加する。認可エンドポイントが ID Token を返す `code id_token` と `code id_token token` では `nonce` を必須にし（§3.3.2.11）、返さない `code token` では Authorization Code Flow と同じく任意のままにする
  - `validateHybridResponseMode` を追加する。`response_mode=query` と、OP がその要求に答えない応答モードを `invalid_request` で拒否する（OAuth 2.0 Multiple Response Type Encoding Practices §5）
  - `buildHybridResponseParameters` を追加する。認可コードと、発行した ID Token と Access Token を載せた認可レスポンスのパラメータを組み立てる（§3.3.2.5）
  - `computeCHash` を追加し、`buildIdTokenPayload` に `cHash` を渡せるようにする。認可コードと一緒に返す ID Token の `c_hash` を、`at_hash` と同じ求め方で計算する（§3.3.2.11）
  - `returnsScopeClaimsInIdToken` は、`code` を含む response_type に false を返すようになる。認可コードはトークンエンドポイントで Access Token になり、scope のクレームは UserInfo エンドポイントが返すためである（§5.4）。これまでは `code id_token` に true を返していた

## 0.0.15

### Patch Changes

- 16f795b: クライアントが用途ごとに登録した公開鍵を引く `ClientKeyResolver` を追加し、1 つのクライアントに複数のクライアント認証方式を登録できるようにする
  
  - クライアントの認証方式は、使ってよい方式の一覧 `TokenClientInfo.tokenEndpointAuthMethods` で登録する。`client_secret_basic` と `client_secret_post` を並べると、どちらの方式でも同じシークレットで認証できる。省略すると `['client_secret_basic']` になり、`['none']` は public client を表す。`none` をほかの方式と並べた登録は、public client かどうかが決まらないので例外を投げる。`validateClientAuthMethod()` は、使われた方式が一覧のどれかであれば通す。方式の型 `ClientAuthMethod`、一覧を返す `selectRegisteredClientAuthMethods()`、public client かどうかを返す `isPublicTokenClient()`、照合だけを行う `validateClientAuthMethodAllowed()` も追加した
  - クライアントが用途ごとに登録した公開鍵を返す `ClientKeyResolver`（`findClientKeys(clientId, purpose)`）と、用途の型 `ClientKeyPurpose` を追加した。用途は鍵を使う処理の名前で、`request_object`（署名付き Request Object、OIDC Core 1.0 §6.3.2）、`private_key_jwt`（OIDC Core 1.0 §9）、`dpop`（RFC 9449）などの文字列で、ほかの用途も足せる。鍵を使う処理は、保存先を知らずに自分の用途の鍵だけを受け取る。core で鍵を受け取るのは `resolveRequestObjectParams()` だけで、private_key_jwt と DPoP の検証は持たない
  - クライアントごとの「用途から JWK Set への対応」（`ClientKeysByPurpose`）を返す関数から `ClientKeyResolver` を作る `createClientKeyResolver()` を追加した。呼ばれるたびにその関数を呼ぶので、返す鍵を変えれば次の呼び出しから効く
  
  ## 破壊的変更
  
  - **core: `TokenClientInfo.tokenEndpointAuthMethod` を削除した**。認証方式は一覧の `tokenEndpointAuthMethods` で登録する。`tokenEndpointAuthMethod: 'client_secret_post'` は `tokenEndpointAuthMethods: ['client_secret_post']` に、public client の `tokenEndpointAuthMethod: 'none'` は `tokenEndpointAuthMethods: ['none']` になる
  - **core: `selectRegisteredClientAuthMethod()` と `validateClientAuthMethodMatch()` を削除した**。一覧を返す `selectRegisteredClientAuthMethods()` と、一覧と照合する `validateClientAuthMethodAllowed()` を使う。public client かどうかは `isPublicTokenClient()` で確かめる。登録していない方式を使ったリクエストの `error_description` は `Client authentication method is not registered for the client` になった
  - **core: `ClientInfo.jwks` を削除した**。クライアントの公開鍵はクライアント情報に入れず、鍵を使う処理が `ClientKeyResolver` から用途ごとに引く。`resolveRequestObjectParams()` は第 2 引数のクライアントを受け取らず、`request_object` の用途の鍵を `options.jwks` で受け取る
  - **core: `requireConfidentialIntrospectionCaller()` は、クライアントの `tokenEndpointAuthMethods` を見る**
  - **experimental: Dynamic Client Registration の `DynamicallyRegisteredClient` は、`tokenEndpointAuthMethod` の代わりに `tokenEndpointAuthMethods` を持つ**。登録時の `token_endpoint_auth_method` を 1 つだけ入れた一覧で、登録応答の `token_endpoint_auth_method` はその値になる
  
  experimental の CIBA、Token Exchange、ID-JAG は、public client を `isPublicTokenClient()` で判定する。google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。
- eb08dd6: Implicit Flow（OIDC Core 1.0 §3.2）の `response_type=id_token token` と `id_token` を検証し、認可レスポンスを組み立てる関数を追加する
  
  - `response_type` の値を比べる関数を追加した。`normalizeResponseType()` は値を `code`、`id_token`、`token` の順に並べ直す（値の順序は問わない。OAuth 2.0 Multiple Response Type Encoding Practices §1.2）。`responseTypeIncludes()` は値を含むかを、`isImplicitResponseType()` は Implicit Flow の response type かを、`defaultResponseModeOf()` は既定の応答モード（トークンを返す response type はフラグメント。同 §2.1 / §3 / §5）を返す。型 `AuthorizationResponseType` と定数 `IMPLICIT_RESPONSE_TYPES` も追加した
  - Implicit Flow の要求が満たすべき条件を確かめる `requireNonce()`（`nonce` は必須）、`validateImplicitResponseMode()`（`response_mode=query` を拒否する）、`validateImplicitRedirectUri()`（https か、public client のループバックの http に限る）と、レスポンスを組み立てる `returnsScopeClaimsInIdToken()`、`buildImplicitResponseParameters()`、`buildFragmentResponseUrl()` を追加した
  - `validateResponseType()` と `validateSupportedResponseType()` は、OP が答える response type の一覧を最後の引数で受け取る。既定は `['code']` で、これまでと同じく `code` だけを受け付ける。クライアントの登録と Request Object の `response_type` は、値の順序を問わずに照合する
  - `applyOfflineAccessPolicy()` は、認可コードを返さない response type の要求から、許可条件のコールバックに関わらず `offline_access` を取り除く（OIDC Core 1.0 §11）
  - `AccessTokenInfo` に `transactionId` を追加した。認可コードを経ずに発行したトークン（Implicit Flow）が、どのトランザクションから出たかを表す
  
  ## 破壊的変更
  
  - **`ValidatedAuthorizationRequest.responseType` の型**：`'code'` から `AuthorizationResponseType`（`'code' | 'id_token' | 'id_token token'`）に広がった。`validateResponseType()` と `validateSupportedResponseType()` の戻り値の型も同じである。`'code'` を前提にした代入や比較は、型を `AuthorizationResponseType` にするか、`responseTypeIncludes(responseType, 'code')` で分ける
  
  experimental と google-login は、core の minor リリースに合わせた同時リリースのみで、機能変更はない。
- 61248a4: `claims` リクエストパラメータの `id_token` メンバー（OIDC Core 1.0 §5.5）で個別に要求されたクレームを、ID Token の payload に加える `applyRequestedIdTokenClaims()` を追加する
  
  - `applyRequestedIdTokenClaims(payload, userClaims, claims)` は、`buildIdTokenPayload()` が組み立てた payload に、`claims.id_token` が要求するクレームを End-User のクレームから足した新しい payload を返す。`value` / `values` を指定したクレームは実値が一致するときだけ足し、値の無いクレームと一致しないクレームはエラーにせず省く（§5.5.1）
  - ID Token 自身のクレーム（`iss` / `sub` / `aud` / `exp` / `iat` / `auth_time` / `nonce` / `acr` / `amr` / `azp` / `at_hash` / `c_hash`）は End-User のクレームから取らず、payload がすでに持つクレームも置き換えない。`acr` の要求はこれまでどおり `resolveAcrAmr()` が扱う（§5.5.1.1）
  
  experimental と google-login は、core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.0.14

### Patch Changes

- d61fb97: 認可リクエストの `acr_values` を検証するステップ関数を追加し、アクセストークンとイントロスペクションで `acr` を扱えるようにする
  
  - ステップ関数 `validateAcrValuesParameter()` を追加した。`acr_values`（OIDC Core 1.0 §3.1.2.1）は省略してよく、空文字と空白だけの値は省略として扱う。空白区切りの各値が RFC 6749 §3.3 の scope-token と同じ文字（`"` と `\` を除く、表示できる ASCII 文字）だけでできていなければ `invalid_request`（redirectable）で拒否し、通れば優先順を保ったまま 1 つの空白で連結し直した値を返す。値を分ける `parseAcrValues()` と、各値の構文を検査する `validateAcrValues()` も個別に呼べる
  - 要求された acr 値のうち最も優先する値（先頭の値）を返す `selectPreferredAcr()` を追加した。AcrResolver を使わずに、要求された値を acr にするときに使う
  - `buildAccessTokenPayload()` の入力に `acr` を追加した。指定すると、アクセストークンの payload に `acr` クレーム（RFC 9068 §2.2.1）が入る。`AccessTokenPayload` にも `acr` を足した
  - `AccessTokenInfo.acr` を追加した。`buildIntrospectionResponse()` は、アクセストークンに保存された `acr` をレスポンスに含める（RFC 9470 §6.2）
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.0.13

### Patch Changes

- e9e6305: client_secret をハッシュで登録できるようにし、クライアントに登録した scope を検証できるようにする
  
  - `TokenClientInfo.clientSecretHash` を追加した。client_secret の SHA-256（base64url、パディング無し）を登録すると、`verifyClientSecret()` は提示された client_secret のハッシュをこの値と定数時間で比べ、`clientSecret` は使わない。DB に client_secret を平文で置かずに済む
  - 登録する値を作る `hashClientSecret()` と、照合だけを行うステップ関数 `verifyClientSecretHash()` を追加した。`verifyClientSecretHash()` は client_secret が提示されていなければ、空文字のハッシュが登録されていても通さない
  - `ClientInfo.scope` と `TokenClientInfo.scope`（RFC 7591 §2 の `scope`。クライアントが要求してよい scope の一覧）を追加した。省略したクライアントには制限を掛けない
  - 一覧に無い scope の要求を `invalid_scope` で拒否するステップ関数 `validateClientScope()` と、一覧に無い scope を返す `findUnregisteredClientScopes()` を追加した
  - `completeAuthTransaction()` が返す `AuthorizationResponseParams` に `transactionId` を加え、`createAuthorizationCode()` / `buildAuthorizationCodeData()` はそれを `AuthorizationCodeData.transactionId` へ引き継ぐ。ストアは、どの認可リクエストから発行したコードかを記録できる。`transactionId` は認可レスポンスのパラメータではないので、リダイレクト URL には載せない
  
  SHA-256 は速いハッシュなので、短い値や推測できる値は総当たりで元に戻される。`clientSecretHash` を使うクライアントの client_secret は、CSPRNG で作った十分長い値にすること。
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.0.12

### Patch Changes

- `packages/experimental/src` の変更をリリースする。experimental のバージョンは変更内容に関わらず patch を 1 つ上げるだけに固定しており、未リリースの変更が複数たまっている場合も 1 回の patch に吸収する。
  
  このリリースに含まれる変更:
  
  - packages/experimental/src/ciba/ciba-grant.ts
  - packages/experimental/src/ciba/errors.ts
  - packages/experimental/src/ciba/index.ts
  - packages/experimental/src/par/par-request.ts

## 0.0.11

### Patch Changes

- a9dffec: 後方互換のために残していた実装を削除する
  
  core はステップ関数を導入したとき、既存の呼び出し元を壊さないよう、ステップ関数を順に呼ぶだけの合成関数を「後方互換の合成 API」として残していた。
  CLI 生成コードはステップ関数の導入と同時に各ステップを直接呼び出す形へ移っており、合成関数を必要としていたのは導入前からの呼び出し元だけである。
  一般展開を予定していないため、合成関数とそのほかの互換用の分岐を削除する。
  
  ## 破壊的変更
  
  - **core: 合成関数を削除した**。`validateAuthorizationRequest` / `validateTokenRequest` / `validateAuthorizationCodeGrant` / `validateRefreshTokenGrant` / `authenticateClient` / `checkPromptNone` / `generateTokenResponse` / `handleUserInfoRequest` / `handleIntrospectionRequest` / `handleRevocationRequest` と、それらだけが使っていた型（`ValidateAuthorizationRequestOptions` / `TokenRequestContext` / `PromptNoneOptions` / `TokenResponseOptions` / `TokenResponse` / `GenerateTokenResponseResult` / `UserInfoRequestContext` / `IntrospectionRequestContext` / `RevocationRequestContext`）を削除した。`ClientAuthContext` からは `clientResolver` を外した。代わりに各ステップ関数を CLI 生成コードと同じ順に呼び出す
  - **core: `createAuthTransaction()` の第 3 引数はオプションオブジェクト（`{ ttlMs?, bindingHash? }`）だけを受け取る**。TTL を数値で渡すシグネチャを削除した
  - **core: `validateTransactionBinding()` は `bindingHash` を持たないトランザクションを `invalid_transaction_binding` で拒否する**。束縛の導入前に発行されたトランザクションを検証せずに通す分岐を削除した
  - **cli: 生成コードの `ProviderConfig.authorizationErrorRedirectPath` を削除した**。以前の Next.js 出力が自前のエラー画面へ 303 するために使っていたフックで、現在の生成物はどれも使っていない。非リダイレクトの認可エラーの見せ方は `pages/errors.ts` の `renderAuthorizationErrorPage()` で変える
  - **cli: Hono の再生成時に、以前の CLI が出力した `.ts` の画面ファイルを一覧して警告する処理を削除した**
  - **experimental: `validatePushedAuthorizationParams()` は core のステップ関数を直接呼び、戻り値は `void` になった**。オプションの型は `PushedAuthorizationValidationOptions`（`allowNonPkceAuthorizationCodeFlow` / `maxClaimsParameterLength`）で、`PushedAuthorizationRequestContext.validationOptions` もこの型になる。PAR は Request Object と併用しないため、`request` パラメータはパースせず `invalid_request` で拒否する
  
  google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.0.10

### Patch Changes

- e7ffeb5: 署名鍵を鍵の配列だけで扱い、配列の先頭の鍵で署名する
  
  これまで `SigningKeyProvider` は、新しい署名に使う鍵を返す `getSigningKey()` と、JWKS で公開する鍵セットを返す任意の `getSigningKeys()` の 2 つを持っていた。`getSigningKeys()` は鍵ローテーションと複数アルゴリズム（RS256 + ES256）に対応するために後から足した任意メソッドで、実装しないプロバイダは `getRegisteredSigningKeys()` が `[await getSigningKey()]` にフォールバックしていた。生成コードもこれに合わせて単一鍵のコンテキスト（`privateKey` / `idTokenPrivateKey` / `userinfoPrivateKey` など）と鍵配列（`signingKeys` / `idTokenSigningKeys` / `userinfoSigningKeys`）を両方持ち、各ルートに「鍵配列が空なら単一鍵を使う」分岐があった。同じ鍵を 2 つの経路で表すため読みにくく、デバイスコードグラントや JARM が鍵配列ではなく単一鍵で署名してしまう不具合の原因にもなっていた。
  
  鍵は配列だけで表し、役割は配列の順序で決める。
  
  - 配列の先頭の鍵で新しいトークン（アクセストークンなど、alg を指定されない署名）に署名する
  - 2 本目以降はローテーション済みの鍵や別アルゴリズムの鍵として JWKS で公開する。ID Token / UserInfo / JARM など alg が決まっている署名は、従来どおり `selectSigningKeyByAlg()` で鍵セットから alg に合う鍵を選ぶ
  - ローテーションでは新しい鍵を先頭に置き、古い鍵はそれで署名したトークンが失効するまで後ろに残す
  
  ## 破壊的変更
  
  - **core: `SigningKeyProvider` は `getSigningKeys(): Promise<SigningKey[]>` だけになった**。`getSigningKey()` は削除した
  - **core: `getRegisteredSigningKeys()` を削除した**。`provider.getSigningKeys()` を直接呼ぶ
  - **core: 鍵配列の並びを「古い → 新しい」から「新しい（署名に使う鍵）→ 古い」に変えた**。`selectSigningKeyByAlg()` は同じ alg の鍵が複数あるとき、末尾ではなく先頭に近い鍵を選ぶ
  - **core: `createCachedSigningKeyProvider()` は `getSigningKeys()` だけをキャッシュする**
  - **CLI 生成コード: リクエストコンテキストの単一鍵の変数を削除した**（`privateKey` / `publicJwk` / `keyId` / `idTokenPrivateKey` / `idTokenPublicJwk` / `idTokenKeyId` / `userinfoPrivateKey` / `userinfoPublicJwk` / `userinfoKeyId`）。鍵は `signingKeys` / `idTokenSigningKeys` / `userinfoSigningKeys` から読む
  - **CLI 生成コード: 空の鍵配列を返すプロバイダを拒否する**。鍵の読み込み時に `validateSigningKeySet()` が例外にし、エンドポイントは 503（`Failed to load signing key`）を返す
  - **CLI 生成コード（Next.js）: `SigningKeySet` を `{ active, registered }` から、先頭の鍵で署名する配列 `[SigningKey, ...SigningKey[]]` に変えた**。`keys.general.active` は `keys.general[0]` に、`keys.general.registered` は `keys.general` になる
  - **CLI 生成コード: JWKS で kid の無い鍵を 1 本だけ公開するとき、末尾ではなく先頭（最新）の鍵を選ぶ**
  
  ## 移行方法
  
  `getSigningKey()` を実装しているプロバイダは、署名に使う鍵を先頭にした配列を返す `getSigningKeys()` に置き換える。
  
  ```ts
  // 変更前
  const provider: SigningKeyProvider = {
    async getSigningKey() {
      return currentKey;
    },
    async getSigningKeys() {
      return [previousKey, currentKey];
    },
  };
  
  // 変更後
  const provider: SigningKeyProvider = {
    async getSigningKeys() {
      return [currentKey, previousKey];
    },
  };
  ```
  
  CLI で生成したコードは再生成する。
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.0.9

### Patch Changes

- ed8c5a5: core 0.4.1 との同時リリース。core peer range の下限を >=0.4.1 へ更新。

## 0.0.8

### Patch Changes

- 3c4b423: `--enable rp-initiated-logout` で OpenID Connect RP-Initiated Logout 1.0 の end_session_endpoint を生成できるようにする。生成 OP に `GET|POST /logout` と確認画面の承認先 `POST /logout/approve` が追加され、discovery が `end_session_endpoint` を公表する。有効な `id_token_hint` が現在のセッションの End-User を指す場合は即時ログアウトし、それ以外は確認画面を挟む（RP-Initiated Logout 1.0 §2）。リダイレクトは `rpInitiatedLogoutConfig.postLogoutRedirectUris` に登録した URI との完全一致時のみ行い、`state` をそのまま返す（§3）。experimental には subpath export `@maronn-openid-connect/experimental/rp-initiated-logout`（end_session リクエストの正規化・ヒント audience 抽出・ログアウト分岐判定・リダイレクト解決の純関数群）が加わる。未指定時の生成コードは変更されない。
- 9df8d94: introspection エンドポイントで public client の client_id 単独提示を拒否する
  
  これまで生成 OP の introspection ルートは token エンドポイントと同じクライアント認証パイプラインを使っており、`token_endpoint_auth_method: 'none'` で登録されたクライアントは「資格情報を提示していないこと」の確認だけで通過していた。public client の client_id は公開情報なので、これを認証済み呼び出し元として扱うと誰でもトークンを走査できる（RFC 7662 §2.1 は呼び出し元の認可を要求し、RFC 9701 §5 は未認証リクエストの拒否を MUST とする）。
  
  - core に導入ステップ関数 `requireConfidentialIntrospectionCaller` を追加した。登録方式が `'none'` のクライアントを `invalid_client`（401 + `WWW-Authenticate: Basic realm="Client Authentication"`）で拒否し、それ以外（既定の `client_secret_basic` を含む）は通す
  - CLI が生成する introspection ルートは、クライアント認証パイプラインの直後・トークン解決の前にこのステップを呼ぶ。`--enable jwt-introspection-response` の JWT 経路もこの拒否より後にあるため、Accept ヘッダーで迂回できない
  - revocation ルートは変更していない（RFC 7009 §2.1 は public client が自分のトークンを失効させることを正当に許す）
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.0.7

### Patch Changes

- 6f9d886: `--enable ciba` で OpenID Connect Client-Initiated Backchannel Authentication（CIBA Core 1.0、Poll モード）を生成できるようにする。バックチャネル認証エンドポイント（`POST /backchannel_authentication`）、OP がホストする認証デバイス UI（`GET /ciba` / `POST /ciba/login` / `POST /ciba/approve`）、トークンエンドポイントの `urn:openid:params:grant-type:ciba` grant 分岐、discovery の `backchannel_token_delivery_modes_supported: ["poll"]` と `backchannel_authentication_endpoint` を追加する。experimental には subpath export `@maronn-openid-connect/experimental/ciba`（リクエスト処理・認証デバイス UI のステップ関数・ポーリング状態機械・ストア契約）が加わる。未選択時の生成出力は、conformance.test.ts の default-off 契約テストを除き従来と同一。
- 9f15718: core の minor リリースに合わせて publish し、core peer range の下限を `>=0.3.0` へ上げる
  
  experimental 自体の実装は変えていない。`invalid_request_object` の追加で core が 0.3.0 へ上がるため、RELEASE.md「peer range は『下限』を宣言する」に従って下限を追随させた。experimental はモノレポ内の core だけを相手にビルド・テストされるので、それより古い core を下限に残すと一度も試していない組み合わせを「動く」と宣言することになる。あわせて RELEASE.md「core の minor / major では experimental も一緒にリリースする」に従い、広い peer range のまま core だけが先に進む状態を作らないためのペアリングでもある。
- 2eea313: `--enable jwt-introspection-response` で JWT Response for OAuth Token Introspection（RFC 9701）を生成できるようにする。イントロスペクションエンドポイントは、`Accept: application/token-introspection+jwt` を明示したリクエストに対してのみ、RFC 7662 の応答を `token_introspection` クレームへ封入し `typ: token-introspection+jwt`・RS256 で署名した JWT で返す。JWT 応答の経路には RFC 9701 §3 の呼び出し元 audience 制限（発行先本人または `aud` 記載先以外には `{"active": false}`）を適用し、discovery に `introspection_signing_alg_values_supported: ["RS256"]` を広告する。`Accept` を明示しないリクエストへの JSON 応答と、未選択時の生成出力は従来とバイト同一。`--disable introspection` との併用は生成時にエラーとして拒否する。experimental には subpath export `@maronn-openid-connect/experimental/jwt-introspection-response`（Accept 判定・audience 制限・応答 JWT 生成）が加わる。

## 0.0.6

### Patch Changes

- 6e2e8a4: core の minor リリースに合わせて publish する

  experimental 自体の実装は変えていない。RELEASE.md「core の minor / major では experimental も一緒にリリースする」に従い、広い peer range のまま core だけが先に進む状態（公開済みの古い experimental が、まだ組み合わせて検証していない core を受け入れる状態）を作らないためのペアリングである。

## 0.0.5

### Patch Changes

- `packages/experimental/src` の変更をリリースする。experimental のバージョンは変更内容に関わらず patch を 1 つ上げるだけに固定しており、未リリースの変更が複数たまっている場合も 1 回の patch に吸収する。

  このリリースに含まれる変更:

  - packages/experimental/src/token-exchange/index.ts
  - packages/experimental/src/token-exchange/token-exchange-request.ts

## 0.0.4

### Patch Changes

- 06ad02d: OAuth 2.0 Device Authorization Grant (RFC 8628) を `@maronn-openid-connect/experimental/device-authorization-grant` として追加しました。

  ブラウザを持たない・文字入力が困難なデバイス（スマート TV / CLI ツール / IoT 機器）を、別デバイスのブラウザで認可するグラントです。`redirect_uri` が登場しないため、リダイレクト起点の攻撃面を持ちません。

  - `processDeviceAuthorizationRequest`: RFC 8628 §3.1 / §3.2 のデバイス認可エンドポイント処理。`validateDeviceGrantAllowed` / `validateDeviceAuthorizationScope` / `applyOfflineAccessPolicy` / `createDeviceAuthorizationRecord` / `buildDeviceAuthorizationResponse` の合成で、ステップ関数を個別に呼べば検証の差し替え・削除ができます
  - `generateUserCode` / `normalizeUserCode` / `generateUniqueUserCode`: §6.1 の base-20 文字種 `BCDFGHJKLMNPQRSTVWXZ` から 8 文字を rejection sampling（modulo bias 回避）で生成し、既存 pending レコードとの衝突を確認して再生成します
  - `findPendingRecordByUserCode` / `issueVerificationBinding` / `validateVerificationBinding` / `validateVerificationCsrfToken` / `recordDeviceLoginFailure` / `approveDeviceAuthorization` / `denyDeviceAuthorization`: §3.3 の検証 UI が呼ぶステップ関数群
  - `processDeviceCodeGrant` / `evaluateDeviceCodeState`: §3.5 の状態機械。`expired_token` → `slow_down`（レコードの interval を +5）→ `authorization_pending` → `access_denied` → 承認済み（atomic な `consume` による単回使用）の順で評価します。`now` を注入して期限・interval の境界をテストできます
  - `DeviceAuthorizationStore`: `save` / `findByDeviceCode` / `findByUserCode` / `update` / `delete` / `consume` の 6 メソッド契約。`consume` の atomic 要件と、期限切れレコードの自主破棄の猶予を型コメントに明記しています
  - `DeviceAuthorizationError` / `DeviceVerificationError`: 前者は RFC 8628 §3.5 が登録した 4 コードと RFC 6749 §5.2 の既存値のみを扱い常に 400、後者は検証 UI の 401 / 403 を表します

  **ブラウザバインディングが CSRF 防御の主役です。** `user_code` はフロー開始者（＝攻撃者になり得る主体）が設計上必ず知っている識別子なので、レコード紐付きの CSRF トークンだけでは承認強要もログイン CSRF も防げません。`issueVerificationBinding` が発行する bindingSecret の生値はブラウザの HttpOnly Cookie にのみ置き、レコードには SHA-256 ハッシュだけを保存します。

  依存は `@maronn-openid-connect/core` の公開 API（`generateRandomString` / `sanitizeErrorDescription`）のみで、他の Experimental 機能とはコードを共有していません。

  **Experimental であり、API はマイナーリリースでも破壊的に変更されることがあります。** `scope` は必須かつ `openid` 必須（RFC 8628 §3.1 の scope 省略には非対応）、`nonce` / `prompt` / `resource` などのパラメータは受け付けず、`user_code` の総当たりに対するレート制限（§5.1）はデプロイ基盤の責務としています。

- 1eca98c: JWT Secured Authorization Response Mode (JARM) を `@maronn-openid-connect/experimental/jarm` として追加しました。

  - `resolveJarmResponseMode`: 認可リクエストの `response_mode` を `jarm`（`query.jwt` / 省略形 `jwt`）/ `plain`（未指定・`query`・`.jwt` 系以外）/ `unsupported-jwt-mode`（`fragment.jwt` / `form_post.jwt` など）の判別共用体へ分類します
  - `createJarmResponseJwt`: 認可レスポンスパラメータを JARM §2.1 のクレーム構造（`iss` / `aud` / `exp` ＋ `code` / `state` または `error` 系）で RS256 署名付き JWT にします。値が `undefined` のパラメータはクレームに含めず、`iss` / `aud` / `exp` はパラメータから上書きできません
  - `buildJarmRedirectUrl`: `redirect_uri` に `response` パラメータのみを付けた URL を返します（JARM §2.3.1）
  - `assertJarmLifetimeSeconds`: 応答 JWT の寿命を 5〜600 秒（JARM §2.1 の最大 10 分 RECOMMENDED 内）に制限します
  - `JarmAuthTransactionFields`: auth transaction に JARM モードを相乗りさせる交差型です

  JWS 生成は Web Crypto API による自前実装で、`@maronn-openid-connect/core` の公開 API（`SigningKey` 型）にのみ依存します。他の Experimental 機能とはコードを共有していません。

  **Experimental であり、API はマイナーリリースでも破壊的に変更されることがあります。** `fragment.jwt` / `form_post.jwt`、応答 JWT の暗号化（JWE）、クライアント別 `authorization_signed_response_alg` は非対応です。

## 0.0.3

### Patch Changes

- b5ef236: Update project branding, repository metadata, and generated storage namespaces to maronn-openid-connect while preserving the maronn-oidc CLI command.

## 0.0.2

### Patch Changes

- ddd8a34: 認可トランザクションを User-Agent に Cookie で束縛する opt-in 機能を追加する（`--enable transaction-binding`）

  OIDC Core 1.0 §3.1.2.3 / §3.1.2.4 は「認可リクエストを送ってきた User-Agent の End-User」を
  認証し、その End-User から同意を得ることを前提とするが、同一性の保証手段は実装責務としている。
  これまで生成 OP は `transaction_id`（URL を流れる値）だけで login / consent を進行できたため、
  その値が漏れた場合に第三者が同意画面から CSRF トークンを取得してフローを完了させられた。
  攻撃者が自分のクライアントで開始したトランザクションへ被害者を誘導すれば、被害者 identity の
  認可コードを攻撃者のクライアントへ届かせることもできた（RP 側の `state` 検証では防げない）。

  core:

  - `AuthTransaction.bindingHash`（任意）を追加
  - `computeTransactionBindingHash()` / `validateTransactionBinding()` を追加。比較は
    `timingSafeEqual` を使い、生の秘密値ではなく SHA-256 ハッシュのみを保存する
  - `AuthTransactionErrorCode.InvalidTransactionBinding`（HTTP 400）を追加
  - `createAuthTransaction()` の第 3 引数がオプションオブジェクト
    （`{ ttlMs?, bindingHash? }`）を受け取れるようになった。数値 TTL を渡す既存の呼び出しは
    そのまま動作する

  cli（hono / express / fastify / nextjs のすべてに適用）:

  - **`--enable transaction-binding` で有効化する opt-in 機能**として追加した。stable / 実装は
    core 側だが、`AVAILABLE_FEATURES`（既定 ON）でも `EXPERIMENTAL_FEATURES` でもない第 3 の
    カテゴリ `OPTIONAL_FEATURES` を新設し、そこに置いている。既定を OFF にしたのは、
    この束縛を要求する OIDC Core / OAuth 2.1 の条文が無く、既定生成物は「仕様そのもの」に
    保ちたいため。加えて有効時は Cookie の持ち回りが要るので、curl で `/authorize` →
    `/login` と手で辿る検証フローが 400 で止まってしまう
  - 有効時: 認可エンドポイントが CSPRNG 由来の秘密値を HttpOnly / Secure / SameSite=Lax な
    `oidc_txn_<transaction_id>` Cookie で発行する。Cookie 名をトランザクションごとに分けるため、
    複数タブでの同時フローが壊れない
  - GET / POST の `/login`・`/consent` が、CSRF トークンを HTML に出す前・検証する前に束縛を
    検証する。不一致・欠落時はクライアントへリダイレクトせず OP 自身の 400 エラーページで止める
  - 完了・拒否時に該当トランザクションの Cookie を破棄する
  - 無効時（既定）: 束縛関連のコードは 1 行も生成されない。生成される `conformance.test.ts` は
    「Cookie を一切送らずにフロー全体を完走できる」ことを契約として固定するため、将来これが
    無条件で有効化されると失敗する
  - 有効時: 生成される `conformance.test.ts` に束縛の契約テストを追加した

## 0.0.4

### Patch Changes

- 14ac754: `@maronn-openid-connect/core` の minor リリース（アクセストークンへの `jti` 付与）に合わせた同時リリース。

  `packages/experimental/src` 自体に変更は無い。experimental は core を広い peer range で参照して
  いるため、core が minor で進むと「公開済みの古い experimental が、まだ組み合わせて検証していない
  新しい core を受け入れる」状態になる。RELEASE.md「core の minor / major では experimental も
  一緒にリリースする」に従い、最新 core と組み合わせて検証済みの experimental を同時に publish する。

  token-exchange が発行する交換後アクセストークンにも core 由来の `jti` が入り、同じ subject_token
  から同一秒に 2 回交換しても別トークンになる（生成 OP 側の contract テストで固定済み）。

## 0.0.3

### Patch Changes

- `packages/experimental/src` の変更をリリースする。experimental のバージョンは変更内容に関わらず patch を 1 つ上げるだけに固定しており、未リリースの変更が複数たまっている場合も 1 回の patch に吸収する。

  このリリースに含まれる変更:

  - packages/experimental/src/par/index.ts
  - packages/experimental/src/par/par-request.ts
  - packages/experimental/src/par/resolve-request-uri.ts
  - packages/experimental/src/par/store.ts
  - packages/experimental/src/token-exchange/index.ts
  - packages/experimental/src/token-exchange/token-exchange-request.ts

## 0.0.2

### Patch Changes

- c89b96d: 公開済みパッケージが利用者の環境で読み込めなかった 2 件を修正した。

  ### `@maronn-openid-connect/core`: Node の ESM ローダで解決できる形で publish する

  `packages/core` は `"type": "module"` だが、`src` の相対 import に拡張子が無く、
  `tsconfig.json` の `moduleResolution` が `bundler` だったため、`dist` にも拡張子なしの
  specifier がそのまま emit されていた。Node の ESM ローダは拡張子の補完を行わないので、
  公開済みの `@maronn-openid-connect/core@0.0.1` は `import '@maronn-openid-connect/core'` した時点で
  `ERR_MODULE_NOT_FOUND: Cannot find module '.../dist/authorization-request'` になり、
  **バンドラを通さない Node 環境では一切読み込めない状態だった**。

  `samples/*` はすべて esbuild でバンドルしてから起動しており、esbuild は拡張子を補完するため
  リポジトリ内の CI・E2E・conformance では発覚しなかった。

  - `packages/core/src` の相対 import / `export ... from` / 型の `import('./x')` すべてに
    `.js` 拡張子を付けた
  - `packages/core` と `packages/experimental` の `tsconfig.json` を
    `module` / `moduleResolution` ともに `NodeNext` へ変更し、拡張子の付け忘れを
    コンパイル時に落とすようにした（`bundler` に戻すと同じ状態を再び publish できてしまう）

  実行時の挙動と公開 API に変更はない。

  ### `@maronn-openid-connect/experimental`: core の peer range の下限を `>=0.1.0` へ上げる

  `@maronn-openid-connect/experimental` は core のステップ関数
  （`extractClientCredentials` / `resolveAuthenticatedTokenClient` /
  `validateClientAuthMethod` / `verifyClientSecret`）を import しているが、これらを export する
  core はまだ publish されていなかった。それにもかかわらず peer range の下限が `>=0.0.1` の
  ままだったため、`@maronn-openid-connect/experimental@0.0.1` と `@maronn-openid-connect/core@0.0.1` の組み合わせが
  インストールできてしまい、バンドル時に esbuild が次のエラーで落ちていた。

  ```
  ✘ [ERROR] No matching export in "node_modules/@maronn-openid-connect/core/dist/index.js"
    for import "extractClientCredentials"
  ```

  下限を `>=0.1.0 <1.0.0` へ上げ、これらを export する core 以降とだけ組み合わせられるようにした。
  古い core を使っている場合はインストール時に `unmet peer` として検出できる。

  あわせて、この下限の管理を手運用から CI へ移した。`pnpm run test:release-contract`
  （`.github/scripts/verify-release-contract.mjs`）に、**experimental の peer range の下限が
  「次に publish される core のバージョン」以上であること**を検査する
  `assertExperimentalCorePeerRangeCoversNextCore` を追加した。experimental はモノレポ内の core
  だけを相手にビルド・テストされるため、それより古い core を下限に据えることは「試していない
  組み合わせ」を許可宣言することに等しい。RELEASE.md「peer range は『下限』を宣言する」に
  書かれていた手順を機械化したもので、下限の上げ忘れは CI で止まる。

  ### 利用者への影響

  `@maronn-openid-connect/core@0.0.1` および `@maronn-openid-connect/experimental@0.0.1` は上記のとおり
  組み合わせて利用できない。本リリース以降のバージョンへ更新すること。

- 95c9efe: `@maronn-openid-connect/experimental` の `@maronn-openid-connect/core` 参照を `dependencies` から `peerDependencies`（`>=0.1.0 <1.0.0`）へ移した。experimental は core の `AuthorizationError` / `TokenError` を `instanceof` で判定し、resolver / store を CLI 生成コードと受け渡しするため、アプリ内の core インスタンスが 1 つである必要がある。`dependencies` のままだと利用者の core とバージョンがずれたときに core が二重インストールされ、`instanceof` 判定が静かに false になって、本来 `invalid_request` を返す場面が 500 になり得た。バージョン番号の一致は要求しない（experimental は core より速く publish される想定）。

  あわせて次を修正した。

  - `packages/experimental` の publish 対象に LICENSE が含まれていなかったため追加
  - 3 パッケージの `exports` を TypeScript の推奨どおり `types` 条件を先頭へ移動
  - `packages/experimental` の `main` / `types` がビルドされない `dist/index.js` を指していたため削除（公開は `./par` の subpath export のみ）
  - core の minor / major リリース時に experimental も同時にリリースすることを CI で強制する `pnpm run test:release-contract` を追加

- d3658a2: Experimental 機能として Pushed Authorization Requests (PAR, RFC 9126) を追加しました。

  ### `@maronn-openid-connect/experimental`（初回リリース）

  Experimental 機能をまとめた新規 package です。`@maronn-openid-connect/core` とは独立しており、core がこの package に依存することはありません。機能ごとの subpath export で提供します（`@maronn-openid-connect/experimental/par`）。

  PAR は認可リクエストのパラメータ一式をバックチャネルで事前に預け、短命な `request_uri`（`urn:ietf:params:oauth:request_uri:<参照値>`）を引き換えに受け取る仕組みです。エンドポイント処理（`handlePushedAuthorizationRequest` と各ステップ関数）、認可エンドポイント前段の参照解決（`resolvePushedRequestUri`）、PAR 強制モード用ガード（`assertPushedRequestUsed`）、ストア契約（`PushedAuthorizationRequestStore`）を公開します。

  ### `@maronn-openid-connect/cli`

  `--enable par` を追加しました。**デフォルトでは無効**で、明示的に指定したときだけ PAR 関連のコード（`routes/par.ts`・authorize 前段フック・in-memory ストア・discovery メタデータ・conformance 契約テスト）が生成されます。`--enable par` を指定しない場合の生成結果は従来とバイト単位で同一です。

  ```bash
  maronn-oidc generate hono --enable par
  pnpm add @maronn-openid-connect/experimental
  ```

  ### 注意

  - **Experimental 機能の API は安定していません。** 関数名・引数・設定値・生成コードの構造はマイナーリリースでも破壊的に変更されることがあります。利用する場合は `@maronn-openid-connect/experimental` のバージョンを固定してください
  - 生成される in-memory ストアは検証用です。本番相当の構成では `save` / `consume`（atomic な取得＋削除）を満たす永続ストアへ差し替えてください
  - PAR + Request Object（JAR）の併用、クライアント単位の `require_pushed_authorization_requests`、レート制限・リクエストサイズ上限（413 / 429）は非対応です

  ### 移行上の注意

  既存利用者に必要な対応はありません。`--enable par` を指定しない限り生成結果・依存関係・案内文言は変わらず、`@maronn-openid-connect/core` にも変更はありません。

- d4dac9b: Experimental 機能として OAuth 2.0 Token Exchange (RFC 8693) を追加しました。

  ### `@maronn-openid-connect/experimental`

  トークンエンドポイントの `urn:ietf:params:oauth:grant-type:token-exchange` grant を処理する `@maronn-openid-connect/experimental/token-exchange` を追加しました（既存の `./par` と並ぶ subpath export で、機能間でコードは共有しません）。

  手元のアクセストークン（`subject_token`）を、scope を縮小し audience を差し替えた新しいアクセストークンへ交換できます。交換で権限は単調に狭まります（scope は部分集合・audience は許可リスト内・有効期限は subject_token の残存期間以下・`sub` は変更不可）。

  合成関数 `processTokenExchangeRequest` と、その構成要素であるステップ関数（`authorizeTokenExchangeClient` / `parseTokenExchangeParams` / `resolveSubjectToken` / `validateExchangeScope` / `resolveExchangeTarget` / `computeExchangedTokenLifetime` / `buildTokenExchangeResponse`）、エラー型 `TokenExchangeError`（RFC 8693 §2.2.2 の `invalid_target` を含む）を公開します。トークンの発行と保存はこの package では行わず、core の既存部品（`buildAccessTokenAudience` / `buildAccessTokenPayload` / `AccessTokenIssuer`）と組み合わせて使います。

  初期スコープは **impersonation 型の交換**（`actor_token` なし）に限定します。

  ### `@maronn-openid-connect/cli`

  `--enable token-exchange` を追加しました。**デフォルトでは無効**で、明示的に指定したときだけ交換関連のコード（トークンルートの grant 分岐・`tokenExchangeConfig`・`TokenExchangeError` の catch 分岐・discovery の `grant_types_supported`・サンプルクライアントの `grantTypes`・conformance 契約テスト）が生成されます。新しいエンドポイントは増えず、既存のトークンエンドポイントに分岐が 1 つ加わるだけです。

  ```bash
  maronn-oidc generate hono --enable token-exchange
  pnpm add @maronn-openid-connect/experimental
  ```

  `--enable par` と併用でき、両方指定してもインストール案内に `@maronn-openid-connect/experimental` が重複することはありません。

  ### 注意

  - **Experimental 機能の API は安定していません。** 関数名・引数・設定値・生成コードの構造はマイナーリリースでも破壊的に変更されることがあります。利用する場合は `@maronn-openid-connect/experimental` のバージョンを固定してください
  - 生成直後の `tokenExchangeConfig.allowedTargets` は**空**です（安全側デフォルト）。`audience` / `resource` を指定する交換はすべて `invalid_target` になるので、下流サービスの識別子を明示的に追加してください。scope 縮小・期限短縮のみの交換は空のままでも成立します
  - 交換は **confidential client 限定**です。public client は交換 URN を登録していても `unauthorized_client` で拒否されます（RFC 8693 §2.1 の「クライアント認証を省くと窃取トークンを STS 経由で増幅できる」という注記に対する設計判断）
  - 無効な `subject_token` は RFC 8693 §2.2.2 に従い **`invalid_request`** で拒否されます（`invalid_grant` ではありません）。失敗の種別は `error_description` からも区別できません（存在確認オラクルの防止）
  - delegation（`actor_token` / `act` / `may_act` claim）、`audience` / `resource` の複数指定、access token 以外の `subject_token_type` / `requested_token_type`、外部 IdP 発行トークンの受け入れ、交換時の ID Token / refresh token 発行は非対応です
  - 認可時の `claims` パラメータ（OIDC Core 1.0 §5.5）は交換後トークンへ継承されません。交換後トークンで UserInfo を呼ぶと scope ベースのクレームのみが返ります

  ### 移行上の注意

  既存利用者に必要な対応はありません。`--enable token-exchange` を指定しない限り生成結果・依存関係・案内文言は変わらず（バイト単位で同一）、`@maronn-openid-connect/core` にも変更はありません。
