# FAPI 2.0 の 3 つの設定と、証明書束縛のアクセストークンを足す

FAPI 2.0 Security Profile の認可サーバーとして OP を動かすのに要る設定を 3 つ足し、mTLS（RFC 8705）の機能 `mtls` を足して、アクセストークンをクライアント証明書に束縛できるようにする。
どれも既定では働かないので、設定を変えず `mtls` を有効にしない生成 OP の振る舞いは前と同じである。

- `requireIssuerAsClientAssertionAudience`: クライアントアサーションの `aud` に、issuer の文字列だけを受け付ける（FAPI 2.0 Security Profile §5.3.2.1）
- `requireSenderConstrainedAccessTokens`: 束縛の決まらないトークンリクエストと、アクセストークンを返す `response_type` を拒否する（同 §5.3.2.1）
- `requireConfidentialClients`: パブリッククライアントを登録でもエンドポイントでも受け付けない（同 §5.3.2.1）
- `mtlsEndpointAliases`: mTLS のクライアントが呼ぶエンドポイントの別名（RFC 8705 §5）

`mtls` の機能は、OP の前にある TLS 終端が `Client-Cert` ヘッダー（RFC 9440）で渡す証明書を読む。OP は TLS を終端せず、証明書を検証しない。
この変更が足すのは証明書への束縛（RFC 8705 §3）までで、証明書によるクライアント認証（`tls_client_auth`、`self_signed_tls_client_auth`）は入っていない。
束縛するのは、証明書束縛を登録したクライアントのアクセストークンと、そのクライアントがパブリッククライアントのときのリフレッシュトークン（RFC 8705 §4）である。

対応の記録は、台帳の `fapi-2-0-foundation` と `certificate-bound-access-tokens` にある。

## clientAssertionAudiencesOf <!-- hono:oidc-provider/client-auth.ts#clientAssertionAudiencesOf nextjs:app/_oidc-provider/client-auth.ts#clientAssertionAudiencesOf -->

`aud` に受け付ける値の一覧を、`verifyPrivateKeyJwtAssertion` の中の配列から関数に出した。受け付ける値が設定で変わるようになったためである。

- 既定では、呼ばれたエンドポイントの URL と issuer に、そのエンドポイントの mTLS 用の別名を加える。mTLS のクライアントは別名の URL をエンドポイントとして呼ぶので、`aud` にもその URL を入れる（RFC 8705 §5）
- `requireIssuerAsClientAssertionAudience` が `true` のときは issuer だけを返し、エンドポイントの URL も別名も受け付けない。FAPI 2.0 は、`aud` が issuer だけであることを求める
- 一覧は core の `validateClientAssertionClaims()` へ渡すので、文字列の照合は core がこれまでどおり行う

## requireStringAudienceWhenIssuerOnly <!-- hono:oidc-provider/client-auth.ts#requireStringAudienceWhenIssuerOnly nextjs:app/_oidc-provider/client-auth.ts#requireStringAudienceWhenIssuerOnly -->

設定が `true` のときに、`aud` が配列のアサーションを拒否するために足した。

- core の `validateClientAssertionClaims()` は、配列の `aud` を、受け付ける値を一つでも含めば通す。受け付ける値を issuer だけにしても、`[issuer]` や `[issuer, ほかの値]` は通ってしまう
- FAPI 2.0 Security Profile §5.3.2.1 は、`aud` を issuer の「単一の文字列」とすることを求めるので、issuer だけを入れた配列も拒否する。これは人と合意した振る舞いである（台帳の `client-assertion-audience-not-issuer`）
- core の関数を変えずにアプリの側で確かめるのは、設定が `false` の OP の振る舞いと、core を直接使う利用者の振る舞いを変えないためである

## verifyPrivateKeyJwtAssertion <!-- hono:oidc-provider/client-auth.ts#verifyPrivateKeyJwtAssertion nextjs:app/_oidc-provider/client-auth.ts#verifyPrivateKeyJwtAssertion -->

`aud` の検査の前に `requireStringAudienceWhenIssuerOnly()` を呼び、受け付ける値を `clientAssertionAudiencesOf()` から取るようにした。

- 署名の検証の後、クレームの検査の前に置いた。署名を検証できないアサーションの `aud` の形で応答を変えないためである
- 6 つのエンドポイント（トークン、イントロスペクション、失効、PAR、デバイス認可、CIBA）が同じ関数を通るので、エンドポイントごとの抜けは無い

## rejectPublicClient <!-- hono:oidc-provider/client-auth.ts#rejectPublicClient nextjs:app/_oidc-provider/client-auth.ts#rejectPublicClient -->

`requireConfidentialClients` が `true` のときに、登録済みのパブリッククライアントを、クライアントを認証するエンドポイントで拒否するために足した。

- 設定を `true` にする前に登録されたパブリッククライアントは、登録の拒否だけでは止まらない。使うたびに拒否する
- 見るのは、リクエストで使われた認証方式が `none` かどうかである。使われた方式が登録された方式であることは、呼ぶ前に core の `validateClientAuthMethod()` が確かめている
- エラーは `invalid_client` にした（RFC 6749 §5.2 の「クライアントの認証に失敗した」）。人と合意した振る舞いである（台帳の `public-client-when-confidential-required`）

