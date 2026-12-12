# 自己署名の証明書でクライアントを認証する（self_signed_tls_client_auth）

mTLS（RFC 8705）の機能 `mtls` に、クライアント認証の方式 `self_signed_tls_client_auth`（RFC 8705 §2.2）を足す。
クライアントは、`jwks` か `jwks_uri` の JWK の `x5c` に自己署名の証明書を登録し、TLS のハンドシェイクで同じ証明書を提示して、`client_id` で自分を示す。
OP は、提示された証明書の SHA-256 と、登録した `x5c[0]` の SHA-256 を比べる。証明書の中身は解析せず、チェーンも検証しない。

証明書の照合は、利用者が環境に合わせて書き換える生成コード（`features/mtls/client-auth.ts`）に置いた。
core は証明書を読まず、呼び出す側が照合を済ませた結果（`mutualTls`）だけを受け取る。
クライアントを認証する 6 つのエンドポイント（トークン、PAR、イントロスペクション、失効、デバイス認可、CIBA）は、クライアント認証のステップの前に `mtls` のブロックを一つ持つ。
`mtls` を有効にしない生成 OP では、CLI がそのブロックを取り除き、`mutualTls` は常に `undefined` になる。

対応の記録は、台帳の `self-signed-tls-client-auth` にある。

## extractClientCredentials <!-- core:client-auth.ts#extractClientCredentials -->

呼び出す側が証明書で済ませた認証の結果（`ClientAuthContext.mutualTls`）を受け取り、リクエストで使われた認証方式として返せるようにした。

- 結果を使うのは、リクエストがほかの認証情報（`client_secret`、Basic ヘッダー、クライアントアサーション）を送っておらず、方式が `none` になるときだけである。ほかの認証情報を送ったリクエストは、その方式のまま進む。認証情報を二つ提示したリクエストを、証明書の側で通さないためである
- 結果の `clientId` がリクエストの `client_id` と同じときだけ使う（`selectMutualTlsClientAuthMethod()`）。別のクライアントの証明書で認証した結果を、取り違えて使わないためである
- `client_id` の無いリクエストは、結果があっても前と同じく `invalid_client` で拒否する。証明書だけではクライアントを示せない（RFC 8705 §2）
- `mutualTls` を渡さない呼び出しの振る舞いは前と同じである

## isMutualTlsClientAuthMethod, selectMutualTlsClientAuthMethod <!-- core:client-auth.ts#isMutualTlsClientAuthMethod core:client-auth.ts#selectMutualTlsClientAuthMethod -->

mTLS の二つの方式（`tls_client_auth`、`self_signed_tls_client_auth`）を見分ける関数と、認証の結果から方式を選ぶ関数を足した。

- `ClientAuthMethod` に二つの方式を足したので、シークレットを持つ方式と分ける判定が、core と生成コードの両方で要る。同じ判定を一か所に置いた
- `tls_client_auth` も型に入れたのは、後の対応（台帳の `tls-client-auth`）で core の型をもう一度変えずに済ませるためである。この変更では、`tls_client_auth` で認証するコードは無い

## validateClientAuthMethod <!-- core:client-auth.ts#validateClientAuthMethod -->

mTLS の方式を、`private_key_jwt` と同じく、`client_secret` を求めない方式として扱うようにした。

- 使われた方式が登録した方式に含まれることを確かめた後、mTLS の方式ならそこで返る。シークレットの有無は見ない
- mTLS の方式だけを登録したクライアントが、証明書で認証されずに来たリクエストは、方式が `none` になるので、登録した方式と合わず `invalid_client` になる。`mtls` の機能を持たない OP でも、mTLS の方式を登録したクライアントは認証に失敗する（黙って通ることは無い）

## readJwkCertificateChain, toSigningJwk <!-- core:client-jwks-uri.ts#readJwkCertificateChain core:client-jwks-uri.ts#toSigningJwk -->

`jwks_uri` から取得した JWK の正規化が、`x5c` を残すようにした。これまでは、署名の検証に使うメンバーだけを残し、`x5c` を捨てていた。

- 証明書を `jwks_uri` で登録するクライアントのために要る（RFC 8705 §2.2.2）
- 残すのは、base64 の文字列だけを持つ空でない配列である。それ以外の形の `x5c` は、鍵ごと捨てずに `x5c` だけを取り除く。その鍵は、これまでどおり署名の検証に使える
- `readJwkCertificateChain()` は、動的クライアント登録の正規化（experimental の `validateJwk()`）からも呼ぶので、core から公開した

