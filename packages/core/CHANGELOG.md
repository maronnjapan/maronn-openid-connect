# @maronn-openid-connect/core

## 0.14.1

### Patch Changes

- ca29fe1: クライアントアサーション（private_key_jwt）の `exp`、`iat`、`nbf` に許す時計のずれの既定値（`DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS`）を 60 秒から 30 秒に下げた。
  FAPI 2.0 Security Profile §5.3.2.1 は 60 秒より先の `iat` と `nbf` を拒否するよう求めており、60 秒ちょうどでは通信の遅れと時計のずれで、60 秒より少し先のアサーションを受け付けることがあった。
  時計が 30 秒より大きくずれたクライアントのアサーションは拒否されるようになる。
  `validateClientAssertionClaims` の `policy.leewaySeconds` を渡していれば、その値がこれまでどおり使われる。

## 0.14.0

### Minor Changes

- 9f0aa2d: クライアント証明書によるクライアント認証（mTLS、RFC 8705 §2）の結果を、クライアント認証の関数が受け取れるようにした。
  証明書の読み取りと、登録した証明書との照合は core では行わない。
  呼び出す側が照合を済ませ、その結果だけを core に渡す。
  
  **加えたもの**
  
  - 型 `MutualTlsClientAuthMethod`（`'tls_client_auth' | 'self_signed_tls_client_auth'`）と `MutualTlsClientAuthentication`（`{ clientId, method }`）。
  - `isMutualTlsClientAuthMethod(method)` と `selectMutualTlsClientAuthMethod(clientId, mutualTls)`。
  - `readJwkCertificateChain(value)`。JWK の `x5c`（RFC 7517 §4.7）として読める値（空でない base64 の文字列の、空でない配列）ならその配列を、そうでなければ `undefined` を返す。
  - `Jwk` に `x5c?: string[]`。
  - `ClientKeyPurpose` に `'self_signed_tls_client_auth'`、`ClientKeysByPurpose` に同じ名前のメンバー。
  
  **変えたもの**
  
  - `ClientAuthMethod` に `'tls_client_auth'` と `'self_signed_tls_client_auth'` を加えた。`ClientAuthMethod` のすべての値を `switch` などで場合分けしている型検査は、この 2 つの分岐が要る。
  - `ClientAuthContext` に `mutualTls?: MutualTlsClientAuthentication` を加えた。`extractClientCredentials()` は、リクエストがほかの認証情報を提示しておらず、`mutualTls.clientId` がリクエストの `client_id` と同じときに、`method` を `mutualTls.method` にして返す。`mutualTls` を渡さない呼び出しの結果は変わらない。
  - `validateClientAuthMethod()` は、提示された方式が mTLS の方式のとき、クライアントがその方式を登録しているかどうかだけを確かめる（シークレットは求めない）。
  - `parseClientJwkSet()` は、鍵の `x5c` が `readJwkCertificateChain()` で読める形なら、その `x5c` を鍵に残す。これまでは `x5c` を必ず落としていた。読めない形の `x5c` は、これまでどおり鍵から落とし、鍵は残す。
- 60926fb: CLI の `--fapi2` で既存の認証、PAR、PKCE、mTLS、DPoP などの設定をまとめて選べます。`--enable request-object,jarm` を加えると、PAR の署名付き要求と署名付きの認可応答が必須になります。PS256 の検証に対応し、JARM と署名付き照会に ES256 を選べるようにしました。通常の生成では従来の選択を保ちます。認可応答は登録済みクエリの符号化を保持し、DPoP の有効期間と要求オブジェクトの未対応の JOSE ヘッダーも検証します。
  
  PAR、JARM、署名付きイントロスペクション応答、動的クライアント登録、CIBA は、CLI が各機能の実装を `features/<機能名>/`（Next.js は `_oidc-provider/features/<機能名>/`）に生成します。
  
  旧版の `@maronn-openid-connect/experimental` で提供していた `/par`、`/jarm`、`/jwt-introspection-response`、`/dynamic-client-registration`、`/ciba` の公開を終了しました。旧版の生成物や直接の import がある場合は、移行が済むまで使用中のバージョンを固定してください。新しい CLI で同じ機能を別のディレクトリに生成し、設定と独自の変更を移してから切り替えてください。

## 0.13.0

### Minor Changes

- 398ac22: `SessionResolver` と `resolvePromptNoneSession()` が、セッションを探すのに使う値の型を型引数で受け取れるようにする。
  
  - `SessionResolver<TInput = Request>`: `resolve(input: TInput)` が受け取る値の型を指定できる。指定しなければ、これまでと同じ Web 標準の `Request` である。
  - `resolvePromptNoneSession<TInput = Request>(transaction, sessionResolver, input)`: 第 3 引数は、リゾルバの型引数と同じ型の値である。
  
  リクエストから取り出した値だけの型（たとえば `{ cookie: string | null }`）を指定すれば、Hono の `Request` を持たない場所（Next.js のページや Server Action、テスト）からも同じリゾルバを呼べる。
  型引数を指定しないコードは、変更なしでそのまま動く。

### Patch Changes

