# FAPI 2.0 OP 機能台帳

対象は [OpenID Foundation の認定表](https://openid.net/certification/certified-fapi-2-0-op-security-profile-final-message-signing-final/) の OP 7 列と Client Credentials 4 列です。以下では [Security Profile Final](https://openid.net/specs/fapi-security-profile-2_0-final.html) を SP、[Message Signing Final](https://openid.net/specs/fapi-message-signing-2_0-final.html) を MS と表記します。ローカルの適合試験と OpenID Foundation による認定は別の手続きです。

## 認定表とクライアント設定

前半はクライアントの認証方式、後半は発行した access token の送信者制約です。2つは独立に選択できます。実行方法は [公式スイートのローカル実行](../tests/conformance/README.md#fapi-20-op) を参照してください。

| 認定表の列 | `authentication.method` | `senderConstraint` | 必要な登録・要求 | run.sh の先頭3引数の例 |
|---|---|---|---|---|
| SP OP MTLS + MTLS | tls_client_auth | mtls | Subject DN、証明書 | sp mtls mtls |
| SP OP MTLS + DPoP | tls_client_auth | dpop | Subject DN、DPoP proof | sp mtls dpop |
| SP OP private key + MTLS | private_key_jwt | mtls | 認証公開鍵、証明書 | sp private_key_jwt mtls |
| SP OP private key + DPoP | private_key_jwt | dpop | 認証公開鍵、DPoP proof | sp private_key_jwt dpop |
| SP OP OpenID Connect | 上記いずれか | mtls / dpop | `openid` scope、4番目の引数 `openid_connect` | sp mtls mtls |
| MS OP JAR | 上記いずれか | mtls / dpop | `requestObjectKeys`、署名済み `request` | jar mtls mtls |
| MS OP JARM | 上記いずれか | mtls / dpop | `requireJarm: true`、`response_mode=jwt` | jarm private_key_jwt mtls |
| SP OP Client Credentials MTLS + MTLS | tls_client_auth | mtls | client_credentials | cc mtls mtls |
| SP OP Client Credentials MTLS + DPoP | tls_client_auth | dpop | client_credentials | cc mtls dpop |
| SP OP Client Credentials private key + MTLS | private_key_jwt | mtls | client_credentials | cc private_key_jwt mtls |
| SP OP Client Credentials private key + DPoP | private_key_jwt | dpop | client_credentials | cc private_key_jwt dpop |

`both` は JAR と JARM を両方要求します。署名が必須の環境では対象 issuer のすべての対話型クライアントに該当設定を付けます。CC は `plain_oauth`、ほかは `openid_connect` と `plain_oauth` を選択できます。

## 組み込み方

[専用の Fetch ハンドラー](../packages/experimental/src/fapi2/provider.ts)を `@maronn-openid-connect/experimental/fapi2` から直接読み込みます。既存の CLI 生成 OP には PAR 省略や別の署名方式を許す経路があるため、ここでは署名・クライアント登録・ストアを専用の issuer にまとめました。Hono なら `c.req.raw`、Next.js の Route Handler なら受け取った `Request` を、外部 HTTPS URL が確定した状態で渡せます。通常 OP の設定とルーティングは変わりません。

次は mTLS で認証し、DPoP で送信者を制約する例です。アプリケーションから OP の署名鍵、共有ストア、ログイン・同意処理、クライアントの JAR 検証公開鍵を渡します。対話の各段階や RS の呼び出し例は [試験用アプリ](../tests/conformance/fapi2/op.mjs) にあります。

```ts
import {
  createFapi2Provider, type Fapi2Options, type Fapi2PublicKey,
} from '@maronn-openid-connect/experimental/fapi2';

export async function buildOp(
  services: Pick<Fapi2Options, 'signingKey' | 'store' | 'authorize'>,
  requestKey: Fapi2PublicKey,
) {
  return createFapi2Provider({
    ...services,
    issuer: 'https://id.example.org',
    mtlsBaseUrl: 'https://mtls.example.org',
    supportedClaims: ['name', 'email'],
    clients: [{
      clientId: 'account-viewer',
      authentication: { method: 'tls_client_auth', subjectDn: 'CN=account-viewer' },
      senderConstraint: 'dpop',
      grantTypes: ['authorization_code', 'refresh_token'],
      redirectUris: ['https://app.example.org/callback'],
      scopes: ['openid', 'profile', 'email', 'accounts'],
      resource: 'https://api.example.org/accounts',
      requestObjectKeys: [requestKey],
      requireJarm: true,
    }],
  });
}
```

- 起動時に一度構築し、OP は `await op.handleRequest(request, certificate)` の返す `Response` をそのまま返します。専用 issuer の各経路と任意の mTLS エイリアスを同じインスタンスに向けます。パス付き issuer の RFC 8414 メタデータはホスト直下の `/.well-known/oauth-authorization-server/<issuerのパス>` に配置します。
- `authorize(request, authorization)` は検証済みのクライアント・scope・claims でログインと同意を処理します。画面を出す場合は `Response`、拒否なら `{ error: 'access_denied' }`、承認なら `{ user: { sub, ...同意済み属性 }, authTime }` を返します。時刻は Unix 秒です。画面の再開はサーバー側で保存した同じ認可 URL を使い、セッション、CSRF、再認証、`prompt`、`max_age=0`、要求された ACR と同意内容の確認はホストアプリで行います。`prompt=none` では画面を出さず、必要に応じて `login_required` 等を返します。
- RS は `await op.verifyAccessToken(request, 'https://api.example.org/accounts', ['accounts'], certificate)` を呼び、`Response` を受け取った場合はそのエラーを返します。成功時の `client_id`、`sub` などを使い、個別の口座や操作への権限も確認してください。別プロセスで introspection を使う RS では応答の署名・有効性、audience、scope、実リクエストと `cnf` の一致も RS が検証します。

## 前段と OP の信頼境界

1. 公開側は HTTPS 専用とし、TLS 1.2 以上、BCP 195 の暗号スイート、証明書検証、HSTS とダウングレード対策を設定します。認可 URL で CORS を有効にしません。実稼働の CA、失効確認、DNS、プロキシ間の通信保護や鍵管理は運用側で確認します（SP §5.2）。
2. [nginx の例](../tests/conformance/fapi2/nginx.conf)では `ssl_verify_client optional` を使い、証明書の提示時に nginx がチェーンを検証します。外部から同名の値を渡されても、検証結果・リーフ・DN は毎回 nginx の変数で上書きします。バックエンドへの直接接続を遮断し、複数のプロキシがある場合も値の出所と完全性を保証してください。発行者 URL、HTTP メソッド、外部パスも信頼できる経路で確定します。
3. アダプターは `$ssl_client_verify` が `SUCCESS` の場合にだけ、同じ接続の `$ssl_client_escaped_cert` と `$ssl_client_s_dn` から `verifiedCertificateFromPem(decodeURIComponent(escapedLeaf), subjectDn)` を作ります。既にバイナリーなら `{ der: Uint8Array, subjectDn }` を直接渡せます。未提示時は `undefined` を渡し、検証失敗は前段で拒否します。PEM 変換関数は証明書の信頼性を判定しません。
4. OP は外部 HTTP ヘッダーを証明書として採用しません。`tls_client_auth` は登録 DN と完全一致させます。同じ DN を別の主体に発行しない CA 運用が必要です。mTLS での送信者制約では、発行時と利用時のリーフ DER 全体から SHA-256 を計算し、`cnf.x5t#S256` と照合します。DN が同じでも証明書が替わると旧トークンを利用できません。

## 登録から失効までの機能台帳

実装欄は [fapi2 ソース](../packages/experimental/src/fapi2/) 内のファイル名と主な関数です。試験欄の P は [provider.test.ts](../packages/experimental/src/fapi2/provider.test.ts)、A は [authenticate.test.ts](../packages/experimental/src/fapi2/authenticate.test.ts)、C は [authorization.test.ts](../packages/experimental/src/fapi2/authorization.test.ts) を指します。

| 機能・根拠 | 入力、保証する動作と拒否条件 | 実装 | 試験 |
|---|---|---|---|
| 登録と公開鍵 SP §5.3.2, §5.4 | confidential client のみ。ID 重複、HTTP・フラグメント付き callback、不正な組合せ、署名鍵の不一致を拒否。認証用と要求署名用の公開鍵は用途別に渡す | provider.checkOptions、jose.checkSigningKey | P, A |
| Discovery・JWKS SP §5.3.2 | OIDC / OAuth 両方のメタデータに PAR 必須、S256、code、登録方式、任意の mTLS aliases を掲載。private_key_jwt を登録した場合、発行・照会・失効の認証に使える署名方式も公開。`/jwks` は署名用公開鍵のみ | provider.discovery, dispatch | P |
| JWS SP §5.4 | ES256（P-256）、PS256（RSA 2048 bit 以上）、EdDSA（Ed25519）。`none`、対称鍵、RS256、外部鍵参照、未知の critical header を拒否。同じ kid の候補は鍵種・用途・署名を照合 | jose.unpack, publicMembers, verifySignature, sign | P, A, C |
| バックチャネル認証 SP §5.3.2.1 | POST フォームの重複・複数認証を拒否。検証済み証明書と DN、または登録鍵で検証した private_key_jwt の iss/sub、issuer 文字列の aud、exp、jti を照合。認証時の失敗は invalid_client | http.form、authenticate.authenticate | A |
| PAR SP §5.3.2.2 / RFC 9126 | `/par` は認証と code、登録済み HTTPS redirect_uri の完全一致、scope、PKCE S256 を必須とする。prompt、max_age、claims、state、nonce を保存。外部 request_uri は受け付けない | authorization.push, scopes | C, P |
| JAR MS §5.3 / RFC 9101 | `requestObjectKeys` 設定時は署名必須。typ は oauth-authz-req+jwt に対応。iss、client_id、aud（issuer または含む配列）、過去1時間以内の nbf、nbf から1時間以内の exp を照合。署名外の認可値を拒否 | authorization.signedRequest | C, A |
| DPoP コード束縛 RFC 9449 §10.1 | PAR の dpop_jkt または proof から鍵を保持。両方あれば一致を要求。交換時に対応する鍵を検証 | authorization.parKey、token.exchangeCode | C |
| 認可と同意 SP §5.3.2.2 | `/authorize` で client_id と PAR の組を照合。ブラウザーからの上書きを防止。画面再訪は未確定時だけ可能。期限内の決定を一度だけ消費。エラーを未登録 URL に送らない | authorization.authorize, complete | C |
| 認可応答 SP §5.3.2.2 / MS §5.4 | 登録済みのクエリ表記を保ち、303 で code または error と state、iss を返す。JARM 必須時は jwt / query.jwt のみ。iss・aud・exp を含む署名済み response の内側に結果を収める | authorization.redirect | P, C |
| コード交換 SP §5.3.2.1–2 | `/token` は再度認証し、client_id、redirect_uri、verifier、任意の jkt を照合。コードの使用は競合時も一度だけ。使用済みコードの再提示で同じ認可から発行・更新したトークンを失効 | token.exchangeCode、store.familyKey | C |
| トークン発行 SP §5.3.2.1 | すべての grant で送信者を確認。mTLS は Bearer と証明書ハッシュ、DPoP は DPoP と鍵の thumbprint を保存。password や未登録の grant は拒否 | authenticate.sender、token.token, createAccess | P, A, C |
| 更新 SP §5.3.2.1 | 登録時に認可コード交換でのみ refresh token を発行。再認証して送信者の証明を確認し、元の scope 以下で更新。同じ refresh token を使い続け、新しい access token を今回の証明に紐付ける | token.refresh | P, C |
| Client Credentials RFC 6749 §4.4 | 登録したアプリケーション用 scope に限定。利用者の sub、openid、offline_access、ID Token、refresh token を発行しない | token.clientCredentials | P, C |
| OIDC Core §3.1, §5 / MS §5.6 | openid 付きコード交換で ID Token を署名。iss、aud、sub、時刻、要求に含まれる nonce（64文字を含む）と許可した要求属性を反映。OAuth 単独時は発行しない | token.idToken、core の claims 関数 | P |
| DPoP RFC 9449 §4, §7 | typ、公開 JWK、署名、htm、query と fragment を除いた htu、iat、jti、提示された nbf・exp を検証。リソースでは ath と jkt を必須とし、proof 再使用や Bearer への変更を拒否 | authenticate.verifyProof、jose.fapi2JwkThumbprint | A, C |
| UserInfo / RS SP §5.3.4 | `/userinfo` は GET / POST、openid と同意した利用者属性に限定。共通で Authorization ヘッダー、有効期間、失効、scope、送信者を検証。query のトークンは拒否。汎用 RS はさらに登録 resource と aud を照合 | resource.userinfo, protectedRecord、provider.verifyAccessToken | P, A, C |
| Introspection MS §5.5 / RFC 9701 | `/introspect` は RS の登録 `introspectionAudience` と一致する access token のみ active。Accept が `application/token-introspection+jwt` なら RS の client_id 宛ての署名 JWT、通常は JSON | token.introspect | P, A, C |
| 失効 RFC 7009 | `/revoke` は自クライアントの access token 単体、または refresh token と関連する認可全体を無効化。未知の値や他者のトークンの存在を応答で開示しない | token.revoke、store.lookup | A, C |
| HTTP と失敗応答 | トークン、JSON、認可リダイレクトは no-store。送信者不一致は 401、権限不足は 403。未処理の例外は内部情報を含まない 500。アプリが返す画面にはアプリでキャッシュ・埋め込み・参照元対策を施す | http.respond, failure、authorization.redirect | P, A, C |

## 状態・鍵の管理台帳

`Fapi2Store` は Unix 秒の絶対期限を受けます。機密値は暗号学的乱数 32 バイトから発行し、検索キーを issuer・用途ごとに SHA-256 で分離します。保存値は利用者属性を含むため、アクセス制限と保存時の保護が必要です。

| 状態 | 期限・消費 | 守る条件 |
|---|---|---|
| PAR | 90秒 | 表示のたびに get、最終応答で take。期限後は認可をやり直す |
| code / JARM | 各60秒 | code は引き換え時に take。JARM の exp は署名対象 |
| access token / ID Token | 各300秒 | access token の利用ごとに期限と失効を照合。ID Token は RP が署名・aud・nonce 等を検証 |
| refresh token | 86,400秒 | 非ローテーション。元の認可の失効時には更新不可 |
| 認可の有効状態 | コード発行から最大 60 + 86,400 + 300 秒 | クライアントとコードの組ごとに保持。欠落時は関連する access / refresh を拒否 |
| client assertion | exp まで、最大1時間先 | client_id と jti の組を一度だけ登録。aud は配列不可 |
| DPoP proof | 過去60秒以内の iat を要求し、iat + 61秒まで使用を記録 | 鍵と jti の組を一度だけ登録。JWT の iat / nbf は最大10秒の未来まで許容 |
| OP 署名鍵 | 運用ポリシーに従う | 稼働中の全インスタンスで同じ鍵・kid を使用。公開は現在の1鍵。切替時は旧署名の有効期間と公開鍵配布を考慮 |

`createFapi2MemoryStore()` は単一プロセスの試験用です。実運用では全レプリカで共有し、期限切れを返さず、未登録のときだけ挿入する `add` と取得して削除する `take` をそれぞれ一つの不可分な操作として実装します。`get` は値を消費しません。セッション Cookie、認証・同意情報、鍵、トークン、URL の機密値をログに残さないでください。

## 検証範囲

- `pnpm --filter @maronn-openid-connect/experimental test` で単体試験を実行できます。認証2方式 × 送信者制約2方式 × JAR / JARM の有無4通り、OAuth 単独、Client Credentials、異常系、競合時の二重使用を含みます。
- [対応の台帳](../apps/ledger/src/content/docs/fapi2/index.md)には、登録から失効までを処理する順に、各ケースの根拠と試験を記録しました。[関数別の変更意図](../apps/map/changes/fapi2.md)と `pnpm run test:map-job --base origin/main` で、変更した実装とテストの関係を確認できます。
- 地図では `dispatch` から各処理、乱数生成などの core 関数、ストアの型メンバーまでを辿れます。既存の CLI のエンドポイントが入口なので、専用 Fetch ハンドラーや、導入先が渡す認証・同意と共有ストアの実装は、既存 OP からの到達としては集計されません。専用 OP の経路を Fetch の単体試験と nginx 経由の試験で検証しました。
- 障害時には、アサーションと DPoP proof の再利用を記録できなければ発行や API の呼び出しを中断し、内部情報を含まない 500 を返します。使用済みの値を再送した場合とは区別します。

### 公式スイートによるローカル試験の記録

2026-12-14 UTC に OpenID Conformance Suite **5.3.5** の Final プランを実行しました。[構成別の全試験台帳（CSV）](fapi2-conformance.csv) は、Suite が出力した ZIP 内の各 `testInfo` から試験名・構成・判定だけを取り出したものです。列見出しは `run.sh` へ渡す4引数です。空欄はその構成でプランに含まれない試験です。

| プランと設定 | 構成数 | モジュール延べ数 | 合格 | 対象外 | 失敗・警告 |
|---|---:|---:|---:|---:|---:|
| SP、OIDC（認証2方式 × 制約2方式） | 4 | 182 | 181 | 1 | 0 |
| MS、JAR のみ、OIDC | 1 | 52 | 52 | 0 | 0 |
| MS、JARM のみ、OIDC | 1 | 44 | 44 | 0 | 0 |
| MS、JAR + JARM、OIDC と OAuth 単独 | 2 | 122 | 121 | 1 | 0 |
| SP、Client Credentials（認証2方式 × 制約2方式） | 4 | 44 | 43 | 1 | 0 |
| 合計 | 12 | 444 | 441 | 3 | 0 |

- 67種類のモジュールを実行し、各モジュールは少なくとも1構成で合格しました。条件判定は成功 34,756 件でした。件数は個別のモジュール結果から集計し、重複する予備実行は含めていません。
- `SKIPPED` はいずれも `private_key_jwt` + DPoP の `fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint` です。この組合せではクライアント証明書を使わないため Suite が対象外と判定しました。同じ試験は証明書を使う構成で合格しました。
- OP は試験用の固定ユーザー、ローカル CA、nginx、メモリーストアを使用しました。修正後の再検証では同じビルドの OP を12構成の別ポートで起動しました。実稼働環境の TLS 設定、認証・同意、ストアの分散動作や外部 RS の権限判定は、導入先で別途検証が必要です。