## validateJwk <!-- experimental:dynamic-client-registration/metadata-values.ts#validateJwk -->

動的クライアント登録の `jwks` の正規化が、`x5c` を残すようにした。

- 証明書を値で登録するクライアントのために要る。形の判定は core の `readJwkCertificateChain()` と同じである
- 形の正しくない `x5c` では、登録を拒否せず `x5c` だけを取り除く。`x5c` はこれまで黙って捨てていたメンバーなので、拒否に変えると、いま通っている登録が通らなくなる
- 登録のレスポンスの `jwks` に、残した `x5c` が出るようになる。目に見える変更である

## resolveParClient, handlePushedAuthorizationRequest <!-- experimental:par/par-request.ts#resolveParClient experimental:par/par-request.ts#handlePushedAuthorizationRequest -->

PAR のクライアント認証が、証明書での認証の結果（`mutualTls`）を受け取り、core の `extractClientCredentials()` へ渡すようにした。

- PAR は、ほかのエンドポイントと違って、experimental の関数の中で `extractClientCredentials()` を呼ぶ。そのため、結果を通す引数をこの関数に足した
- `mutualTls` を渡さない呼び出しの振る舞いは前と同じである

## authenticateMtlsClient <!-- hono:oidc-provider/features/mtls/client-auth.ts#authenticateMtlsClient nextjs:app/_oidc-provider/features/mtls/client-auth.ts#authenticateMtlsClient -->

リクエストのクライアント証明書で `client_id` のクライアントを認証し、認証できたときだけ結果を返す関数を足した。6 つのエンドポイントの `mtls` のブロックが、この関数を通る。

- 認証できないとき（`client_id` が無い、クライアントが無い、`self_signed_tls_client_auth` を登録していない、証明書が無い、証明書が登録したものと違う）は、エラーを投げずに `undefined` を返す。拒否するかどうかは、後のクライアント認証のステップが、いまの流れのまま決める。`private_key_jwt` も登録したクライアントが、証明書なしでアサーションを送れば認証できるようにするためである
- クライアントが方式を登録していないときは、証明書を読まずに返る。`client_secret_basic` のクライアントが証明書を提示しても、証明書では認証しない
- 証明書のチェーンの検証の結果（`chainVerified`）は読まない。自己署名の証明書は、登録したものと同じかどうかだけを確かめる（RFC 8705 §2.2）。照合の仕方は人と合意した振る舞いである（台帳の `self-signed-certificate`）

## presentsRegisteredCertificate <!-- hono:oidc-provider/features/mtls/client-auth.ts#presentsRegisteredCertificate nextjs:app/_oidc-provider/features/mtls/client-auth.ts#presentsRegisteredCertificate -->

クライアントが登録した証明書を引き、提示された証明書と照らし合わせる関数を足した。

- 読むのは、鍵の用途 `self_signed_tls_client_auth` に登録した JWK だけである。`private_key_jwt` の用途だけに登録した JWK の `x5c` では認証しない。署名の鍵として登録した証明書を、知らないうちに TLS の認証にも使わせないためである
- どれとも一致しないときは、提示された証明書の SHA-256 を `kid` の手がかりにして、もう一度読む。`jwks_uri` のキャッシュは、見慣れない `kid` を取り直しの合図にするので、クライアントが証明書を入れ替えた直後でも認証できる。取り直しの間隔はキャッシュが抑える（`clientJwksUriRefetchIntervalSeconds`）ので、一致しない証明書を送り続けても、`jwks_uri` への取得は増え続けない
- `jwks_uri` を取得できないときは、一致する証明書が無いものとして `false` を返す。クライアントの側の障害を 500 にせず、`invalid_client` にするためである。それ以外の例外は握りつぶさずに投げる

## matchesRegisteredCertificate, registeredCertificateThumbprintOf <!-- hono:oidc-provider/features/mtls/client-auth.ts#matchesRegisteredCertificate hono:oidc-provider/features/mtls/client-auth.ts#registeredCertificateThumbprintOf nextjs:app/_oidc-provider/features/mtls/client-auth.ts#matchesRegisteredCertificate nextjs:app/_oidc-provider/features/mtls/client-auth.ts#registeredCertificateThumbprintOf -->

登録した JWK の証明書（`x5c[0]`）の SHA-256 を求め、提示された証明書の SHA-256 と比べる関数を足した。