- 7afe149: リクエストオブジェクト（`request`、`request_uri`）の中の `response_mode` で認可レスポンスを返すようにする。OIDC Core 1.0 §6.3.3 は、リクエストオブジェクトとクエリの両方にあるパラメータにはリクエストオブジェクトの値を使うと定めているが、`mergeRequestObjectParams()` が上書きするパラメータに `response_mode` が無く、クエリの値しか使っていなかった。0.14.0 の `form-post-response-mode` の変更履歴は「`response_mode` は Request Object の中にあっても読む」と書いていたが、そのとおりには動いていなかった。
  
  - 検証できたリクエストオブジェクトに `response_mode` があれば、クエリの値より優先して使う。`form_post`、フラグメント（`implicit-flow`）、JARM の `query.jwt` と `jwt`（`--enable jarm`）のどれも同じである。
  - リクエストオブジェクトを検証した後に見つけたエラー（`prompt=none` の `login_required`、`response_type` か `client_id` がクエリと違うときの `invalid_request` など）も、そのモードで返る。
  - 検証できないリクエストオブジェクトのエラー（`invalid_request_object` など）は、これまでどおりリダイレクトせずに OP のエラー画面か JSON で返し、どのレスポンスモードも使わない。
  - 生成コードは、レスポンスモードを決める関数（Hono、Express、Fastify の `resolveFormPostResponseContext()`、`resolveJarmResponseContext()`、`resolveFragmentResponseContext()`、Next.js の同じ名前の関数）の JSDoc だけが変わる。振る舞いは、生成物が使う `@maronn-openid-connect/core` を新しい版にすると変わる。
  
  `response_mode` をリクエストオブジェクトに置かないクライアントへの応答は変わらない。リクエストオブジェクトに `response_mode` を置くクライアントへの応答は、クエリの値か response type の既定のモードから、リクエストオブジェクトの値のモードに変わる。

## 0.12.0

### Minor Changes

- aadeeb8: client_credentials グラント（RFC 6749 §4.4 / OAuth 2.1 §4.2）のステップ関数を追加し、`openid` スコープを伴わない OAuth 2.0 の認可リクエストを検証できるようにする
  
  - `client-credentials-grant.ts` を追加する。`validateClientCredentialsGrantAllowed()`（`grant_types` に `client_credentials` が無ければ `unauthorized_client`）、`validateClientCredentialsConfidentialClient()`（パブリッククライアントは `unauthorized_client`。RFC 6749 §4.4）、`resolveClientCredentialsScope()`（クライアントが登録した `scope` の範囲だけを発行し、`scope` を省いたリクエストには登録したスコープのすべてを既定値にする。`openid` と `offline_access` は登録していても `invalid_scope`。スコープを登録していないクライアントには、スコープのないトークンだけを発行する）、`resolveClientCredentialsAudience()`（`audience` を許可リストと照合し、外れれば `invalid_target`。RFC 8707 §2）、`buildValidatedClientCredentialsRequest()`（`sub` は `client_id`。RFC 9068 §2.2）、`buildClientCredentialsTokenResponse()`（リフレッシュトークンと ID Token を含めない。RFC 6749 §4.4.3）と、その部品の `validateClientCredentialsScopeAllowed()`、`validateClientCredentialsScopeRegistered()`、定数 `CLIENT_CREDENTIALS_GRANT_TYPE`、`CLIENT_CREDENTIALS_FORBIDDEN_SCOPES`、型 `ValidatedClientCredentialsRequest`、`ClientCredentialsTokenResponse` を公開する
  - `TokenErrorCode` に `InvalidTarget`（`invalid_target`、RFC 8707 §2）を足す。ステータスはほかのエラーと同じ 400
  - `TokenRequestParams` に `audience` を足す（client_credentials グラントが読む）
  - `validateAuthorizationScope()` に任意の第 5 引数 `options`（`AuthorizationScopeOptions`）を足す。`{ requireOpenIdScope: false }` を渡すと、`openid` のないリクエストを OAuth 2.0 の認可リクエストとして受け付ける（OIDC Core 1.0 §3.1.2.2）。このとき、クエリに `scope` がないリクエストと値が一つもない `scope` は `invalid_scope` になる（既定のスコープを持たないため。RFC 6749 §3.3）。省略時は従来どおり `openid` を必須にし、`scope` がなければ `invalid_request`、`openid` がなければ `invalid_scope` を投げる
  - `validateOpenIdScopeForResponseType()` を追加する。`code` 以外の `response_type`（Implicit Flow と Hybrid Flow）は OpenID Connect のフローなので、`requireOpenIdScope: false` でも `openid` を求める（OIDC Core 1.0 §3.2.2.1 / §3.3.2.1）。部品の `requireExplicitAuthorizationScope()`、`validateAuthorizationScopeNotEmpty()` も公開する
  - 挙動の変化: `buildAccessTokenPayload()` は、`scope` が空の配列のときに `scope` クレームを入れない（これまでは空文字列を入れていた。RFC 6749 §3.3 の `scope` は一つ以上の値の並び）。`buildIntrospectionResponse()` も、スコープのないアクセストークンのレスポンスから `scope` を省く。スコープを一つ以上持つトークンの出力は変わらない

## 0.11.0

### Minor Changes