## verifyPresentedClientCredential <!-- hono:oidc-provider/client-auth.ts#verifyPresentedClientCredential nextjs:app/_oidc-provider/client-auth.ts#verifyPresentedClientCredential -->

提示された資格情報を確かめる前に `rejectPublicClient()` を呼ぶようにした。

- クライアントを認証する 6 つのエンドポイントがこの関数を通るので、ここで拒否すれば、パブリッククライアントはどのエンドポイントも使えない
- 認可エンドポイントはクライアントを認証しないので、この関数を通らない。そちらは `validateAuthorizationRequestParams` が `isPublicClientRejected()` で確かめる

## acceptedClientAuthMethods <!-- hono:oidc-provider/confidential-clients.ts#acceptedClientAuthMethods nextjs:app/_oidc-provider/confidential-clients.ts#acceptedClientAuthMethods -->

ディスカバリーが広告する認証方式と、動的クライアント登録が受け付ける認証方式から、同じ関数で `none` を落とすために足した。

- 広告と登録が別々に `none` を扱うと、広告していない方式を登録できる、または広告した方式を登録できない状態になる
- 設定が `false` のときは一覧をそのまま返す

## isPublicClientRejected <!-- hono:oidc-provider/confidential-clients.ts#isPublicClientRejected nextjs:app/_oidc-provider/confidential-clients.ts#isPublicClientRejected -->

認可エンドポイントが、登録済みのパブリッククライアントの認可リクエストを拒否するために足した。

- 認可エンドポイントではクライアントが認証方式を使わないので、登録の内容で見分ける。`clientType` が `public` のクライアントと、登録した認証方式に `none` があるクライアントを、パブリッククライアントとする
- 認証方式を登録していないクライアントは、既定の `client_secret_basic` のクライアントなので拒否しない（OIDC Dynamic Client Registration 1.0 §2）

## supportedResponseTypes <!-- hono:oidc-provider/endpoints/authorize/response-type.ts#supportedResponseTypes nextjs:app/_oidc-provider/endpoints/authorize/response-type.ts#supportedResponseTypes -->

`requireSenderConstrainedAccessTokens` が `true` のときに、`token` を含む `response_type`（`id_token token`、`code token`、`code id_token token`）を一覧から落とすようにした。

- 認可エンドポイントが返すアクセストークンは、どの鍵にも証明書にも束縛できない。認可エンドポイントのリクエストはブラウザが送るので、DPoP proof もクライアント証明書も付かないためである
- この一覧は、ディスカバリーの `response_types_supported`、認可リクエストの検証、動的クライアント登録の `response_types` の検証が共有している。一か所で落とすので、広告しない `response_type` は、リクエストでも登録でも受け付けない
- 登録でも受け付けなくなる点に気をつける。設定を `true` にした OP では、`token` を含む `response_types` の登録が `invalid_client_metadata` になる
- `id_token` と `code id_token` は残す。アクセストークンを返さないためである

## validateAuthorizationRequestParams <!-- hono:oidc-provider/endpoints/authorize/steps/validate-request.ts#validateAuthorizationRequestParams nextjs:app/_oidc-provider/endpoints/authorize/steps/validate-request.ts#validateAuthorizationRequestParams -->

パブリッククライアントの認可リクエストを `unauthorized_client` で拒否する検査を足し、`response_type` の検証に設定を渡すようにした。

- 検査は、`redirect_uri` を確かめた後のこのステップに置いた。エラーをクライアントの `redirect_uri` へ返せる（RFC 6749 §4.1.2.1）
- エラーコードは `unauthorized_client`（クライアントはこの方法で認可コードを求めることを許されていない）にした。認可エンドポイントに `invalid_client` は無い。人と合意した振る舞いである
- `token` を含む `response_type` は、`supportedResponseTypes()` から落ちているので、これまでの `unsupported_response_type` の経路で拒否される

## buildDiscoveryMetadata <!-- hono:oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata nextjs:app/_oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata -->

`token_endpoint_auth_methods_supported` を `acceptedClientAuthMethods()` に通し、`response_types_supported` を作る `supportedResponseTypes()` に設定を渡すようにした。

- OP が受け付けないものを広告しないためである。FAPI 2.0 の適合性テストは、ディスカバリーの値から OP の対応を読む
- `mtls_endpoint_aliases` はここでは足さない。`mtls` の機能の `feature.ts` が、設定に別名があるときだけディスカバリーに足す。機能を持たない OP は別名を広告しない

## requireSenderConstraint <!-- hono:oidc-provider/endpoints/token/steps/require-sender-constraint.ts#requireSenderConstraint nextjs:app/_oidc-provider/endpoints/token/steps/require-sender-constraint.ts#requireSenderConstraint -->

`requireSenderConstrainedAccessTokens` が `true` のときに、束縛の決まらなかったトークンリクエストを `invalid_request` で拒否するステップを足した。拒否しなければ、受け取った束縛をそのまま返す。

