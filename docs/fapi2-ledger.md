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

## 拡張機能を移行する

生成した OP の `features/` に各機能の処理が入ります。Next.js では `_oidc-provider/features/` にあります。FAPI 2.0 の全構成を Hono で使う場合、OP の実行に必要な依存は Hono だけです。core は生成した OP の `core/` にあります。

| 旧 `experimental` のサブパス | 生成される機能と変更時の確認先 | `--fapi2` の指定 |
|---|---|---|
| `/par` | [PAR](../docs/library-document/src/content/docs/guides/par.md) の `par-request.ts`、`resolve-request-uri.ts`、`store-contract.ts` | 必須 |
| `/jarm` | [JARM](../docs/library-document/src/content/docs/guides/jarm.md) の `request-mode.ts` と `response-jwt.ts` | `--enable jarm` |
| `/jwt-introspection-response` | [署名付き照会](../docs/library-document/src/content/docs/guides/jwt-introspection-response.md) の `accept.ts`、`audience.ts`、`response-jwt.ts` | 必須。照会者が JWT を要求した場合に使用 |
| `/dynamic-client-registration` | [動的クライアント登録](../docs/library-document/src/content/docs/guides/dynamic-client-registration.md) の `registration-request.ts`、`metadata-values.ts`、`registered-client.ts` | 通常の生成でのみ指定可 |
| `/ciba` | [CIBA Core](../docs/library-document/src/content/docs/guides/ciba.md) の `backchannel-authentication-request.ts`、`verification.ts`、`ciba-grant.ts` | 通常の生成でのみ指定可 |

旧パッケージの5つのサブパスは削除しました。直接 import している場合も、旧 CLI の生成物を使っている場合も、切り替えが済むまで現在の依存バージョンを固定してください。
別のディレクトリに生成し、独自のストア、登録条件、署名鍵を移してテストします。JARM では認可トランザクションの `responseMode` を保存します。
引き続き `token-exchange`、`device-authorization-grant`、`id-jag`、`wag-draft-02` を使う OP には `@maronn-openid-connect/experimental` が必要です。この4機能は対象の認定プランでは使いません。`rp-initiated-logout` も `features/rp-initiated-logout/` に生成されるようになり、`@maronn-openid-connect/experimental` を使わなくなりました。旧パッケージの `/rp-initiated-logout` も削除したので、上の 5 つのサブパスと同じ手順で移行してください。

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
import { Hono } from 'hono';
import { createDatabase, registerClient } from './oidc-provider/db/index.js';
import { certificatePolicy } from './oidc-provider/features/mtls/certificate.js';
import { applyOidc } from './oidc-provider/hono.js';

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
const app = new Hono();
applyOidc(app, { config: { issuer: 'https://op.example.org' }, signingKeyProvider });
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

- **異なる設定の OP は別プロセスに分けてください。** 生成物の `shared.ts` は、同じプロセスでモジュールが再読み込みされても設定を保持するため、名前ごとに値を共有します。署名を必須にした OP と通常の OP を同じプロセスで読み込むと、最初の PAR 設定が後の OP でも使われます。動作確認でもこの干渉があったため、12構成を分けて検査しました。

- 署名鍵の保護とローテーションを導入側で管理し、検証に必要な旧公開鍵を残します。
- すべてのインスタンスでクライアント登録、認証セッション、認可コード、トークン、失効状態、アサーションと proof の再利用記録を共有します。認可コードの消費と jti の初回登録は競合しても一度だけ成功させます。
- PAR のストアは生成した `features/par/store.ts` で別途差し替えます。初回表示と再表示では `read`、完了時には取得と削除が一つの操作になった `consume` が使われます。参照自体の有効期限と、開始済みの認可トランザクションを完了できる期間（10 分）を区別します。トランザクションの追加項目も保存してください。

## 検証範囲

- `pnpm run test:map-job --base origin/main` で各仕様の単体テスト、OP のテスト、変更箇所とテストの対応を確認できます。[対応の台帳](../apps/ledger/src/content/docs/fapi2/index.md) と [関数ごとの変更理由](../apps/map/changes/fapi2.md) も参照してください。
- `pnpm --filter @maronn-openid-connect/cli test:matrix` は各フレームワークで通常の生成に加え、SP、JAR、JARM、両方の署名を選んだ生成物を型検査します。
- 下記の公式スイートの対象は Hono の生成物です。前段の nginx、試験用の登録とログイン、同意、API も含めて HTTPS 経由で確認しました。導入先の認証や共有ストアは対象に含みません。

### 移管後の確認

- 4フレームワークの生成物を152構成で型検査しました。うち16構成が `--fapi2` です。各フレームワークのテストでは5機能の同時指定と、署名付き要求・応答を必須にした生成物で、実験パッケージへの参照がないことを確認します。
- Hono では、次の表と同じ12構成をそれぞれ別プロセスで起動しました。実験パッケージを置かず、認証情報を含む PAR または Client Credentials の成功、署名付き照会の署名検証、JARM を選んだ構成で無効な参照値に対する署名付きエラーを確認しました。この確認では検証済み証明書を渡す前段の入力を再現しました。
- 移管前に使った SP、JAR、JARM、両方の署名の4種類の生成物と、移管したライブラリの JavaScript を比較しました。コメントと空白を除き、移動した import を対応付けた結果、実行する処理は一致しました。

### 移管前の公式スイートによるローカル試験の記録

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

`origin/main` の `d542e9f1` と PR #314 を比較しました。地図の対象になった変更214件のうち、189件はエンドポイント本体から処理を追えます。残る25件には、移管で消えた旧パッケージの関数8件を含みます。

| エンドポイントから直接追えない現行の処理 | 確認先 |
|---|---|
| 起動時に作る CIBA のストア、動的登録のクライアント検索、JARM の有効期間の検査 | 各機能の `store.ts`、`config.ts` とそのテスト |
| 独自に組み込むための `handlePushedAuthorizationRequest` と `validateClientRegistrationRequest` | `par-request.test.ts` と `registration-request.test.ts`。生成した OP は各処理を段階ごとに呼び出す |
| Next.js の CIBA で利用者がログイン、承認、拒否を行う処理 | `features/ciba/endpoints/ciba/steps/submit-login.ts` と `submit-decision.ts` から `verification.ts` への呼び出しを確認 |

関数の呼び出しとは別に、変更行に重なる初期化やコールバックなど68か所を検査しました。42か所は型で追えます。3か所は地図の対象外の CLI 設定です。残り23か所は登録時に実行経路を特定できません。未分類の候補は0件でした。

| 機能内のファイル | Hono の行 | Next.js の行 | 確認する内容 |
|---|---:|---:|---|
| `ciba/backchannel-authentication-request.ts` | 121 | 121 | 利用者の検索関数を渡す箇所 |
| `jarm/config.ts` | 19 | 19 | 設定の初期化と、設定を作る関数の受け渡し |
| `jarm/feature.ts` | 15、18 | 15、18 | JARM の登録とメタデータを作る関数 |
| `jwt-introspection-response/feature.ts` | 11、14 | 11、14 | 照会署名の登録とメタデータを作る関数 |
| `par/config.ts` | 14 | 14 | 設定の初期化と、設定を作る関数の受け渡し |
| `par/feature.ts` | 14、19、24 | 13、17、22 | PAR の登録、メタデータを作る関数、リクエストにストアを渡す関数 |

`pnpm run test:map-job --base origin/main` で地図と照合結果を再生成できます。前段の TLS や本番用ストアの同時実行時の挙動は、導入環境でも確認してください。

</details>