- 4aa963a: クライアントシークレットをハッシュで登録できるようにし、クライアントごとに要求できる scope を制限できるようにする
  
  クライアントの登録内容に、任意の項目を 2 つ追加する。
  どちらも登録しなければ、これまでと同じ挙動になる。
  
  - **core: `TokenClientInfo.clientSecretHash` を追加した**。`hashClientSecret(clientSecret)` の戻り値（`sha256:` に続けて、SHA-256 ダイジェストを base64url で表したもの）を登録すると、`verifyClientSecret()` は提示された client_secret のハッシュを登録値と定数時間で比較する（RFC 6819 §5.1.4.1.3）。`clientSecret` と両方を登録した場合は `clientSecretHash` だけを照合に使う。部品関数として `hashClientSecret()` と `verifyClientSecretHash()` を公開した
  - **core: `ClientInfo.allowedScopes` と `validateClientScope()` を追加した**。`validateClientScope(scope, allowedScopes, redirectUri, state)` は、登録された一覧に無い scope を `invalid_scope` で拒否する（RFC 7591 §2 のクライアントメタデータ `scope`）。`allowedScopes` が `undefined` のクライアントは制限しない
  - **cli: 生成される認可エンドポイントが `validateClientScope()` を呼ぶ**。`applyOfflineAccessPolicy()` の後に置いているため、許可条件を満たさず無視された `offline_access` は `invalid_scope` にならない。`config.ts` の `RegisteredClient` の説明に 2 つの項目を追記し、契約テストに `clientSecretHash` と `allowedScopes` のケースを追加した
  
  クライアント認証を行う生成コードと experimental のエンドポイントはすべて `verifyClientSecret()` を呼んでいるため、`clientSecretHash` で登録したクライアントはどのエンドポイントでも認証できる。
  `allowedScopes` を検査するのは認可エンドポイントだけで、device authorization grant と CIBA のリクエストエンドポイントは検査しない。
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。
- 7d06ac2: `claims` リクエストパラメータ（OIDC Core 1.0 §5.5）で読み出せるクレーム名をアロウリストに限定する。`applyRequestedClaims`（UserInfo）と `applyRequestedIdTokenClaims`（ID Token）は、これまで `claims` のキー名を `UserClaimsResolver.findUserClaims()` が返したオブジェクトのプロパティ名として無検査で読み出していたため、DB の行をそのまま返す resolver 実装では `claims={"userinfo":{"password_hash":null}}` のようなリクエストで内部フィールドが scope と無関係に開示された。両関数は新設の `DEFAULT_REQUESTABLE_CLAIMS`（`sub` ＋ `SCOPE_CLAIMS_MAP` の全クレーム名。export 済み）を既定のアロウリストとして own プロパティだけを読み出し、アロウリスト外の要求は §5.5.1 の MUST NOT のとおりエラーにせず黙って省く。アロウリストは新しい第 4 引数で差し替えられる。既定値のままなら標準クレームの挙動は変わらない。
- d630f25: クライアントの `jwks_uri`（RFC 7591 §2）から鍵を取得する部品と、`request_object_signing_alg`（OpenID Connect Dynamic Client Registration 1.0 §2）の検査を追加し、Request Object の署名検証で鍵と alg を 1 対 1 に固定する（RFC 8725 §3.1）
  
  - `validateClientJwksUri()`、`parseClientJwkSet()`、`resolveClientJwksTtlSeconds()`、`fetchClientJwkSet()`、`createClientJwksUriCache()`、`withClientJwksUriKeys()` と `ClientJwksUriError`、`isClientJwksUriError()`（core を 2 度読み込む構成でも形で判定する）、`DEFAULT_CLIENT_JWKS_URI_OPTIONS` を追加する。宛先の検査（https 必須、フラグメントと userinfo の拒否、`localhost` とループバック・私設・リンクローカルの IP リテラルの拒否）、タイムアウト（既定 3 秒）、本文の上限（既定 64 KiB）、リダイレクト不追従、鍵の数の上限（既定 32）、秘密鍵と対称鍵を含む JWK Set の拒否、`Cache-Control: max-age` を下限 30 秒・上限 300 秒に丸めた期限、見慣れない kid での取り直し（OIDC Core 1.0 §10.1.1。既定で 30 秒に 1 回まで）を持つ。既定値はどれも各関数の引数で 1 項目ずつ上書きでき、`fetch` も注入できる
  - `ClientKeyResolver.findClientKeys()` に任意の第 3 引数 `hint`（`ClientKeyLookupHint`。JOSE ヘッダーの `kid`）を足す。2 引数の実装はそのまま型に合う
  - `parseRequestObject()` に `requiredSigningAlg` を、`resolveRequestObjectParams()` に `requestObjectSigningAlg` を足す。登録した alg と違う Request Object は、`alg: "none"` も含めてほかのどの検査よりも先に `invalid_request_object` で拒否する（OIDC Core 1.0 §6.3.2）
  - **破壊的変更**: `parseRequestObject()` と `resolveRequestObjectParams()` の `jwks` オプションを削除し、鍵は `loadJwks`（`(header: { alg, kid? }) => Promise<JwkSet>`）だけで渡す。`loadJwks` は JOSE ヘッダーの検査を通った後でだけ呼ぶので、受け付けない Request Object が鍵の取得（`jwks_uri` への通信など）を引き起こさない。値で持つ鍵は `loadJwks: async () => jwks` で渡す。`ClientJwksUriError` は理由を含まない固定文言（`the client jwks_uri could not be retrieved`）の `invalid_request_object` になる
  - **破壊的変更**: `DEFAULT_REQUEST_OBJECT_SIGNING_ALGS`（`['RS256']`）を削除し、`resolveRequestObjectParams()` の `supportedSigningAlgs` の既定を、core が検証できる alg すべての `SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS`（RS256、RS384、RS512、ES256、ES384、ES512）にする。各鍵は使える alg を 1 つに固定して検証するので、受け付ける alg を広げても alg の取り違えは起きない。RS256 だけに絞るときは `supportedSigningAlgs: ['RS256']` を渡す
  - `resolveJwkSigningAlg()`、`importJwkForJwsVerification()` を追加する
  - 挙動の変化: Request Object の検証は、使える alg（RSA 鍵は `alg`、無ければ RS256。EC 鍵は `crv` から決まる alg）がヘッダーの `alg` と同じ鍵だけを使い、`use` が `sig` 以外の鍵と 2048 ビット未満の RSA 鍵（RFC 7518 §3.3）を使わない。これにより、`alg` の無い静的な RSA 鍵が RS256 の検証に通るようになり（これまでは import に失敗していた）、2048 ビット未満の RSA 鍵と `use: "enc"` の鍵は拒否される。kid は一致するがヘッダーの alg で使える鍵が無いときの `error_description` は `no signing JWK matched the request object header (alg)` になる