- 返した値が、発行するトークンの束縛（`tokenBinding`）になる。トークンエンドポイントは、束縛を決めるブロックの値のうち先のものをこのステップに渡し、戻り値を後のステップへ渡す。束縛を確かめるステップが束縛を渡すので、確かめる前の値を読むグラントを前に置けない（`--flow` の並べ替えは、読む値をつくるステップが前に無い並びを拒否する）

- 機能のステップではなく、トークンエンドポイントのステップにした。束縛を決める機能は二つ（`mtls` と `dpop`）あり、どちらの機能にも属さない検査だからである
- 束縛を決めるブロックの後、束縛を受け取るどのグラントよりも前に置いたので、機能が答えるグラント（client_credentials、トークン交換、デバイスコード、CIBA）にも効く
- `wag-draft-02` の機能の二つのブロックだけは、このステップより前で応答する。この PR に main を取り込んだときに入ったグラントで、発行するトークンはいつも束縛の無い `Bearer` である。束縛を渡せないので、このステップの後ろへは動かさず、その機能の引き換え（`redeemPresentedWagDraft02()`）が同じ設定を読んで拒否するようにした。このステップは、コメントにそのことを書いただけで、処理は変えていない
- 既定の並びでは ID-JAG の発行（アクセストークンを発行しないグラント）よりも前にあるので、束縛の無いそのリクエストも拒否する。`--flow` で後ろへ動かせる
- `dpop` も `mtls` も持たない OP で設定を `true` にすると、束縛はいつも決まらないので、トークンを発行できない。設定の JSDoc にそう書いた
- 縛るのは発行だけである。設定を `true` にする前に発行した束縛の無いアクセストークンは、期限が切れるまで使える。人と合意した振る舞いである（台帳の `unbound-request-when-sender-constraint-required`）
- エラーコードは `invalid_request` にした。束縛に要るもの（DPoP proof か証明書）がリクエストに欠けている、という扱いである

## token <!-- hono:oidc-provider/endpoints/token/pipeline.ts#token nextjs:app/token/route.ts#token -->

発行するトークンの束縛（`tokenBinding`）を、DPoP のブロックが作る値から、束縛を決めるブロックの値のうち先のものに変えた。そのうえで、`mtls` のブロックと `[require-sender-constraint]` を足した。

- 束縛を決める機能が二つになったので、ブロックごとに値を受け取る（`mtls` のブロックの `certificateTokenBinding`、DPoP のブロックの `dpopTokenBinding`）。`[require-sender-constraint]` のブロックが `certificateTokenBinding ?? dpopTokenBinding` を確かめて、`tokenBinding` として返す。先に決めたブロックが勝つ
- はじめは、`try` の前に `let tokenBinding` を宣言し、各ブロックが `??=` で埋める形にした。この形では、ステップを呼ばない文がパイプラインの先頭に立ち、地図の流れの最初の場面が、中に入れる呼び出しの無い場面になった（地図の E2E がここで落ちた）。ほかのブロックと同じ、ステップの戻り値を `const` で受け取る形に直した
- 機能を持たない生成物では、消えたブロックの値を後のブロックが読むので、CLI が `const certificateTokenBinding = undefined;` と `const dpopTokenBinding = undefined;` を置く
- 並びは、クライアントの認証、`[validate-certificate-grant-binding]`、`[bind-client-certificate]`、DPoP のブロック、`[require-sender-constraint]`、グラントの順である。証明書束縛を登録したクライアントが `DPoP` ヘッダーを送ったリクエストは、DPoP proof を検査する前に `mtls` のブロックが拒否する
- `[validate-certificate-grant-binding]` は、証明書に束縛したリフレッシュトークンを、束縛した証明書の無いリクエストから守るブロックで、後から足した。`[bind-client-certificate]` より前に置いたので、証明書束縛を登録したクライアントが、束縛したリフレッシュトークンを証明書なしで提示したリクエストには、`[bind-client-certificate]` の `invalid_request` ではなく `invalid_grant` で応答する。人と合意した案が、証明書の無いリクエストも `invalid_grant` としているためである。グラントの検証より前なので、拒否したリクエストではリフレッシュトークンをローテーションしない
- どちらの束縛も登録していないクライアントが証明書と DPoP proof の両方を提示したときは、`mtls` のブロックが何も決めないので、DPoP の鍵に束縛される。証明書だけを提示したときは束縛されない
- main を取り込んだときに、`wag-draft-02` の機能の二つのブロックが入った。資格情報を送ったリクエストの Workload Authorization Grant を引き換える `[dispatch-authenticated-wag-draft-02]` は、main と同じく、クライアントの認証のすぐ後に置き、`mtls` のブロックをその後ろにした。そのグラントのアクセストークンは Agent のもので、認証したクライアントの登録を読まない、と main の記録（台帳の `wag-draft-02/token-endpoint-blocks`）が決めているからである。逆の順にすると、証明書束縛を登録したクライアントが送った Workload Authorization Grant だけが、証明書が無いと拒否され、資格情報を送らないリクエスト（クライアントの認証より前のブロックが応答する）と答えが分かれる
- `mtls` も `dpop` も無い OP では、`tokenBinding` は `undefined` で、発行されるのは前と同じ Bearer トークンである

