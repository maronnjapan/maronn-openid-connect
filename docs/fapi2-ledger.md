# FAPI 2.0 の設定手順と機能台帳

[OpenID Foundation の認定表](https://openid.net/certification/certified-fapi-2-0-op-security-profile-final-message-signing-final/) の OP 7 列と Client Credentials 4 列に対応する設定を示します。
[Security Profile Final](https://openid.net/specs/fapi-security-profile-2_0-final.html) を SP、[Message Signing Final](https://openid.net/specs/fapi-message-signing-2_0-final.html) を MS と表記します。
FAPI は OAuth 2.0 と関連仕様の利用条件を絞るプロファイルです。認可、鍵の選択、署名検証、発行、失効は通常の OP と同じコードで処理されます。

## 生成する

```bash
maronn-oidc generate hono --fapi2 --scope accounts --output ./src/oidc-provider
```

既存の OP に適用するときは別のディレクトリに生成して設定と変更点を比較し、独自のログイン処理やデータベースの接続設定を保持してください。
Hono、Express、Fastify、Next.js で同じ引数を使えます。Next.js の出力先は `./src/app`、設定の場所はその下の `_oidc-provider` です。
CLI の [設定の選択](../packages/cli/src/presets.ts) が既存の機能を選び、生成物の `config.ts` と各機能の設定に値を入れます。
`--fapi2` は `--enable` の機能名には含まれません。生成時の選択は `.maronn-openid-connect.json` の `preset` と `features` で確認できます。

| 必要な署名 | 生成時に追加する引数 | 認可要求 |
|---|---|---|
| SP | なし | 認証済み PAR。応答は query |
| JAR | `--enable request-object` | PAR の `request` に署名した JWT を入れる |
| JARM | `--enable jarm` | PAR に `response_mode=jwt` または `query.jwt` を入れる |
| JAR と JARM | `--enable request-object,jarm` | 署名した JWT 内で応答モードも指定する |

認証方式とトークンの送信者制約はクライアントごとに登録します。署名の必須条件は生成した OP 全体で共通です。
`--flow` との併用、必須の機能を外す指定、コードフロー以外の対話型フローの追加は拒否されます。
CLI で選んだ設定は `createProviderConfig` の引数に優先します。変更した場合は下表と照らして試験してください。

## HTTPS とクライアント証明書を設定する

1. 公開する HTTPS の URL を `config.issuer` に設定します。TLS 1.2 以上と許可する暗号スイートを前段で設定し、OP の待ち受け先へ外部から直接接続できないようにします。ホスト名を任意の転送ヘッダーから取り出さないでください。
2. nginx で信頼する CA、失効確認とクライアント証明書の検証を設定します。検証済みのリーフだけを RFC 9440 の `Client-Cert: :<DER の標準 Base64>:` として渡します。外部の同名ヘッダーを除いてください。nginx の場合は [前段の例](../tests/conformance/fapi2/nginx.conf) と [変換例](../tests/conformance/fapi2/op.mjs) のように、検証結果とエスケープした PEM を同じ接続から取り、成功時だけ変換できます。
3. この経路を保護してから `features/mtls/certificate.ts` の `certificatePolicy.trustVerifiedClientCert` を `true` にします。既定は `false` で、PKI のクライアント認証は通りません。証明書束縛でも前段のヘッダー除去が必要です。OP は証明書チェーンを検証しません。
4. 必要に応じて `mtlsEndpointAliases` を設定し、公開した URL を元のエンドポイントへ転送します。通常の URL に対しても同じ認証と送信者制約を適用します。認可エンドポイントでは CORS を有効にしません。

## 鍵とクライアントを登録する

OP が署名する ID トークン、JARM、署名付き照会には ES256 を使います。鍵プロバイダーには ES256 と、既存の OIDC 鍵チェックに必要な RS256 の鍵をそれぞれ異なる `kid` で渡します。
Next.js の開発用鍵は `_oidc-provider/provider.ts` の本番用プロバイダーに置き換えます。
クライアントアサーションと JAR は ES256 または PS256 を選べます。PS256 では 2048 ビット以上の RSA 公開鍵に `alg: 'PS256'` を明記します。秘密鍵は OP に渡しません。

Hono で JAR と JARM を有効にして、証明書で認証し DPoP に束縛する例です。`requestPublicJwk` と `signingKeyProvider` は導入先で用意します。ここでは生成された OP が使うデータベースに登録します。

```ts
import { createApp } from './oidc-provider/app.js';
import { createDatabase, registerClient } from './oidc-provider/db/index.js';
import { certificatePolicy } from './oidc-provider/features/mtls/certificate.js';

// 前段から検証済みの値だけを受け取る経路で使う。
certificatePolicy.trustVerifiedClientCert = true;
await registerClient(createDatabase(), {
  clientId: 'bank-app',
  clientType: 'confidential',
  tokenEndpointAuthMethods: ['tls_client_auth'],
  tlsClientAuthSanDns: 'client.example.org',
  dpopBoundAccessTokens: true,
  grantTypes: ['authorization_code', 'refresh_token'],
  responseTypes: ['code'],
  scope: ['openid', 'accounts'],
  redirectUris: ['https://client.example.org/callback'],
  requestObjectSigningAlg: 'ES256',
  idTokenSignedResponseAlg: 'ES256',
  keys: { request_object: { keys: [requestPublicJwk] } },
});
const app = createApp({ config: { issuer: 'https://op.example.org' }, signingKeyProvider });
```

- `private_key_jwt` では `tokenEndpointAuthMethods: ['private_key_jwt']` と `keys.private_key_jwt` を登録します。`tlsClientAuthSanDns` は不要です。アサーションの `aud` は issuer の文字列です。
- 証明書束縛を選ぶ場合は `dpopBoundAccessTokens` を外し、`tlsClientCertificateBoundAccessTokens: true` を設定します。認証を `private_key_jwt` にしてもトークン発行と利用には証明書が必要です。
- Client Credentials では `grantTypes: ['client_credentials']`、`scope: ['accounts']` とし、利用者用のスコープを外します。対話型の登録と分けてください。
- 実際の認証、同意と CSRF 対策を組み込み、試験ユーザー、試験 CA、メモリーストア、一時鍵は本番に持ち込まないでください。

## 認定表と試験構成

[公式スイートの実行手順](../tests/conformance/README.md#fapi-20-op) の `run.sh` の引数を右端に示します。

| 認定表の列 | 認証方式 | 束縛 | 必要な登録・要求 | run.sh の先頭3引数の例 |
|---|---|---|---|---|
| SP OP MTLS + MTLS | tls_client_auth | mtls | 登録した SAN、証明書 | sp mtls mtls |
| SP OP MTLS + DPoP | tls_client_auth | dpop | 登録した SAN、DPoP proof | sp mtls dpop |
| SP OP private key + MTLS | private_key_jwt | mtls | 認証公開鍵、証明書 | sp private_key_jwt mtls |
| SP OP private key + DPoP | private_key_jwt | dpop | 認証公開鍵、DPoP proof | sp private_key_jwt dpop |
| SP OP OpenID Connect | 上記いずれか | mtls / dpop | `openid` scope、4番目の引数 `openid_connect` | sp mtls mtls |
| MS OP JAR | 上記いずれか | mtls / dpop | `--enable request-object`、署名済み `request` | jar mtls mtls |
| MS OP JARM | 上記いずれか | mtls / dpop | `--enable jarm`、`response_mode=jwt` | jarm private_key_jwt mtls |
| SP OP Client Credentials MTLS + MTLS | tls_client_auth | mtls | client_credentials | cc mtls mtls |
| SP OP Client Credentials MTLS + DPoP | tls_client_auth | dpop | client_credentials | cc mtls dpop |
| SP OP Client Credentials private key + MTLS | private_key_jwt | mtls | client_credentials | cc private_key_jwt mtls |
| SP OP Client Credentials private key + DPoP | private_key_jwt | dpop | client_credentials | cc private_key_jwt dpop |

## 登録から失効までの機能台帳

| 処理 | 生成されたコードで確認する場所 | 設定と確認事項 |
|---|---|---|
| Discovery | `endpoints/discovery/steps/build-metadata.ts` | 認証方式の許可リストをトークン発行、照会、失効に共通適用。OAuth のメタデータでも同じ関数を使う |
| クライアント認証 | `client-auth.ts`、`features/mtls` | 公開クライアントと共有秘密を拒否。登録済み SAN、または登録した公開鍵、宛先、有効期間、初回の jti を確認 |
| PAR | `features/par` | 認証したクライアントに限る。HTTPS の登録済み redirect_uri、code と S256 を要求。参照の期限は 60 秒 |
| JAR | `features/par/endpoints/par/steps/authenticate-client.ts` | 要求の署名、iss、client_id、aud、nbf、exp を検査。外側から認可値を補わない |
| ログイン・同意 | `endpoints/authorize`、`endpoints/login`、`endpoints/consent` | 再表示は完了前だけ。トランザクションごとに CSRF を検査し、完了時に参照を一度だけ消費 |
| JARM・通常応答 | `features/jarm`、`endpoints/authorize/response-mode.ts` | 元のクエリ符号化を保持。JARM では承認と拒否を ES256 で署名 |
| コード交換 | `endpoints/token` | コードは最大 60 秒。認証した相手、PKCE、再利用、DPoP 鍵を照合 |
| アクセストークン | `endpoints/token/steps/require-sender-constraint.ts` | 参照型。mTLS または DPoP の束縛が必要。DPoP は ES256、PS256、Ed25519 |
| ID トークン | `endpoints/token/steps/select-signing-keys.ts` | OIDC で ES256 を使用。登録が競合すると発行を中止 |
| 更新 | `features/refresh-token` | クライアントと既存の認可範囲を確認。ローテーションを無効化 |
| Client Credentials | `features/client-credentials` | ユーザーを介さない。登録したスコープ内でアクセストークンだけを発行 |
| UserInfo と API | `endpoints/userinfo`、`features/dpop`、`features/mtls` | 失効・有効期限・権限と提示された証明を検証。外部 API は自分が宛先であることも検証 |
| 照会・失効 | `features/introspection`、`features/jwt-introspection-response`、`features/revocation` | 署名付き照会には Accept で `application/token-introspection+jwt` を指定。失効済みのトークンは無効 |

## 永続化と運用

- 署名鍵の保護とローテーションを導入側で管理し、検証に必要な旧公開鍵を残します。
- すべてのインスタンスでクライアント登録、認証セッション、認可コード、トークン、失効状態、アサーションと proof の再利用記録を共有します。認可コードの消費と jti の初回登録は競合しても一度だけ成功させます。
- PAR のストアは生成した `features/par/store.ts` で別途差し替えます。初回表示と再表示では `read`、完了時には取得と削除が一つの操作になった `consume` が使われます。参照自体の有効期限と、開始済みの認可トランザクションを完了できる期間（10 分）を区別します。トランザクションの追加項目も保存してください。

## 検証範囲

- `pnpm run test:map-job --base origin/main` で各仕様の単体テスト、OP のテスト、変更箇所とテストの対応を確認できます。[対応の台帳](../apps/ledger/src/content/docs/fapi2/index.md) と [関数ごとの変更理由](../apps/map/changes/fapi2.md) も参照してください。
- `pnpm --filter @maronn-openid-connect/cli test:matrix` は各フレームワークで通常の生成に加え、SP、JAR、JARM、両方の署名を選んだ生成物を型検査します。
- 下記の公式スイートの対象は Hono の生成物です。前段の nginx、試験用の登録とログイン、同意、API も含めて HTTPS 経由で確認しました。導入先の認証や共有ストアは対象に含みません。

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

- 67種類のモジュールを実行し、各モジュールは少なくとも1構成で合格しました。条件判定は成功 35,123 件でした。件数は個別のモジュール結果から集計し、重複する予備実行は含めていません。
- `SKIPPED` はいずれも `private_key_jwt` + DPoP の `fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint` です。この組合せではクライアント証明書を使わないため Suite が対象外と判定しました。同じ試験は証明書を使う構成で合格しました。
- OP は試験用の固定ユーザー、ローカル CA、nginx、メモリーストアを使用しました。CLI で生成した Hono の OP を12構成それぞれで別のプロセスとポートで起動しました。実稼働環境の TLS 設定、認証・同意、ストアの分散動作や外部 RS の権限判定は、導入先で別途検証が必要です。

<details>
<summary>エンドポイントから追える処理と、設定時に決まる処理の確認結果</summary>

PR #314 で生成方法を見直す前は、別に作った OP の53関数に既存のエンドポイントから到達できませんでした。現在は認可、PAR、トークン発行、照会などの既存の処理から、差分に残る49関数すべてを追えます。削除した4関数は JARM と署名付き照会で重複していた符号化処理です。署名には core の `signJwt` を使います。

地図はエンドポイントの処理本体から呼び出しを追います。CLI が生成時に設定を選ぶ処理、OP 起動時に各機能を登録する処理、外部の TLS 終端や導入先のストアは、リクエスト処理とは別に確認します。地図に経路を追加するために FAPI 独自の入口を作ると、認証と発行を二か所で管理することになるため、既存の機能の設定を選ぶ方法を採りました。

関数の呼び出しとは別に、変更行と重なる初期化やコールバックなど42か所を検査しました。17か所は型で追えます。次の22か所は登録時点では呼び出し先を特定できません。行番号は Hono では `apps/hono/src/oidc-provider/features/`、Next.js では `apps/nextjs/src/app/_oidc-provider/features/` からの相対パスに対するものです。同じ行に二つの項目がある場合は個別に数えています。

| ファイル | Hono の行 | Next.js の行 | 登録時に決める内容 |
|---|---:|---:|---|
| `jarm/config.ts` | 22 | 22 | 設定の初期化と、設定を作る関数の受け渡し |
| `jarm/feature.ts` | 18、21 | 18、21 | JARM の登録とメタデータを作る関数 |
| `jwt-introspection-response/feature.ts` | 14、17 | 14、17 | 照会署名の登録とメタデータを作る関数 |
| `par/config.ts` | 14 | 14 | 設定の初期化と、設定を作る関数の受け渡し |
| `par/feature.ts` | 17、22、27 | 16、20、25 | PAR の登録、メタデータを作る関数、リクエストにストアを渡す関数 |

このうち main と比べて増えたのは、PAR の登録時にストアを渡す関数を指定する2か所です。再訪の可否と参照値を消費するタイミングは、ストアのテストと同意前に再訪する適合試験で確認しました。残る3か所は地図の対象外である CLI の `packages/cli/src/presets.ts` の8、17、43行です。生成オプションの検査、出力先の選択、設定値の書き出しを CLI のテストと生成物の型検査で確かめます。

</details>