- db21c31: private_key_jwt のクライアント認証（OIDC Core 1.0 §9、RFC 7523 §3）と、`request_uri` による Request Object の取得（OIDC Core 1.0 §6.2、RFC 9101 §5.2）の部品を追加し、署名鍵のキャッシュを破棄できるようにする
  
  - クライアントアサーションの検証を、責務ごとの関数として追加する。`decodeClientAssertion()`（JWS の分解。`crit` と空の署名を拒否）、`validateClientAssertionAlg()`（`none` と HS 系、登録した `token_endpoint_auth_signing_alg` と違う alg、受け付けない alg を拒否）、`validateClientAssertionClaims()`（`iss` と `sub` が client_id、`aud` にエンドポイントの URL か issuer、`exp` 必須、`iat` と `nbf` は時計のずれ 60 秒を許して検査、`jti` 必須。個別の `validateClientAssertionSubject()`、`validateClientAssertionAudience()`、`validateClientAssertionTimes()`、`requireClientAssertionJti()` も公開する）、`loadClientAssertionKeys()`（`ClientKeyResolver` の `private_key_jwt` の用途から `kid` で鍵を読む。`ClientJwksUriError` は固定文言の `invalid_client` に変える）、`verifyClientAssertionSignature()`、`consumeClientAssertionJti()`（`ClientAssertionJtiStore` に client_id と `jti` を期限まで記録し、2 回目を拒否する）。どの失敗も `invalid_client` になる。定数 `CLIENT_ASSERTION_TYPE_JWT_BEARER`、`SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS`（RS256、RS384、RS512、ES256、ES384、ES512）、`DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS` も追加する
  - 型の拡張: `ClientAuthMethod` に `'private_key_jwt'` を、`TokenClientInfo` に `tokenEndpointAuthSigningAlg` を、`PresentedClientCredentials` に `clientAssertion`（方式が `private_key_jwt` のときだけ持つ）を足す
  - 挙動の変化: `extractClientCredentials()` は `client_assertion_type` と `client_assertion` を先に読み、あれば方式 `private_key_jwt` として返す。片方だけのリクエストと、Basic 認証か `client_secret` との併用は `invalid_request`、jwt-bearer 以外の `client_assertion_type` は `invalid_client` で拒否する。`client_id` が無ければアサーションの `sub` を client_id にする（RFC 7521 §4.2）。`validateClientAuthMethod()` は private_key_jwt のクライアントにシークレットの登録を求めない。補助の `extractClientAssertion()`、`validateClientAssertionNotCombined()`、`resolveClientAssertionClientId()` も公開する
  - 挙動の変化（セキュリティ）: `verifyClientSecretValue()`（`clientSecretHash` を登録していないクライアントの `verifyClientSecret()`）は、提示されたシークレットが無いか空文字列なら比べずに `invalid_client` で拒否する（`verifyClientSecretHash()` と同じ）。シークレットの照合を、呼び出しの順序や `validateClientAuthMethod()` によらず閉じる側に倒す。private_key_jwt の提示はシークレットを持たず、`verifyClientSecret()` ではなくクライアントアサーションの検証で認証する
  - **破壊的変更**: `buildProviderMetadata()` に `tokenEndpointAuthSigningAlgValuesSupported` を足し、`token_endpoint_auth_signing_alg_values_supported` を出す。`tokenEndpointAuthMethodsSupported` に `private_key_jwt` か `client_secret_jwt` があるときは必須で（RFC 8414 §2）、無いか空なら例外、`none` を含めても例外
  - `request_uri` の部品を追加する。`validateRequestUri()`（既定 512 文字まで、https の公開ホスト。宛先の検査は `validateClientJwksUri()` と同じ）、`requestUriFetchUrl()`（フラグメントを除く）、`matchesRegisteredRequestUri()`（登録した `request_uris` との完全一致）、`fetchRequestObjectByReference()`（`Accept: application/jwt` の GET。リダイレクトに従わず、タイムアウト既定 3 秒と本文の上限既定 64 KiB を持ち、`fetch` を注入できる）、`resolveRequestUriParams()`（`request` との併用は `invalid_request`、未登録と取得の失敗は理由を含まない `invalid_request_uri` で拒否し、取得した JWT を `request` に置き換えたパラメータを返す）、`RequestUriError`、`isRequestUriError()`、`DEFAULT_REQUEST_URI_OPTIONS`
  - `createCachedSigningKeyProvider()` は `invalidate()` を持つ `CachedSigningKeyProvider`（`SigningKeyProvider` の拡張）を返す。`invalidate()` でキャッシュを捨てると、次の呼び出しから元のプロバイダーの新しい鍵を使う（運用中の鍵ローテーション。OIDC Core 1.0 §10.1.1）