## verifyDpopTokenRequest <!-- hono:oidc-provider/features/dpop/steps/verify-dpop-proof.ts#verifyDpopTokenRequest nextjs:app/_oidc-provider/features/dpop/steps/verify-dpop-proof.ts#verifyDpopTokenRequest -->

返す値の名前を `tokenBinding` から `dpopTokenBinding` に変えた。

- トークンエンドポイントの `tokenBinding` は、複数の機能の値から選ぶ値になった。このステップが返すのは「DPoP の機能が決めた束縛」なので、名前で区別する。ステップのメタの `produces` も `dpopTokenBinding` にした
- 検査の中身と返す束縛の値は変えていない

## endpointUrisOf <!-- hono:oidc-provider/features/dpop/proof.ts#endpointUrisOf nextjs:app/_oidc-provider/features/dpop/proof.ts#endpointUrisOf -->

DPoP proof の `htu` に、そのエンドポイントの mTLS 用の別名の URL も受け付けるようにした。

- mTLS のクライアントは別名の URL へリクエストを送り、`htu` にもその URL を入れる（RFC 9449 §4.2 は、`htu` をリクエストの URI とする）。別名を受け付けないと、証明書でクライアントを認証して DPoP で束縛する組み合わせが使えない
- 別名を読むために、引数を issuer の文字列から設定に変えた
- 別名を設定していない OP では、受け付ける URL は前と同じである

## verifyDpopRequestProof <!-- hono:oidc-provider/features/dpop/proof.ts#verifyDpopRequestProof nextjs:app/_oidc-provider/features/dpop/proof.ts#verifyDpopRequestProof -->

`endpointUrisOf()` に、issuer の文字列の代わりに設定を渡すようにした。検査の中身は変えていない。

## userinfo <!-- hono:oidc-provider/endpoints/userinfo/pipeline.ts#userinfo nextjs:app/userinfo/route.ts#userinfo -->

アクセストークンを解決した後、クレームを集める前に、`mtls` のブロック `[verify-certificate-bound-access-token]` を足した。

- 証明書に束縛したアクセストークンは、同じ証明書を提示したリクエストだけが使える（RFC 8705 §3、MUST）
- トークンのレコードを読んだ後に置くのは、束縛した証明書の SHA-256 がレコードの `cnf` にあるためである
- 束縛していないトークンには何も確かめないので、`mtls` を有効にしても、Bearer トークンと DPoP のトークンの扱いは変わらない

## register <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts#register nextjs:app/(dynamic-client-registration)/register/route.ts#register -->

メタデータの検証の後、保存の前に、`mtls` のブロック `[validate-mtls-client-metadata]` を足した。

- DPoP のブロックの後に置く。`tls_client_certificate_bound_access_tokens` と `dpop_bound_access_tokens` の両方が `true` の登録を拒否するのに、DPoP のブロックが決めた値を読むためである
- 保存と応答には、`mtls` のブロックが返したクライアントを先に使う（`mtlsClient ?? dpopClient ?? client`）。後のブロックが返すクライアントは、前のブロックが足したメタデータを含んでいる

## validateRegistrationMetadata <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts#validateRegistrationMetadata nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts#validateRegistrationMetadata -->

受け付ける認証方式を `acceptedClientAuthMethods()` に通し、`supportedResponseTypes()` に設定を渡すようにした。

- `requireConfidentialClients` が `true` の OP は、`token_endpoint_auth_method` が `none` の登録を `invalid_client_metadata` で拒否する。人と合意した振る舞いである
- `requireSenderConstrainedAccessTokens` が `true` の OP は、`token` を含む `response_types` の登録を拒否する。認可エンドポイントが受け付けない `response_type` を登録させないためである

## publishedMtlsEndpointAliases <!-- hono:oidc-provider/mtls-endpoint-aliases.ts#publishedMtlsEndpointAliases nextjs:app/_oidc-provider/mtls-endpoint-aliases.ts#publishedMtlsEndpointAliases -->

設定の別名のうち、ディスカバリーに出すものを選ぶために足した。

- 出すのは、クライアントが直接呼ぶエンドポイントの別名だけである。認可エンドポイントのようにブラウザが開くエンドポイントは、クライアント証明書を提示しないので、設定に書いても出さない（RFC 8705 §5）
- 別名のホスト、その TLS、OP への経路は OP の外にある。OP は別名へのリクエストを、同じエンドポイントで処理する
- 設定は `mtls` の機能ではなく、OP の設定（`ProviderConfig`）に置いた。別名を読む `client-auth.ts` と DPoP の機能が、`mtls` の機能のファイルを読まずに済むようにするためである

## mtlsEndpointAliasOf <!-- hono:oidc-provider/mtls-endpoint-aliases.ts#mtlsEndpointAliasOf nextjs:app/_oidc-provider/mtls-endpoint-aliases.ts#mtlsEndpointAliasOf -->