- 比べるのは `x5c` の最初の要素だけである。二つ目より後は発行者の証明書で、その鍵自身の証明書ではない（RFC 7517 §4.7）
- 証明書の中身（X.509）を解析しないので、Web Crypto だけで動く。トークンの束縛に使う値（`x5t#S256`）と同じ値で照合できる
- 証明書の鍵が、同じ JWK のほかのメンバーの鍵と同じかどうかは確かめない。mTLS の認証は証明書どうしを比べるだけで、ほかのメンバーを使わない（RFC 8705 §2.2.2）。人と合意した振る舞いである
- `x5c` を持たない JWK と、base64 として読めない `x5c[0]` は、エラーにせず飛ばす。署名用の鍵と証明書の鍵を同じ JWK Set に並べたクライアントを、認証できるようにするためである

## mtls のブロックのステップ <!-- hono:oidc-provider/features/mtls/steps/authenticate-mtls-client.ts#authenticateMtlsTokenClient hono:oidc-provider/features/mtls/steps/authenticate-mtls-pushing-client.ts#authenticateMtlsPushingClient hono:oidc-provider/features/mtls/steps/authenticate-mtls-introspection-client.ts#authenticateMtlsIntrospectionClient hono:oidc-provider/features/mtls/steps/authenticate-mtls-revocation-client.ts#authenticateMtlsRevocationClient hono:oidc-provider/features/mtls/steps/authenticate-mtls-device-client.ts#authenticateMtlsDeviceClient hono:oidc-provider/features/mtls/steps/authenticate-mtls-ciba-client.ts#authenticateMtlsCibaClient nextjs:app/_oidc-provider/features/mtls/steps/authenticate-mtls-client.ts#authenticateMtlsTokenClient nextjs:app/_oidc-provider/features/mtls/steps/authenticate-mtls-pushing-client.ts#authenticateMtlsPushingClient nextjs:app/_oidc-provider/features/mtls/steps/authenticate-mtls-introspection-client.ts#authenticateMtlsIntrospectionClient nextjs:app/_oidc-provider/features/mtls/steps/authenticate-mtls-revocation-client.ts#authenticateMtlsRevocationClient nextjs:app/_oidc-provider/features/mtls/steps/authenticate-mtls-device-client.ts#authenticateMtlsDeviceClient nextjs:app/_oidc-provider/features/mtls/steps/authenticate-mtls-ciba-client.ts#authenticateMtlsCibaClient -->

6 つのエンドポイントに、証明書でクライアントを認証するステップを一つずつ足した。どれも、リクエストの `client_id` を取り出して `authenticateMtlsClient()` を呼ぶだけである。

- エンドポイントごとにステップを分けたのは、ステップがエンドポイントに属し、CLI が機能のブロックをエンドポイントごとに取り除くためである。DPoP の機能が、エンドポイントごとにステップを持つのと同じ形である
- 照合の中身は `client-auth.ts` の一か所にあるので、エンドポイントごとに振る舞いが分かれることは無い
- `par` や `ciba` を有効にしない OP でも、`mtls` を有効にすればそのエンドポイントのステップのファイルは生成される。呼ぶパイプラインが無いだけである（DPoP の `bind-pushed-dpop-key.ts` と同じ）

## エンドポイントのパイプライン <!-- hono:oidc-provider/endpoints/token/pipeline.ts#token nextjs:app/token/route.ts#token hono:oidc-provider/features/par/endpoints/par/pipeline.ts#pushAuthorizationRequest nextjs:app/(par)/par/route.ts#pushAuthorizationRequest hono:oidc-provider/features/introspection/endpoints/introspection/pipeline.ts#introspect nextjs:app/(introspection)/introspect/route.ts#introspect hono:oidc-provider/features/revocation/endpoints/revocation/pipeline.ts#revoke nextjs:app/(revocation)/revoke/route.ts#revoke hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/pipeline.ts#authorizeDevice nextjs:app/(device-authorization-grant)/device_authorization/route.ts#authorizeDevice hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/pipeline.ts#requestBackchannelAuthentication nextjs:app/(ciba)/backchannel_authentication/route.ts#requestBackchannelAuthentication -->

クライアントを認証する 6 つのエンドポイントの、クライアント認証のステップの前に、`mtls` のブロックを足した。ブロックの結果（`mutualTls`）を、クライアント認証のステップへ渡す。