### Patch Changes

- edc541a: Require the random authorization transaction ID to match in the browser cookie,
  screen and submission URLs, and the hidden `transaction_id` field before checking
  the stored CSRF token or advancing login and consent. Reject missing, mismatched
  or repeated URL references. Preserve the ID through retries, SSO and the consent
  redirect after Google login.
  
  Generated Next.js password forms now submit to `POST /login/submit` so the handler
  can verify the actual request URL. Custom login and consent forms must retain the
  transaction query, hidden `transaction_id`, and hidden `csrf_token`.
  
  When regenerating an existing Next.js output directory, remove the obsolete
  `login/actions.ts` Server Action file.
- b7bb2a7: JSDoc の無かった関数（`hasAuthScheme` など export しない関数）と、resolver や store のインターフェースのメンバー（`ClientResolver.findClient`、`AuthTransactionStore.get` など）に、振る舞いを書いた JSDoc を足す。挙動は変わらない
- d58838a: 関数の JSDoc と関数の中のコメント、resolver と store のインターフェースのメンバーの JSDoc を、振る舞いから書く日本語に書き直す。1 段落目は関数が何を返し、何を書き込み、いつ失敗するかを 1 文で書き、条件と理由は 2 段落目以降に、仕様の参照は `@spec` に置く。元の説明がコードと食い違っていた箇所（`validateIdTokenHint` の鍵の選び方、`parseRequestObject` が試す鍵、`applyRequestedIdTokenClaims` が渡されたペイロードをそのまま返す場合など）はコードに合わせた。挙動は変わらない
- b53ab97: 関数の JSDoc を関数カタログ（`maronn-oidc explain`）が読む形に揃える。1 行目からパイプラインの番号（「ステップ 3:」）を外し、仕様だけの行を `@spec` タグに移す。`buildIdTokenAudience` に JSDoc を書く。挙動は変わらない
- 83205ba: UserInfo のアクセストークンを、期限の時刻ちょうど（`expiresAt === now`）から期限切れとして扱う。`validateUserInfoTokenExpiration` はこれまで `expiresAt < now` だけを期限切れとしており、同じトークンについて、イントロスペクション（`isIntrospectionTokenActive`）とリフレッシュトークンの判定（`expiresAt <= now`）とは 1 秒ずれていた。RFC 7519 §4.1.4 の `exp` と同じ境界にそろえる。
- 66e1326: Normalize a missing Request Object key loader to an empty key array. Keep loadJwks optional for permitted unsigned Request Objects, and preserve the explicit RequestObjectError for signed objects with no keys regardless of kid.
- 71627ac: Give the Request Object and client jwks_uri callback options named public contracts, and generate providers whose endpoints explicitly select registered-client keys. Default user authentication and ID Token verification-key loading now run beneath their endpoint handlers, so the provider map can follow them to core. These changes retain the core API's existing runtime behavior.

## 0.10.0

### Minor Changes

- 9b8d022: Hybrid Flow（OIDC Core 1.0 §3.3）の `response_type=code id_token`、`code token`、`code id_token token` に答えるための部品関数を追加する
  
  - `HYBRID_RESPONSE_TYPES` と `isHybridResponseType` を追加する。`AuthorizationResponseType` にこの 3 つの値が加わり、`validateResponseType` の最後の引数に `HYBRID_RESPONSE_TYPES` を加えて渡すと受け付ける
  - `requireHybridNonce` を追加する。認可エンドポイントが ID Token を返す `code id_token` と `code id_token token` では `nonce` を必須にし（§3.3.2.11）、返さない `code token` では Authorization Code Flow と同じく任意のままにする
  - `validateHybridResponseMode` を追加する。`response_mode=query` と、OP がその要求に答えない応答モードを `invalid_request` で拒否する（OAuth 2.0 Multiple Response Type Encoding Practices §5）
  - `buildHybridResponseParameters` を追加する。認可コードと、発行した ID Token と Access Token を載せた認可レスポンスのパラメータを組み立てる（§3.3.2.5）
  - `computeCHash` を追加し、`buildIdTokenPayload` に `cHash` を渡せるようにする。認可コードと一緒に返す ID Token の `c_hash` を、`at_hash` と同じ求め方で計算する（§3.3.2.11）
  - `returnsScopeClaimsInIdToken` は、`code` を含む response_type に false を返すようになる。認可コードはトークンエンドポイントで Access Token になり、scope のクレームは UserInfo エンドポイントが返すためである（§5.4）。これまでは `code id_token` に true を返していた

## 0.9.0

### Minor Changes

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

## 0.8.0

### Minor Changes