エンドポイントのパスから、その別名の URL を引くために足した。

- エンドポイントの URL と比べる検査（クライアントアサーションの `aud`、DPoP proof の `htu`）が、別名の URL も受け付けるのに使う
- `publishedMtlsEndpointAliases()` を通すので、ディスカバリーに出さない別名は、検査でも受け付けない
- `mtls` の機能を持たない OP でも、設定に別名があれば検査は別名を受け付ける。ディスカバリーには出ない。設定の既定は空なので、設定しない OP の振る舞いは変わらない

## mtlsRequestOf <!-- hono:oidc-provider/features/mtls/request.ts#mtlsRequestOf nextjs:app/_oidc-provider/features/mtls/request.ts#mtlsRequestOf -->

リクエストから、`mtls` の検査が読む値（`Client-Cert` ヘッダーと `DPoP` ヘッダー）を取り出すマッパーとして足した。

- 証明書を別の方法で渡す TLS 終端（別の形のヘッダー、Cloudflare Workers の `request.cf.tlsClientAuth` など）を使う OP は、この関数と `readClientCertificate()` を書き換える。書き換える場所をこの二つに絞るために、取り出しと読み取りを分けた
- `DPoP` ヘッダーは値を読まず、あるかどうかだけを使う

## readClientCertificate <!-- hono:oidc-provider/features/mtls/certificate.ts#readClientCertificate nextjs:app/_oidc-provider/features/mtls/certificate.ts#readClientCertificate -->

リクエストの値から、証明書の値（`x5tS256` と `chainVerified`）を作るために足した。

- OP は TLS を終端せず、証明書を検証しない。秘密鍵の所持の証明、チェーンの検証、失効の確認は TLS 終端の仕事である（RFC 8705 §6.5）
- OP は `Client-Cert` ヘッダーを信じる。クライアントが送った `Client-Cert` ヘッダーを TLS 終端が消すか上書きしない構成では、誰でも証明書を名乗れる（RFC 9440 §4）。ファイルの先頭とドキュメントに書いた
- `chainVerified` は常に `false` にする。RFC 9440 には、チェーンを検証したかを伝える方法が無い。この値を読むのは `tls_client_auth` だけで、この変更では誰も読まない
- 読めないヘッダーは、エラーにせず、証明書が無いものとして扱う。証明書を要るリクエストは、証明書が無いことで拒否される

## decodeClientCertHeader <!-- hono:oidc-provider/features/mtls/certificate.ts#decodeClientCertHeader nextjs:app/_oidc-provider/features/mtls/certificate.ts#decodeClientCertHeader -->

`Client-Cert` ヘッダーの値から、証明書の DER を取り出すために足した。

- 受け付けるのは、base64 を両側のコロンで囲んだ一つの Byte Sequence だけである（RFC 9440 §2.1、RFC 8941 §3.3.5）。二つの値を並べたものは、どちらの証明書かを決められないので読まない
- Structured Field の解析器を足さず、正規表現で形を確かめる。読む形が一つだけだからである

## certificateThumbprintOf <!-- hono:oidc-provider/features/mtls/certificate.ts#certificateThumbprintOf nextjs:app/_oidc-provider/features/mtls/certificate.ts#certificateThumbprintOf -->

証明書の DER の SHA-256 を、`cnf` の `x5t#S256` の形（パディングのない base64url）にするために足した。

- Web Crypto だけを使うので、Node.js でも Cloudflare Workers でも同じに動く
- トークンの発行と UserInfo の検査が同じ関数を通るので、二つの値は同じ形になる

## isMtlsError <!-- hono:oidc-provider/features/mtls/errors.ts#isMtlsError nextjs:app/_oidc-provider/features/mtls/errors.ts#isMtlsError -->

`mtls` の検査の失敗を、エンドポイントのエラーに変える前に見分けるために足した。

- `instanceof` だけでなく形でも見分ける。バンドルでこのモジュールが複製されても、同じ失敗として扱うためである（DPoP の機能のエラーと同じ形）

## tokenEndpointErrorOf <!-- hono:oidc-provider/features/mtls/error-responses.ts#tokenEndpointErrorOf nextjs:app/_oidc-provider/features/mtls/error-responses.ts#tokenEndpointErrorOf -->

`mtls` の検査の失敗を、トークンエンドポイントが 400 で答えるエラーに変えるために足した。

- 機能のステップがエンドポイントのエラーに変えて投げるので、トークンエンドポイントのエラーのステップは、自分のエラーと同じに答える。パイプラインに `mtls` のための `catch` は要らない
- `invalid_token` は保護されたリソースのエラーコードなので、トークンエンドポイントのエラーには変えない
- 後から、機能のエラーコードに `invalid_grant`（証明書に束縛したリフレッシュトークンが、その証明書なしで提示された）を足した。この関数のコードは変えていない。`invalid_token` でないコードをそのまま 400 にするので、`invalid_grant` も `invalid_request` と同じに変わる