- ブロックは、リクエストを読んだ後、クライアント認証の前に置いた。認証の結果が、いまのクライアント認証の流れ（方式の確認、失敗のエラー、パブリッククライアントの拒否）をそのまま通るようにするためである
- トークンエンドポイントでは、証明書束縛のブロック（`[bind-client-certificate]`）はクライアント認証の後にあり、この変更で動かしていない。証明書で認証したクライアントのトークンを証明書に束縛するかどうかは、前と同じく `tls_client_certificate_bound_access_tokens` の登録が決める（RFC 8705 §4。認証と束縛は独立である）
- `mtls` を有効にしない OP では、CLI がブロックを取り除き、`const mutualTls = undefined;` を残す。クライアント認証のステップの呼び出しは変わらない

## クライアント認証のステップ <!-- hono:oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient nextjs:app/_oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient hono:oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient nextjs:app/_oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient hono:oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client.ts#authenticateIntrospectionClient nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client.ts#authenticateIntrospectionClient hono:oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client.ts#authenticateRevocationClient nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client.ts#authenticateRevocationClient hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client.ts#authenticateDeviceClient nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client.ts#authenticateDeviceClient hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client.ts#authenticateCibaClient nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client.ts#authenticateCibaClient -->

6 つのクライアント認証のステップが、最後の引数で証明書での認証の結果（`mutualTls`）を受け取り、core の `extractClientCredentials()`（PAR は experimental の `resolveParClient()`）へ渡すようにした。

- 引数は省略できる。渡さない呼び出しの振る舞いは前と同じである
- ステップは `mtls` の機能のファイルを import しない。結果の型は core の `MutualTlsClientAuthentication` である。機能を取り除いた OP でも、ステップはそのまま残る

## verifyPresentedClientCredential <!-- hono:oidc-provider/client-auth.ts#verifyPresentedClientCredential nextjs:app/_oidc-provider/client-auth.ts#verifyPresentedClientCredential -->

使われた方式が mTLS の方式のときは、シークレットもアサーションも確かめずに返るようにした。

- ここへ来る mTLS の方式は、`mtls` のブロックが証明書を照合した結果だけである。core の `extractClientCredentials()` は、`mutualTls` を渡されたときにしか mTLS の方式を返さない
- パブリッククライアントの拒否（`rejectPublicClient()`）は、この分岐の前にあり、前と同じに働く

## isSecretClientAuthType, createClientResolver, registerClient（SQL の保存先） <!-- hono:oidc-provider/db/sql/clients.ts#isSecretClientAuthType hono:oidc-provider/db/sql/clients.ts#createClientResolver hono:oidc-provider/db/sql/clients.ts#registerClient nextjs:app/_oidc-provider/db/sql/clients.ts#isSecretClientAuthType nextjs:app/_oidc-provider/db/sql/clients.ts#createClientResolver nextjs:app/_oidc-provider/db/sql/clients.ts#registerClient -->

SQL の保存先が、mTLS の二つの方式を、`private_key_jwt` と同じくシークレットを持たない方式として読み書きするようにした。

- これまでは「`private_key_jwt` でなければシークレットを持つ」と判定していた。方式が増えたので、シークレットを持つ二つの方式（`client_secret_basic`、`client_secret_post`）の側を挙げる判定（`isSecretClientAuthType()`）に変えた。後から方式が増えても、シークレットを持たない側に倒れる
- スキーマの `client_auths.client_auth_type` の CHECK 制約に、二つの方式を足した。`client_secrets` の CHECK 制約は変えていないので、mTLS の方式にシークレットの行を付けることはできない
- 前の CLI で作ったデータベースは、CHECK 制約が古いままなので、mTLS の方式のクライアントを保存できない。テーブルを作り直す手順を、CLI の README とドキュメントに書いた（確かめたのは SQLite だけである）

## createClientResolver, registerClient（KV の保存先） <!-- hono:oidc-provider/db/kv/clients.ts#createClientResolver hono:oidc-provider/db/kv/clients.ts#registerClient nextjs:app/_oidc-provider/db/kv/clients.ts#createClientResolver nextjs:app/_oidc-provider/db/kv/clients.ts#registerClient -->

KV の保存先が、mTLS の二つの方式を、シークレットを持たないレコードとして書くようにした。

- 書き込みは、シークレットを持つ二つの方式だけにシークレットを付け、ほかの方式は方式の名前だけを残す。SQL の保存先と同じ分け方である
- 読み出しの処理は変えていない（JSDoc だけを直した）。レコードの型（`ClientAuthRecord`）に二つの方式を足した