- d61fb97: 認可リクエストの `acr_values` を検証するステップ関数を追加し、アクセストークンとイントロスペクションで `acr` を扱えるようにする
  
  - ステップ関数 `validateAcrValuesParameter()` を追加した。`acr_values`（OIDC Core 1.0 §3.1.2.1）は省略してよく、空文字と空白だけの値は省略として扱う。空白区切りの各値が RFC 6749 §3.3 の scope-token と同じ文字（`"` と `\` を除く、表示できる ASCII 文字）だけでできていなければ `invalid_request`（redirectable）で拒否し、通れば優先順を保ったまま 1 つの空白で連結し直した値を返す。値を分ける `parseAcrValues()` と、各値の構文を検査する `validateAcrValues()` も個別に呼べる
  - 要求された acr 値のうち最も優先する値（先頭の値）を返す `selectPreferredAcr()` を追加した。AcrResolver を使わずに、要求された値を acr にするときに使う
  - `buildAccessTokenPayload()` の入力に `acr` を追加した。指定すると、アクセストークンの payload に `acr` クレーム（RFC 9068 §2.2.1）が入る。`AccessTokenPayload` にも `acr` を足した
  - `AccessTokenInfo.acr` を追加した。`buildIntrospectionResponse()` は、アクセストークンに保存された `acr` をレスポンスに含める（RFC 9470 §6.2）
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.7.0

### Minor Changes

- e9e6305: client_secret をハッシュで登録できるようにし、クライアントに登録した scope を検証できるようにする
  
  - `TokenClientInfo.clientSecretHash` を追加した。client_secret の SHA-256（base64url、パディング無し）を登録すると、`verifyClientSecret()` は提示された client_secret のハッシュをこの値と定数時間で比べ、`clientSecret` は使わない。DB に client_secret を平文で置かずに済む
  - 登録する値を作る `hashClientSecret()` と、照合だけを行うステップ関数 `verifyClientSecretHash()` を追加した。`verifyClientSecretHash()` は client_secret が提示されていなければ、空文字のハッシュが登録されていても通さない
  - `ClientInfo.scope` と `TokenClientInfo.scope`（RFC 7591 §2 の `scope`。クライアントが要求してよい scope の一覧）を追加した。省略したクライアントには制限を掛けない
  - 一覧に無い scope の要求を `invalid_scope` で拒否するステップ関数 `validateClientScope()` と、一覧に無い scope を返す `findUnregisteredClientScopes()` を追加した
  - `completeAuthTransaction()` が返す `AuthorizationResponseParams` に `transactionId` を加え、`createAuthorizationCode()` / `buildAuthorizationCodeData()` はそれを `AuthorizationCodeData.transactionId` へ引き継ぐ。ストアは、どの認可リクエストから発行したコードかを記録できる。`transactionId` は認可レスポンスのパラメータではないので、リダイレクト URL には載せない
  
  SHA-256 は速いハッシュなので、短い値や推測できる値は総当たりで元に戻される。`clientSecretHash` を使うクライアントの client_secret は、CSPRNG で作った十分長い値にすること。
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.6.0

### Minor Changes

- 31c20a1: Expose smaller validation and transformation steps for authorization, token grants, client credentials, authentication transactions, introspection, UserInfo, JWT signing, and ID Token hints.
  Split the remaining step functions into single-purpose parts that take literal values: prompt and PKCE parameter checks, scope parsing, stored-record presence checks, redirect URI and PKCE binding checks at the token endpoint, refresh token session and scope checks, client authentication method selection and secret comparison, prompt=none session and consent checks, ID Token payload claim checks, and builders for auth transactions and authorization code data that take the clock and generated values as arguments.
  Narrow step inputs to the fields and store operations they actually use so callers can pass literals or small adapters.
  Existing flows compose the new steps while preserving validation order, error semantics, and token-family revocation.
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

## 0.5.0

### Minor Changes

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

## 0.4.1

### Patch Changes

- ed8c5a5: 空文字列の `client_secret` を「未提示」として扱う（RFC 6749 §3.2）
  
  `extractClientCredentials` が値なしのフォームフィールド（`client_secret=`）を client_secret_post の資格情報として数えていたため、public client が `client_id=x&client_secret=` を送ると方式不一致で拒否され、`Authorization: Basic` と空の `client_secret` フィールドの併存が多重認証方式として拒否されていた。RFC 6749 §3.2 の「値なしで送られたパラメータは省略として扱う（MUST）」に従い、抽出時に空文字列を未提示へ正規化する。confidential client が空の `client_secret` だけを送った場合は、従来どおり invalid_client で拒否される（拒否理由が「方式不一致」から「認証必須」になる）。CLI 生成の conformance テストにこの挙動を固定する契約テストを追加。

## 0.4.0

### Minor Changes

- 9df8d94: introspection エンドポイントで public client の client_id 単独提示を拒否する
  
  これまで生成 OP の introspection ルートは token エンドポイントと同じクライアント認証パイプラインを使っており、`token_endpoint_auth_method: 'none'` で登録されたクライアントは「資格情報を提示していないこと」の確認だけで通過していた。public client の client_id は公開情報なので、これを認証済み呼び出し元として扱うと誰でもトークンを走査できる（RFC 7662 §2.1 は呼び出し元の認可を要求し、RFC 9701 §5 は未認証リクエストの拒否を MUST とする）。
  
  - core に導入ステップ関数 `requireConfidentialIntrospectionCaller` を追加した。登録方式が `'none'` のクライアントを `invalid_client`（401 + `WWW-Authenticate: Basic realm="Client Authentication"`）で拒否し、それ以外（既定の `client_secret_basic` を含む）は通す
  - CLI が生成する introspection ルートは、クライアント認証パイプラインの直後・トークン解決の前にこのステップを呼ぶ。`--enable jwt-introspection-response` の JWT 経路もこの拒否より後にあるため、Accept ヘッダーで迂回できない
  - revocation ルートは変更していない（RFC 7009 §2.1 は public client が自分のトークンを失効させることを正当に許す）
  
  experimental と google-login は core の minor リリースに合わせた同時リリースのみで、機能変更はない。

## 0.3.0

### Minor Changes

- c1911c7: Request Object の検証失敗を `invalid_request_object`（OIDC Core 1.0 §6.3）で返す
  
  これまで `request` パラメータの Request Object がパース・署名検証に失敗すると、汎用の `invalid_request` に潰して返していた。OIDC Core 1.0 §6.3 が定義するとおり `invalid_request_object` を返すよう変更し、`request_not_supported`（Request Object の使用をやめるべき）と `invalid_request_object`（Request Object の生成処理を直すべき）をクライアントが区別できるようにした。
  
  - `AuthorizationErrorCode` に `InvalidRequestObject`（`invalid_request_object`）と `InvalidRequestUri`（`invalid_request_uri`）を追加した。既存の enum メンバーとシリアライズ値は変えていない
  - `resolveRequestObjectParams` が `RequestObjectError` を `invalid_request_object` へ変換するようになった。壊れた Request Object 内の redirect_uri を信用しない非リダイレクト挙動（OP 上でのエラー表示、state 非 echo）は従来どおり
  - CLI 生成の `conformance.test.ts` に、壊れた Request Object が非リダイレクトの `invalid_request_object` エラーページになる契約テストを追加した
  
  `invalid_request` の受信を前提にしていたクライアントは、Request Object 起因の失敗で `invalid_request_object` を受け取るようになる。

## 0.2.0

### Minor Changes

- 6e2e8a4: online refresh token を追加し、Refresh Token の可否判定を標準の `grant_types` に一本化した

  OIDC Core 1.0 §11 は `offline_access` を「End-User が居ない（not logged in）ときにも使える Refresh Token を要求する scope」と定義したうえで、Refresh Token の利用がその用途に限られないことを明示している（"The Authorization Server MAY grant Refresh Tokens in other contexts that are beyond the scope of this specification."）。この「other contexts」を **online refresh token** として実装した。

  Refresh Token は次の 2 種類になる。

  - **online refresh token**: `offline_access` を伴わない付与で発行する。発行元のログインセッションに束縛され、セッションが終わると `invalid_grant` になる
  - **offline refresh token**: `offline_access` が付与された場合に発行する（付与には `prompt=consent` が必要）。セッションから独立しており、ログアウト後も使える

  どちらを発行するかにかかわらず、クライアント登録メタデータ `grant_types`（RFC 7591 §2 / OIDC Dynamic Client Registration 1.0 §2、既定は `["authorization_code"]`）に `refresh_token` が無ければ Refresh Token を発行しない。発行しても `unauthorized_client` で拒否されるだけの長期資格情報を渡さないためである。

  ## 破壊的変更

  - **生成コードの `RegisteredClient.offlineAccessAllowed` を削除した**。Refresh Token の可否は `grantTypes` だけで決まる。CLI で生成したコードを使っている場合、クライアント登録から `offlineAccessAllowed` を消し、`grantTypes` に `refresh_token` が入っていることを確認すること。`grantTypes` を書いていないクライアント（既定 `["authorization_code"]`）には `offline_access` が付与されなくなり、Refresh Token も発行されない
  - **`applyOfflineAccessPolicy` の引数が変わった**。`(scope, effectiveParams, promptValues, client, isOfflineAccessGranted?)` となり、`client` が第 4 引数に入る
  - **`OfflineAccessGrantedCallback` の context に `client` が加わった**。既定実装 `defaultIsOfflineAccessGranted` は `prompt=consent` かつ `grant_types` に `refresh_token` を含むことを要求する

  ## 追加

  - `ClientInfo.grantTypes`: 認可エンドポイントもクライアント登録の `grant_types` を参照できるようにした
  - `AuthenticationSessionResolver` / `AuthenticationSessionInfo`: online refresh token の束縛先セッションを `sessionId` から解決する契約
  - `validateRefreshTokenSession`: 束縛先セッションの生存を検証するステップ関数。`TokenRequestContext.authenticationSessionResolver` から `validateRefreshTokenGrant` に組み込まれる
  - `RefreshTokenInfo.sessionId` / `AuthorizationCodeInfo.sessionId` / `SessionInfo.sessionId`: 認可からトークン発行、rotation まで束縛を引き継ぐ
  - `clientAllowsGrantType` / `clientAllowsRefreshTokenGrant` / `DEFAULT_CLIENT_GRANT_TYPES`: `grant_types` の既定値の解釈を 1 箇所に集約した
  - 生成コードの `ProviderConfig.onlineRefreshTokenEnabled`（既定 `true`）: `false` にすると Refresh Token は `offline_access` が付与された grant にだけ発行される

## 0.1.1

### Patch Changes

- b5ef236: Update project branding, repository metadata, and generated storage namespaces to maronn-openid-connect while preserving the maronn-oidc CLI command.

## 0.1.0

### Minor Changes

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

## 0.2.0

### Minor Changes

- 14ac754: 発行するアクセストークンに `jti` を付与し、同一秒の再発行がバイト同一トークンになる問題を修正した。

  RS256（RSASSA-PKCS1-v1_5, RFC 8017 §8.2）は決定的な署名方式のため、`buildAccessTokenPayload` の
  出力に発行ごとの可変要素が無いと、`(iss, sub, aud, scope, client_id)` が同じ 2 回の発行が同じ
  壁時計秒に落ちたときにアクセストークン文字列がバイト単位で一致していた。生成 OP は
  アクセストークン文字列をキーにしてメタデータを保存するため、後の発行が先のレコードを
  黙って上書きし、次の実害が出ていた。

  - 先の grant に対する `grantId` 単位の失効（認可コード再利用検知・同意撤回・リフレッシュ
    トークンファミリー失効。OAuth 2.1 §4.1.2 / RFC 9700 §4.13）が対象トークンに届かない
  - refresh 経路の `claims: undefined` が authorization_code 経路で保存済みの `claims` を
    上書きし、UserInfo が無言で縮退する
  - rotation 後のアクセストークンが初回と同一値になり、初回トークンの漏洩をリフレッシュで
    断ち切れない

  Opaque 形式（`accessTokenFormat: 'opaque'`）は元から 256bit の乱数なので影響を受けない。

  ### @maronn-openid-connect/core

  - `AccessTokenPayload` に `jti?: string` を追加した（RFC 9068 §2.2 の REQUIRED クレーム）
  - `AccessTokenPayloadInput` に `jti?: string` を追加し、`buildAccessTokenPayload` は未指定なら
    128bit の CSPRNG 値を生成するようにした。既存の識別子を再利用したい場合のみ明示的に渡す
  - `AccessTokenIssuer.issue()` の JSDoc に「戻り値は発行ごとに一意でなければならない」という
    契約を明記した。独自 issuer に差し替える利用者向けの前提提示

  ### @maronn-openid-connect/cli

  - 生成される token route が、core が発行した `jti` をアクセストークンのメタデータとして
    保存するようにした。イントロスペクション（RFC 7662 §2.2）が `jti` を返せるようになる。
    Experimental の token-exchange を有効化した場合の交換後トークンも同様
  - 生成される `conformance.test.ts` に不変条件を追加した: rotation 後のアクセストークンが
    初回と異なること、rotation 後の ID Token が `iss` / `sub` / `aud` / `auth_time` を保持し
    `azp` を増やさないこと、同一秒に発行した 2 つの grant が互いの失効に巻き込まれないこと、
    イントロスペクションが実トークンの `jti` をエコーすること

  ### 移行上の注意

  - 発行される JWT アクセストークンに `jti` クレームが増える。トークンの claim 集合を
    完全一致で固定しているリソースサーバー側のテストは更新が必要
  - `buildAccessTokenPayload` の戻り値を `toEqual` で固定しているテストも同様に更新が必要
  - 既存の API シグネチャに破壊的変更は無い（`jti` は入力・出力とも optional）

## 0.1.0

### Minor Changes

- 45df806: CLI に機能トグル（--enable / --disable）を追加。pkce / refresh-token / introspection / revocation / request-object をデフォルトの全部入り構成から機能単位で増減して生成できるようにし、生成される conformance.test.ts も選択構成に合わせて無効挙動を契約テストとして固定するようにした。

  core は各エンドポイントの処理を機能単位のステップ関数として公開し、CLI 生成コードも合成関数ではなく各ステップを直接呼び出す形にした。

  - 認可リクエスト検証: クライアント解決 / redirect URI / Request Object / response_type / scope / PKCE / prompt / display / max_age / claims
  - `prompt=none`: `resolvePromptNoneSession` / `validatePromptNoneIdTokenHint` / `validatePromptNoneConsent`
  - クライアント認証: `extractClientCredentials` / `validateClientAuthMethod` / `verifyClientSecret`
  - トークンリクエスト検証: grant_type サポート / クライアント解決 / 期限 / redirect URI / PKCE / 再利用検知
  - トークンレスポンス生成: `buildAccessTokenPayload` / `computeAtHash` / `resolveAcrAmr` / `buildIdTokenPayload` / `generateIdToken`
  - UserInfo: `resolveUserInfoAccessToken` / `validateUserInfoTokenExpiration` / `validateUserInfoScope` / `validateUserInfoAudience` / `resolveUserInfoClaims` / `applyRequestedClaims`
  - Introspection: `requireIntrospectionToken` / `requireIntrospectionClient` / `resolveIntrospectionToken` / `isIntrospectionTokenActive` / `buildIntrospectionResponse`
  - Revocation: `requireRevocationToken` / `requireRevocationClient` / `resolveRevocationTarget` / `validateRevocationTokenClient` / `revokeResolvedToken` / `revokeGrantAccessTokens`

  既存の validateAuthorizationRequest / validateTokenRequest / grant 別関数 / authenticateClient / checkPromptNone / generateTokenResponse / handleUserInfoRequest / handleIntrospectionRequest / handleRevocationRequest は後方互換の合成 API として維持する。supportedGrantTypes（OP が提供する grant の制限）と requestObject.supported（OIDC Core 1.0 §6.3 の request_not_supported 拒否）オプションも追加した。既定の実行時挙動は従来と互換。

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