## userInfoEndpointErrorOf <!-- hono:oidc-provider/features/mtls/error-responses.ts#userInfoEndpointErrorOf nextjs:app/_oidc-provider/features/mtls/error-responses.ts#userInfoEndpointErrorOf -->

`mtls` の検査の失敗を、UserInfo エンドポイントが 401 で答えるエラーに変えるために足した。

- エラーの情報は、`WWW-Authenticate` のチャレンジにも入る（RFC 6750 §3）。チャレンジの認証スキームは、UserInfo エンドポイントがリクエストから決める。証明書束縛のトークンは `Bearer` で提示される

## tlsClientCertificateBoundAccessTokensOf <!-- hono:oidc-provider/features/mtls/binding.ts#tlsClientCertificateBoundAccessTokensOf nextjs:app/_oidc-provider/features/mtls/binding.ts#tlsClientCertificateBoundAccessTokensOf -->

クライアントが証明書束縛を登録しているかを、登録の二つの形から読むために足した。

- 設定で登録したクライアントは `tlsClientCertificateBoundAccessTokens` に、動的クライアント登録のクライアントは `registrationMetadata` の `tls_client_certificate_bound_access_tokens` に値を持つ
- 真偽値の `true` だけを数える。文字列の `"true"` で束縛が有効になることは無い
- 束縛するかを登録で決めるのは、人と合意した振る舞いである。登録していないクライアントのトークンは、証明書を提示していても束縛しない（台帳の `certificate-bound-access-tokens`）

## rejectDpopProofOfCertificateBoundClient <!-- hono:oidc-provider/features/mtls/binding.ts#rejectDpopProofOfCertificateBoundClient nextjs:app/_oidc-provider/features/mtls/binding.ts#rejectDpopProofOfCertificateBoundClient -->

証明書束縛を登録したクライアントが `DPoP` ヘッダーを送ったリクエストを、`invalid_request` で拒否するために足した。

- 一つのトークンに付ける束縛は一つだけで、どちらに束縛するかは登録で決まる。登録と提示が食い違うリクエストを、黙ってどちらかに束縛しない。人と合意した振る舞いである
- ヘッダーの値は読まない。DPoP の機能を持たない OP でも同じに拒否できる

## requireClientCertificate <!-- hono:oidc-provider/features/mtls/binding.ts#requireClientCertificate nextjs:app/_oidc-provider/features/mtls/binding.ts#requireClientCertificate -->

証明書束縛を登録したクライアントの、証明書の無いトークンリクエストを、`invalid_request` で拒否するために足した。

- 登録したクライアントに、束縛していないトークンを発行しない。発行すると、証明書を持たない者が盗んだ認可コードやリフレッシュトークンで、束縛の無いトークンを得られる
- エラーコードは人と合意した `invalid_request` である

## buildCertificateConfirmation <!-- hono:oidc-provider/features/mtls/binding.ts#buildCertificateConfirmation nextjs:app/_oidc-provider/features/mtls/binding.ts#buildCertificateConfirmation -->

証明書の SHA-256 から、トークンの `cnf` の値（`x5t#S256`）を作るために足した。

- 値は `tokenBinding` の `cnf` として各グラントへ渡り、JWT のアクセストークンのクレームと、保存するレコードの両方に入る。DPoP の `cnf.jkt` と同じ道である
- `token_type` は `Bearer` のままにする。RFC 8705 は `token_type` を定めていない

## readCertificateThumbprint <!-- hono:oidc-provider/features/mtls/binding.ts#readCertificateThumbprint nextjs:app/_oidc-provider/features/mtls/binding.ts#readCertificateThumbprint -->

トークンのレコードの `cnf` から、束縛した証明書の SHA-256 を読むために足した。

- `cnf` が無いトークンと、`cnf` が `jkt` だけのトークン（DPoP のトークン）には `undefined` を返すので、UserInfo の検査はそのトークンに何もしない

## validateCertificateBoundAccessToken <!-- hono:oidc-provider/features/mtls/binding.ts#validateCertificateBoundAccessToken nextjs:app/_oidc-provider/features/mtls/binding.ts#validateCertificateBoundAccessToken -->

束縛したアクセストークンを、証明書の無いリクエストと、別の証明書のリクエストから守るために足した。

- どちらも `invalid_token` で拒否する（RFC 8705 §3）
- 比べるのは SHA-256 の文字列である。証明書の中身（発行者、期限）は見ない。それは TLS 終端が確かめる

## bindClientCertificate <!-- hono:oidc-provider/features/mtls/steps/bind-client-certificate.ts#bindClientCertificate nextjs:app/_oidc-provider/features/mtls/steps/bind-client-certificate.ts#bindClientCertificate -->

トークンエンドポイントの `mtls` のステップとして足した。証明書束縛を登録したクライアントのリクエストを確かめ、束縛の値を返す。

- トークンエンドポイントは、戻り値を `certificateTokenBinding` で受け取る（ステップのメタの `produces`）。発行するトークンの束縛（`tokenBinding`）にするのは、`[require-sender-constraint]` のブロックである
- 登録していないクライアントには `undefined` を返し、何も確かめない。束縛は後のブロック（DPoP の機能）がこれまでどおり決める
- 確かめる順は、`DPoP` ヘッダーが無いこと、証明書があること、である。両方を欠いたリクエストには、`DPoP` ヘッダーのエラーを先に返す
- どのグラントよりも前に実行するので、client_credentials などのトークンも同じ証明書に束縛する
- パブリッククライアントには、束縛に `refreshTokenCnf` を持たせ、リフレッシュトークンも同じ証明書に束縛する（RFC 8705 §4 の SHOULD）。はじめは、どのクライアントのリフレッシュトークンも束縛しなかった。束縛するかは選ぶ余地があるので、人の選択を待ち、束縛する案に合意を得てから足した（台帳の `certificate-bound-refresh-token-of-public-client`）
- コンフィデンシャルクライアントのリフレッシュトークンは束縛しない。クライアント認証で送り手が限られているためである。DPoP の機能が、パブリッククライアントのリフレッシュトークンだけを鍵に束縛するのと同じ分け方である
- リフレッシュで発行するアクセストークンは、そのリクエストの証明書に束縛する。パブリッククライアントのリクエストは、束縛したリフレッシュトークンと同じ証明書でなければ、前のブロック（`validateCertificateGrantBinding()`）が先に拒否している

## selectCertificateRefreshTokenConfirmation <!-- hono:oidc-provider/features/mtls/binding.ts#selectCertificateRefreshTokenConfirmation nextjs:app/_oidc-provider/features/mtls/binding.ts#selectCertificateRefreshTokenConfirmation -->

発行するリフレッシュトークンを証明書に束縛するかどうかを、一か所で決めるために足した。

- パブリッククライアントには、アクセストークンと同じ `cnf` を返す。コンフィデンシャルクライアントには `undefined` を返す
- パブリッククライアントかどうかは、呼び出す側（`bindClientCertificate()`）が core の `isPublicTokenClient()` で決めて渡す。この関数は、クライアントの登録を読まない
- リフレッシュトークンを別の証明書に束縛することはしない。束縛の実装の細部は認可サーバーの裁量である（RFC 8705 §4）が、アクセストークンと同じ証明書にするのが、仕様の言う「それぞれの証明書」に合う

## validateCertificateBoundRefreshToken <!-- hono:oidc-provider/features/mtls/binding.ts#validateCertificateBoundRefreshToken nextjs:app/_oidc-provider/features/mtls/binding.ts#validateCertificateBoundRefreshToken -->

証明書に束縛したリフレッシュトークンを、証明書の無いリクエストと、別の証明書のリクエストから守るために足した。

- どちらも `invalid_grant` で拒否する。RFC 8705 はこのときのエラーコードを定めていない。提示されたリフレッシュトークンが無効であることを表すコード（RFC 6749 §5.2）で、DPoP の鍵に束縛したリフレッシュトークンを DPoP の機能が拒否するときのコードと同じである
- アクセストークンを確かめる `validateCertificateBoundAccessToken()` とは、エラーコードと文言だけが違う。保護されたリソースのコード（`invalid_token`）をトークンエンドポイントで返さないように、関数を分けた
- 比べるのは SHA-256 の文字列である

## validateCertificateGrantBinding <!-- hono:oidc-provider/features/mtls/steps/validate-certificate-grant-binding.ts#validateCertificateGrantBinding nextjs:app/_oidc-provider/features/mtls/steps/validate-certificate-grant-binding.ts#validateCertificateGrantBinding -->

トークンエンドポイントの `mtls` のステップとして足した。提示されたリフレッシュトークンが証明書に束縛されていれば、リクエストの証明書と比べる。

- `grant_type` が `refresh_token` のリクエストでだけ、リフレッシュトークンのレコードを読む。認可コードは確かめない。RFC 8705 には、認可コードを証明書に束縛する方法が無い
- 確かめるかどうかは、レコードの `cnf` の `x5t#S256` で決め、クライアントのいまの登録は見ない。束縛して発行したリフレッシュトークンは、クライアントが証明書束縛の登録をやめた後も、束縛した証明書を提示したリクエストだけが使える
- 束縛していないリフレッシュトークンでは、証明書の値を読まずに戻る。この変更の前に発行したリフレッシュトークンは、そのまま使える
- 使用済みのもの、別のクライアントのもの、見つからないものは確かめず、後のグラントの検証に任せる。使用済みのリフレッシュトークンの再提示では、グラントの検証がそのグラントのトークンを失効させる（OAuth 2.1 §4.3.1）ので、ここで先に拒否しない。DPoP の `validateDpopGrantBinding()` と同じ扱いである
- DPoP の鍵に束縛したリフレッシュトークン（`cnf` が `jkt`）は、`x5t#S256` を持たないので、このステップは何もしない。DPoP の機能のステップが確かめる

## redeemPresentedWagDraft02 <!-- hono:oidc-provider/features/wag-draft-02/redemption.ts#redeemPresentedWagDraft02 nextjs:app/_oidc-provider/features/wag-draft-02/redemption.ts#redeemPresentedWagDraft02 -->

`requireSenderConstrainedAccessTokens` が `true` の OP では、Workload Authorization Grant を引き換えず、400 の `invalid_request` で拒否するようにした。

- この関数は main の `wag-draft-02` の機能のもので、この PR に main を取り込んだときに入った。発行するアクセストークンは、`dpop` や `mtls` の機能があっても、いつも束縛の無い `Bearer` である。二つのブロックは `[require-sender-constraint]` より前で応答するので、取り込んだだけでは、設定が `true` の OP が、このグラントにだけ束縛の無いトークンを発行した
- 設定は「グラントの種類によらず」束縛の無いトークンリクエストを拒否する、と人と合意している（台帳の `unbound-request-when-sender-constraint-required`）。合意のときにこのグラントは無かったので、同じ振る舞いをこのグラントにも当てはめた
- 検査は、アサーションの `typ` で WAG と分かった後、登録の照合と署名の検証より前に置いた。発行できないと分かっているリクエストのために、鍵を取りに行かず、登録の方針（`permissions`）も呼ばない
- `typ` がほかの値のアサーションは、設定が `true` でも、これまでどおり `jwt-bearer` を受けるほかの機能（`id-jag`）へ渡す。そのリクエストの束縛は、後ろの `[require-sender-constraint]` が確かめる
- エラーは `WagDraft02Error` で投げ、対処すべき側を認可サーバーの管理者にした。設定を決めるのは管理者で、プラットフォームがアサーションを直しても通らないからである。`errorUris.administrator` があれば、ほかの拒否と同じように `error_uri` に入る
- 二つのステップ（`redeemWagDraft02()`、`redeemAuthenticatedWagDraft02()`）は変えていない。どちらもこの関数を呼ぶので、資格情報を送ったリクエストも送らないリクエストも、同じ答えになる

## issueRefreshToken <!-- hono:oidc-provider/features/refresh-token/steps/issue-refresh-token.ts#issueRefreshToken nextjs:app/_oidc-provider/features/refresh-token/steps/issue-refresh-token.ts#issueRefreshToken -->

処理は変えていない。変えたのは、説明のコメントと `@spec` だけである。

- 束縛が `refreshTokenCnf` を持つときに、それをリフレッシュトークンのレコードの `cnf` として保存する処理は、DPoP の機能のために前からある。`mtls` の機能は、その同じ道でパブリッククライアントのリフレッシュトークンを証明書に束縛する（`bindClientCertificate()` が `refreshTokenCnf` に `x5t#S256` を入れる）
- コメントは DPoP の鍵だけを挙げていたので、証明書も挙げるように直し、`@spec` に RFC 8705 §4 を足した。読む人が、保存される `cnf` に `jkt` と `x5t#S256` の両方があり得ると分かるようにするためである
- ローテーションで新しく発行するリフレッシュトークンの `cnf` を、前のレコードから引き継がず、そのリクエストの束縛から決めるのも前と同じである。証明書では、前のブロック（`validateCertificateGrantBinding()`）が前のリフレッシュトークンの証明書と比べ終えた証明書が、そのまま新しい束縛になる

## verifyCertificateBoundUserInfoAccess <!-- hono:oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts#verifyCertificateBoundUserInfoAccess nextjs:app/_oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts#verifyCertificateBoundUserInfoAccess -->

UserInfo エンドポイントの `mtls` のステップとして足した。

- 束縛していないトークンでは、証明書の値を読まずに戻る。`Client-Cert` ヘッダーの有無で、束縛していないトークンの扱いは変わらない
- 束縛したトークンの検査は `validateCertificateBoundAccessToken()` に任せ、失敗を UserInfo エンドポイントのエラーに変える

## registerMtlsClientMetadata <!-- hono:oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts#registerMtlsClientMetadata nextjs:app/_oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts#registerMtlsClientMetadata -->

動的クライアント登録の `mtls` のステップとして足した。`tls_client_certificate_bound_access_tokens` を検証し、登録するメタデータに入れる。

- 省略した登録は `false` として登録し、201 のレスポンスにも `false` を返す（RFC 8705 §3.4 の既定値）
- 真偽値でない値は拒否する。文字列の `"true"` を束縛の登録として受け取らないためである
- `dpop_bound_access_tokens` と両方が `true` の登録は拒否する。一つのトークンに付ける束縛は一つだけで、どちらに束縛するかが決まらない。人と合意した振る舞いである
- 動的クライアント登録の機能のエラーの型を使わず、レスポンスの記述を返す。`mtls` の機能が、その機能なしでも生成されるためである

## invalidClientMetadata <!-- hono:oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts#invalidClientMetadata nextjs:app/_oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts#invalidClientMetadata -->

登録の拒否を、動的クライアント登録のエラーと同じ形（RFC 7591 §3.2.2 の 400 の `invalid_client_metadata`、キャッシュを禁止した JSON）で返すために足した。`registerMtlsClientMetadata()` だけが使う。
