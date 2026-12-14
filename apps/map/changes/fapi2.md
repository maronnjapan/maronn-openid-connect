# 既存の仕様の設定を組み合わせて FAPI 2.0 の要件を満たす

署名、認証、認可、トークン発行を通常の OP と共用する。CLI で選ぶ値と構成ごとの検証結果は [機能台帳](../../../docs/fapi2-ledger.md) にまとめた。

PAR、JARM、署名付きの照会応答、動的クライアント登録、CIBA は、生成した OP の各機能の中で検査内容を確認して変更できるようにした。移管前と同じ規則を使い、既定で無効のままとする。

## appendAuthorizationResponse <!-- core:authorization-request.ts#appendAuthorizationResponse -->

登録されたクエリの %20 や同名の値を再符号化すると、クライアントが保持する戻り先と一致しなくなる。応答パラメーターだけを符号化して追加する。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の authorize/response-mode.test.ts で元のクエリに空白の符号化と同名の項目を含め、応答の文字列を比べる。

## importJwkForJwsVerification <!-- core:crypto-utils.ts#importJwkForJwsVerification -->

PS256 は RSA-PSS の検証鍵を使う。RS256 用の鍵と区別し、鍵長と署名方式の指定を確かめてから読み込む。

## rsaSigningHashOf <!-- core:crypto-utils.ts#rsaSigningHashOf -->

PS256 のハッシュも SHA-256 である。方式ごとに違うパディングの選択は鍵の読み込みと検証で行う。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は core の crypto-utils.test.ts の PS256 のテストで、SHA-256 の鍵と 32 バイトのソルトを使った検証結果を確かめる。

## verify <!-- core:crypto-utils.ts#verify -->

PS256 の署名は SHA-256 の出力と同じ長さのソルトで検証する。従来の RSA 署名と検証条件を混ぜない。

## parseRequestObject <!-- core:request-object.ts#parseRequestObject -->

認識できない必須ヘッダーやペイロードの符号化の変更を無視して要求を受理すると、署名した側と解釈がずれるため拒否する。

## verifyPresentedClientCredential <!-- hono:oidc-provider/client-auth.ts#verifyPresentedClientCredential -->

登録情報だけで認証方式を許すと、運用上無効にした方式も通ってしまう。共通の認証処理で OP の許可リストとも照合する。

## plainQueryResponse <!-- hono:oidc-provider/endpoints/authorize/response-mode.ts#plainQueryResponse -->

登録済みクエリと応答の値を別々に扱い、登録時のエスケープを保ったまま iss と認可結果を追加する。

## restoreResponseMode <!-- hono:oidc-provider/endpoints/authorize/response-mode.ts#restoreResponseMode -->

PAR の参照が無効な場合にも、確定した登録先へ署名済みエラーを返せるようにする。復元に必要なのはクライアントとモードだけである。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の resolve-pushed-request.test.ts で参照がない場合に JARM のモードが復元されることを確かめる。

## authorizationErrorOutcome <!-- hono:oidc-provider/endpoints/authorize/steps/respond-error.ts#authorizationErrorOutcome -->

PAR の展開中にエラーが起こると通常の応答モード選択まで進まない。登録先の確認時に決めた署名方式でエラーを返す。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の resolve-pushed-request.test.ts で署名したエラーの宛先と state を検査する。

## buildDiscoveryMetadata <!-- hono:oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata -->

照会や失効で受け付けない認証方式をクライアントに案内しないよう、各機能が値を足した後で許可された方式に絞る。

## selectTokenSigningKeys <!-- hono:oidc-provider/endpoints/token/steps/select-signing-keys.ts#selectTokenSigningKeys -->

応答の署名方式を指定した OP では登録値から別の方式に切り替えられないようにする。該当する鍵がなければ発行しない。

## buildUserInfoResponse <!-- hono:oidc-provider/endpoints/userinfo/steps/build-response.ts#buildUserInfoResponse -->

署名付き UserInfo でも、ID トークンと同じく公開した署名方式を守る。署名を要求していない JSON 応答は従来どおり返す。

## validateDpopProofClaims <!-- hono:oidc-provider/features/dpop/proof.ts#validateDpopProofClaims -->

発行時刻が新しくても、proof に記載した有効期間が始まっていない場合や終了している場合には利用を許可しない。

## jarmResponseMode <!-- hono:oidc-provider/features/jarm/response-mode.ts#jarmResponseMode -->

応答を作る段階でも鍵を選んだときと同じ方式を使い、エラーを含む認可応答の署名を公開した方式にそろえる。

## selectJarmSigningKey <!-- hono:oidc-provider/features/jarm/response-mode.ts#selectJarmSigningKey -->

複数の署名鍵があっても、JARM に設定した方式の鍵だけを選ぶ。該当する鍵がない場合に別の方式で署名しない。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の jarm/response-mode.test.ts で設定を ES256 に変えて認可拒否の署名を確認する。

## signIntrospectionResponse <!-- hono:oidc-provider/features/jwt-introspection-response/steps/sign-response.ts#signIntrospectionResponse -->

呼び出し元に開示できる情報に絞った後、照会用に設定した方式の鍵で署名する。通常の JSON 形式も引き続き使える。

## readClientCertificate <!-- hono:oidc-provider/features/mtls/certificate.ts#readClientCertificate -->

RFC 9440 の値だけでは証明書の検証結果は分からない。信頼する前段で検証し、外部からの同名ヘッダーを上書きする構成でだけ検証済みと扱う。

## authenticatePushingClient <!-- hono:oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient -->

クライアント認証と認可要求の署名は用途が異なる。認証が済んでから、そのクライアントが認可要求用に登録した鍵で署名を確かめる。

## validatePushedRequest <!-- hono:oidc-provider/features/par/endpoints/par/steps/validate-request.ts#validatePushedRequest -->

戻り先の形式や署名した応答を要求する設定に反する場合、参照値を発行する前に PAR でクライアントに知らせる。

## pendingRequestContext <!-- hono:oidc-provider/features/par/pending.ts#pendingRequestContext -->

同意前の再訪で別々の画面が開いても、認可を完了できるのは一つに限る。トランザクションと一緒に参照を保存し、完了時に一度だけ消費する。

## isHttpsCallback <!-- hono:oidc-provider/features/par/redirect.ts#isHttpsCallback -->

認可結果を返す前に、HTTPS の絶対 URI であることと、既存のクエリに結果を表すパラメーターが含まれないことを調べる。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の PAR の validate-request.test.ts で形式が不正な URI と HTTP の戻り先を検査する。

## resolvePushedAuthorizationRequest <!-- hono:oidc-provider/features/par/steps/resolve-pushed-request.ts#resolvePushedAuthorizationRequest -->

PAR を省いた要求や無効な参照値のエラーは、登録から HTTPS の返却先を確定できるときだけそこへ返す。署名を必須にした場合はエラーにも適用する。

## verifyPresentedClientCredential <!-- nextjs:app/_oidc-provider/client-auth.ts#verifyPresentedClientCredential -->

登録情報だけで認証方式を許すと、運用上無効にした方式も通ってしまう。共通の認証処理で OP の許可リストとも照合する。

テストを変えない理由: 同じ処理を持つ Hono の client-auth.test.ts で登録済みでも許可されていない認証方式を拒否することを確かめる。

## plainQueryResponse <!-- nextjs:app/_oidc-provider/endpoints/authorize/response-mode.ts#plainQueryResponse -->

登録済みクエリと応答の値を別々に扱い、登録時のエスケープを保ったまま iss と認可結果を追加する。

テストを変えない理由: 同じ処理を持つ Hono の authorize/response-mode.test.ts で %20 と同名の項目を含むクエリを比べる。

## restoreResponseMode <!-- nextjs:app/_oidc-provider/endpoints/authorize/response-mode.ts#restoreResponseMode -->

PAR の参照が無効な場合にも、確定した登録先へ署名済みエラーを返せるようにする。復元に必要なのはクライアントとモードだけである。

テストを変えない理由: 同じ処理を持つ Hono の resolve-pushed-request.test.ts で参照がない場合に JARM のモードが復元されることを確かめる。

## authorizationErrorOutcome <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/respond-error.ts#authorizationErrorOutcome -->

PAR の展開中にエラーが起こると通常の応答モード選択まで進まない。登録先の確認時に決めた署名方式でエラーを返す。

テストを変えない理由: 同じ処理を持つ Hono の resolve-pushed-request.test.ts で署名したエラーの宛先と state を検査する。

## buildDiscoveryMetadata <!-- nextjs:app/_oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata -->

照会や失効で受け付けない認証方式をクライアントに案内しないよう、各機能が値を足した後で許可された方式に絞る。

テストを変えない理由: 同じ処理を持つ Hono の build-metadata.test.ts で認証方式の制限と署名方式の公開値を調べる。

## selectTokenSigningKeys <!-- nextjs:app/_oidc-provider/endpoints/token/steps/select-signing-keys.ts#selectTokenSigningKeys -->

応答の署名方式を指定した OP では登録値から別の方式に切り替えられないようにする。該当する鍵がなければ発行しない。

テストを変えない理由: 同じ処理を持つ Hono の select-signing-keys.test.ts で OP の署名設定とクライアント登録が矛盾する場合を確かめる。

## buildUserInfoResponse <!-- nextjs:app/_oidc-provider/endpoints/userinfo/steps/build-response.ts#buildUserInfoResponse -->

署名付き UserInfo でも、ID トークンと同じく公開した署名方式を守る。署名を要求していない JSON 応答は従来どおり返す。

テストを変えない理由: 同じ処理を持つ Hono の userinfo の build-response.test.ts で署名方式が一致しないときのエラーを調べる。

## validateDpopProofClaims <!-- nextjs:app/_oidc-provider/features/dpop/proof.ts#validateDpopProofClaims -->

発行時刻が新しくても、proof に記載した有効期間が始まっていない場合や終了している場合には利用を許可しない。

テストを変えない理由: 同じ処理を持つ Hono の dpop/proof.test.ts で有効期間外の proof を拒否することを確かめる。

## jarmResponseMode <!-- nextjs:app/_oidc-provider/features/jarm/response-mode.ts#jarmResponseMode -->

応答を作る段階でも鍵を選んだときと同じ方式を使い、エラーを含む認可応答の署名を公開した方式にそろえる。

テストを変えない理由: 同じ処理を持つ Hono の jarm/response-mode.test.ts で拒否時にも ES256 で署名することを確かめる。

## selectJarmSigningKey <!-- nextjs:app/_oidc-provider/features/jarm/response-mode.ts#selectJarmSigningKey -->

複数の署名鍵があっても、JARM に設定した方式の鍵だけを選ぶ。該当する鍵がない場合に別の方式で署名しない。

テストを変えない理由: 同じ処理を持つ Hono の jarm/response-mode.test.ts で設定を ES256 に変えて認可拒否の署名を確認する。

## signIntrospectionResponse <!-- nextjs:app/_oidc-provider/features/jwt-introspection-response/steps/sign-response.ts#signIntrospectionResponse -->

呼び出し元に開示できる情報に絞った後、照会用に設定した方式の鍵で署名する。通常の JSON 形式も引き続き使える。

テストを変えない理由: 同じ処理を持つ Hono の sign-response.test.ts で失効したトークンの情報が署名付きの応答に含まれないことを確かめる。

## readClientCertificate <!-- nextjs:app/_oidc-provider/features/mtls/certificate.ts#readClientCertificate -->

RFC 9440 の値だけでは証明書の検証結果は分からない。信頼する前段で検証し、外部からの同名ヘッダーを上書きする構成でだけ検証済みと扱う。

テストを変えない理由: 同じ処理を持つ Hono の mtls/certificate.test.ts で前段を信頼する設定の有無を切り替えて検証状態を比較する。

## authenticatePushingClient <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient -->

クライアント認証と認可要求の署名は用途が異なる。認証が済んでから、そのクライアントが認可要求用に登録した鍵で署名を確かめる。

テストを変えない理由: 同じ処理を持つ Hono の PAR の authenticate-client.test.ts で署名外から認可値を追加できないことを確かめる。

## validatePushedRequest <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/validate-request.ts#validatePushedRequest -->

戻り先の形式や署名した応答を要求する設定に反する場合、参照値を発行する前に PAR でクライアントに知らせる。

テストを変えない理由: 同じ処理を持つ Hono の PAR の validate-request.test.ts で戻り先と応答モードの両方を検査する。

## pendingRequestContext <!-- nextjs:app/_oidc-provider/features/par/pending.ts#pendingRequestContext -->

同意前の再訪で別々の画面が開いても、認可を完了できるのは一つに限る。トランザクションと一緒に参照を保存し、完了時に一度だけ消費する。

テストを変えない理由: 同じ処理を持つ Hono の par/store.test.ts で二つの画面のうち片方だけが参照を消費できることを確かめる。

## isHttpsCallback <!-- nextjs:app/_oidc-provider/features/par/redirect.ts#isHttpsCallback -->

認可結果を返す前に、HTTPS の絶対 URI であることと、既存のクエリに結果を表すパラメーターが含まれないことを調べる。

テストを変えない理由: 同じ処理を持つ Hono の PAR の validate-request.test.ts で形式が不正な URI と HTTP の戻り先を検査する。

## resolvePushedAuthorizationRequest <!-- nextjs:app/_oidc-provider/features/par/steps/resolve-pushed-request.ts#resolvePushedAuthorizationRequest -->

PAR を省いた要求や無効な参照値のエラーは、登録から HTTPS の返却先を確定できるときだけそこへ返す。署名を必須にした場合はエラーにも適用する。

テストを変えない理由: 同じ処理を持つ Hono の resolve-pushed-request.test.ts で複数の登録先を区別し、署名したエラーの宛先を調べる。

## buildJarmRedirectUrl <!-- hono:oidc-provider/features/jarm/response-jwt.ts#buildJarmRedirectUrl -->

署名した応答でも登録済みクエリの表現を保つ必要がある。通常の認可応答と同じ関数で response を加える。

## createJarmResponseJwt <!-- hono:oidc-provider/features/jarm/response-jwt.ts#createJarmResponseJwt -->

認可の成功と拒否のどちらも、OP が公開した方式で署名する。既存の呼び出しでは RS256 を維持する。

## createIntrospectionResponseJwt <!-- hono:oidc-provider/features/jwt-introspection-response/response-jwt.ts#createIntrospectionResponseJwt -->

照会応答に使う鍵と JWT ヘッダーの署名方式を一致させる。ほかの JWT と同じ署名処理を使う。

## assertParExpiresInSeconds <!-- hono:oidc-provider/features/par/par-request.ts#assertParExpiresInSeconds -->

保存側と応答側で同じ制限を使えるよう、参照値の有効期間を PAR の設定と一緒に検査する。

## buildPushedAuthorizationResponse <!-- hono:oidc-provider/features/par/par-request.ts#buildPushedAuthorizationResponse -->

保存した参照値と有効期間を一緒に返し、クライアントがいつまで利用できるかを伝える。

## createPushedAuthorizationRecord <!-- hono:oidc-provider/features/par/par-request.ts#createPushedAuthorizationRecord -->

要求を認証済みの相手に結び付け、後から参照する認可パラメーターにクライアントの認証情報を残さない。

## rejectForbiddenParParams <!-- hono:oidc-provider/features/par/par-request.ts#rejectForbiddenParParams -->

預ける側から参照先を再指定できると、OP が検証した値を特定できない。保存前に拒否する。

## resolveParClient <!-- hono:oidc-provider/features/par/par-request.ts#resolveParClient -->

クライアントの登録情報と提示された認証方法を対応付けた上で、共通の認証処理に渡す。

## resolvePushedRequestObject <!-- hono:oidc-provider/features/par/par-request.ts#resolvePushedRequestObject -->

PAR で認証した相手の鍵を使い、署名の内側の値だけを認可に渡す。別の宛先や有効期間の長すぎる要求は保存しない。

テストを変えない理由: 署名付き要求は公式スイートの JAR と JAR・JARM 併用の構成で、有効な署名の受理と不正な署名の拒否を確認する。

## toParError <!-- hono:oidc-provider/features/par/par-request.ts#toParError -->

既知のプロトコル上のエラーだけを PAR の応答に変換する。予期しない障害は呼び出し側で扱う。

## toParErrorCodeFromAuthorization <!-- hono:oidc-provider/features/par/par-request.ts#toParErrorCodeFromAuthorization -->

認可の検査で発生したエラーを、リダイレクトを伴わない PAR の応答で表すために使う。

テストを変えない理由: 検証条件は変えず、Hono の features/par/par-request.test.ts で移管先の処理を検査する。

## toParErrorCodeFromToken <!-- hono:oidc-provider/features/par/par-request.ts#toParErrorCodeFromToken -->

共通の認証処理が返すエラーのうち、クライアント認証の失敗をほかの要求エラーと区別する。

テストを変えない理由: 検証条件は変えず、Hono の features/par/par-request.test.ts で移管先の処理を検査する。

## validatePushedAuthorizationParams <!-- hono:oidc-provider/features/par/par-request.ts#validatePushedAuthorizationParams -->

認可画面へ進む前に、登録した戻り先や PKCE の条件を満たす要求だけを保存する。

## resolvePushedRequestUri <!-- hono:oidc-provider/features/par/resolve-request-uri.ts#resolvePushedRequestUri -->

同意前に画面を開き直せるよう、参照と消費の時点を設定で分ける。通常の設定では読み出す時点で消費する。

## applyOfflineAccessPolicy <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#applyOfflineAccessPolicy -->

リフレッシュトークンの設定やクライアントの許可に合わせて offline_access を扱う。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## extractLoginHint <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#extractLoginHint -->

対象の利用者を一意に選ぶため、対応するヒントの種類と指定方法を確認する。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## processBackchannelAuthenticationRequest <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#processBackchannelAuthenticationRequest -->

端末に要求を表示する前に、検査を通った要求と利用者を結び付けて保存する。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## rejectSignedRequest <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#rejectSignedRequest -->

検証に対応していない署名付きの要求を通常のパラメーターとして扱わないようにする。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## resolveExpiresIn <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#resolveExpiresIn -->

要求された有効期間をポーリング用の設定に照らして決め、待機する時間を制限する。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## resolveSubject <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#resolveSubject -->

クライアントが渡したヒントから、OP の利用者検索を通じて承認できる本人を決める。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## validateBindingMessage <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#validateBindingMessage -->

端末で利用者が照合するメッセージに表示できない値や長すぎる値が入るのを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## validateCibaClient <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#validateCibaClient -->

バックチャネル認証に登録したクライアントと、この実装が扱うポーリング方式を確認する。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## validateCibaScope <!-- nextjs:app/_oidc-provider/features/ciba/backchannel-authentication-request.ts#validateCibaScope -->

利用者の認証を伴う要求として openid を含むことを確かめてから保存する。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/backchannel-authentication-request.test.ts で移管先の処理を検査する。

## evaluateCibaState <!-- nextjs:app/_oidc-provider/features/ciba/ciba-grant.ts#evaluateCibaState -->

承認待ち、ポーリング間隔の違反、拒否、承認の各状態に応じて返す結果を決める。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/ciba-grant.test.ts で移管先の処理を検査する。

## processCibaGrant <!-- nextjs:app/_oidc-provider/features/ciba/ciba-grant.ts#processCibaGrant -->

承認の確認からトークン発行へ渡すまでの流れをまとめ、使用済みの要求の再利用を防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/ciba-grant.test.ts で移管先の処理を検査する。

## resolveCibaRecord <!-- nextjs:app/_oidc-provider/features/ciba/ciba-grant.ts#resolveCibaRecord -->

認証したクライアントと要求の発行先を照合し、別のクライアントによる引き換えを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/ciba-grant.test.ts で移管先の処理を検査する。

## validateCibaGrantAllowed <!-- nextjs:app/_oidc-provider/features/ciba/ciba-grant.ts#validateCibaGrantAllowed -->

トークンを求めるクライアントが CIBA のグラントを利用できるかを確認する。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/ciba-grant.test.ts で移管先の処理を検査する。

## createInMemoryCibaAuthenticationRequestStore <!-- nextjs:app/_oidc-provider/features/ciba/request-store.ts#createInMemoryCibaAuthenticationRequestStore -->

ポーリングと利用者の意思決定で同じ状態を参照できるようにする。永続化する際にも有効期間を守る。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/request-store.test.ts で移管先の処理を検査する。

## createInMemoryCibaLoginTransactionStore <!-- nextjs:app/_oidc-provider/features/ciba/request-store.ts#createInMemoryCibaLoginTransactionStore -->

ログインの試行回数と期限を認証要求とは別に管理し、画面の再送時にも確認できるようにする。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/request-store.test.ts で移管先の処理を検査する。

## createCibaLoginTransaction <!-- nextjs:app/_oidc-provider/features/ciba/verification.ts#createCibaLoginTransaction -->

ログインを開始したブラウザーとフォームの対応を、別々に生成した秘密値と CSRF トークンで確認できるようにする。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/verification.test.ts で移管先の処理を検査する。

## listPendingCibaRequests <!-- nextjs:app/_oidc-provider/features/ciba/verification.ts#listPendingCibaRequests -->

利用者がほかの人の要求を承認できないよう、ログインした本人の未決定の要求に絞る。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/verification.test.ts で移管先の処理を検査する。

## sha256Base64Url <!-- nextjs:app/_oidc-provider/features/ciba/verification.ts#sha256Base64Url -->

ブラウザーとの対応を調べる秘密値をそのまま保存せず、ハッシュで照合する。

テストを変えない理由: 検証条件は変えず、Hono の features/ciba/verification.test.ts で移管先の処理を検査する。

## readBearerToken <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/bearer-token.ts#readBearerToken -->

登録を初期アクセストークンで制限する構成では、Authorization ヘッダーから検査する値を取り出す。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/bearer-token.test.ts で移管先の処理を検査する。

## defineOwnProperty <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#defineOwnProperty -->

外部から受け取るメタデータの名前がオブジェクトの継承関係に影響するのを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## invalidMetadata <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#invalidMetadata -->

各項目の検査で同じ登録エラーを返せるよう、エラーを作る場所をまとめる。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## isJsonObject <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#isJsonObject -->

オブジェクトとして検査する値に配列や null が渡されるのを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateApplicationType <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateApplicationType -->

アプリの種類に応じた戻り先の検査を選ぶため、登録できる種類を限定する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateContacts <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateContacts -->

登録後の連絡先として扱えるよう、配列とその各要素を確認する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateDefaultMaxAge <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateDefaultMaxAge -->

再認証までの時間を登録する前に、秒数として利用できる値かを確認する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateDisplayString <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateDisplayString -->

登録した文字列を利用者に表示するため、長さや制御文字を制限する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateHttpUrl <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateHttpUrl -->

登録するウェブページの URL を検査し、許可しないスキームが入るのを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateJwk <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateJwk -->

クライアントの公開鍵に秘密鍵の成分が混ざるのを防ぐ。証明書と照合する場合に必要な x5c も保持する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateJwks <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateJwks -->

登録できる鍵の数と各鍵の内容を確認してからクライアントの鍵集合として使う。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateJwksUri <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateJwksUri -->

公開鍵を取得する URL には既定で HTTPS を求め、開発用の例外を設定で区別する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateRedirectUrisForApplicationType <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateRedirectUrisForApplicationType -->

ウェブアプリとネイティブアプリで異なるリダイレクト先の条件を登録時に適用する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateRequestObjectSigningAlg <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateRequestObjectSigningAlg -->

認可要求の署名方式を、OP がリクエストオブジェクト用に公開している一覧と照合する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateRequestUris <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateRequestUris -->

登録時に外部へ取りに行かず、リクエストオブジェクトを参照する URI の形式と件数を確認する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateScope <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateScope -->

クライアントに登録するスコープを OP が扱う範囲に収める。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateSigningAlg <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/metadata-values.ts#validateSigningAlg -->

登録した署名方式を後で利用できるよう、目的ごとに許可した署名方式と照合する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## buildClientRegistrationResponse <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registered-client.ts#buildClientRegistrationResponse -->

登録したクライアントに発行した識別子と設定を伝え、発行しなかった秘密値は応答に含めない。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registered-client.test.ts で移管先の処理を検査する。

## buildRegisteredClient <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registered-client.ts#buildRegisteredClient -->

検証した認証方式と公開鍵を使い、クライアントの種類に応じてシークレットの発行を決める。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registered-client.test.ts で移管先の処理を検査する。

## isClientRegistrationError <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-error.ts#isClientRegistrationError -->

外部の登録ポリシーから同じ形式のエラーを受け取った場合にも、登録失敗として処理できるようにする。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/endpoints/register/steps/respond-error.test.ts で移管先の処理を検査する。

## parseClientRegistrationBody <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-request.ts#parseClientRegistrationBody -->

メタデータの検証を始める前に、要求が JSON オブジェクトであることを確かめる。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateClientMetadata <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-request.ts#validateClientMetadata -->

認証方法と公開鍵の登録状況を照合し、クライアントの認証に必要な鍵がそろわない設定を登録前に拒否する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateGrantAndResponseTypeConsistency <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-request.ts#validateGrantAndResponseTypeConsistency -->

利用できない認可フローをクライアントに案内しないよう、グラントと応答の種類の整合を確認する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateGrantTypes <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-request.ts#validateGrantTypes -->

OP が有効にしたグラントだけをクライアントに登録するため、許可した種類と照合する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateRedirectUris <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-request.ts#validateRedirectUris -->

登録先以外への認可応答を防ぐため、照合に使う URI の形式を登録時に検査する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateResponseTypes <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-request.ts#validateResponseTypes -->

認可エンドポイントが扱える応答の種類だけをクライアントに登録できるようにする。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## validateTokenEndpointAuthMethod <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-request.ts#validateTokenEndpointAuthMethod -->

トークンエンドポイントが許可している認証方式と登録値を照合する。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/registration-request.test.ts で移管先の処理を検査する。

## applySoftwareStatement <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/software-statement.ts#applySoftwareStatement -->

検証済みのソフトウェアステートメントで保証された値が、登録者の送った値で上書きされるのを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/dynamic-client-registration/software-statement.test.ts で移管先の処理を検査する。

## resolveJarmResponseMode <!-- nextjs:app/_oidc-provider/features/jarm/request-mode.ts#resolveJarmResponseMode -->

署名に対応するモードと未対応のモードを区別し、未対応の要求に平文の成功応答が返るのを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/jarm/request-mode.test.ts で移管先の処理を検査する。

## buildJarmRedirectUrl <!-- nextjs:app/_oidc-provider/features/jarm/response-jwt.ts#buildJarmRedirectUrl -->

署名した応答でも登録済みクエリの表現を保つ必要がある。通常の認可応答と同じ関数で response を加える。

テストを変えない理由: 検証条件は変えず、Hono の features/jarm/response-jwt.test.ts で移管先の処理を検査する。

## createJarmResponseJwt <!-- nextjs:app/_oidc-provider/features/jarm/response-jwt.ts#createJarmResponseJwt -->

認可の成功と拒否のどちらも、OP が公開した方式で署名する。既存の呼び出しでは RS256 を維持する。

テストを変えない理由: 検証条件は変えず、Hono の features/jarm/response-jwt.test.ts で移管先の処理を検査する。

## acceptsIntrospectionJwt <!-- nextjs:app/_oidc-provider/features/jwt-introspection-response/accept.ts#acceptsIntrospectionJwt -->

Accept で署名付きの照会結果を要求したときに限り JWT を選ぶ。通常の JSON 応答も維持する。

テストを変えない理由: 検証条件は変えず、Hono の features/jwt-introspection-response/accept.test.ts で移管先の処理を検査する。

## restrictIntrospectionResponseToCaller <!-- nextjs:app/_oidc-provider/features/jwt-introspection-response/audience.ts#restrictIntrospectionResponseToCaller -->

発行先でも宛先でもない相手に、署名した応答を通じてトークンの情報が漏れるのを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/jwt-introspection-response/audience.test.ts で移管先の処理を検査する。

## createIntrospectionResponseJwt <!-- nextjs:app/_oidc-provider/features/jwt-introspection-response/response-jwt.ts#createIntrospectionResponseJwt -->

照会応答に使う鍵と JWT ヘッダーの署名方式を一致させる。ほかの JWT と同じ署名処理を使う。

テストを変えない理由: 検証条件は変えず、Hono の features/jwt-introspection-response/response-jwt.test.ts で移管先の処理を検査する。

## resolvePushedRequestObject <!-- nextjs:app/_oidc-provider/features/par/par-request.ts#resolvePushedRequestObject -->

PAR で認証した相手の鍵を使い、署名の内側の値だけを認可に渡す。別の宛先や有効期間の長すぎる要求は保存しない。

テストを変えない理由: 署名付き要求は公式スイートの JAR と JAR・JARM 併用の構成で、有効な署名の受理と不正な署名の拒否を確認する。

## assertPushedRequestUsed <!-- nextjs:app/_oidc-provider/features/par/resolve-request-uri.ts#assertPushedRequestUsed -->

PAR を必須にした OP で、直接渡した認可パラメーターによって事前検証が省かれるのを防ぐ。

テストを変えない理由: 検証条件は変えず、Hono の features/par/resolve-request-uri.test.ts で移管先の処理を検査する。

## resolvePushedRequestUri <!-- nextjs:app/_oidc-provider/features/par/resolve-request-uri.ts#resolvePushedRequestUri -->

同意前に画面を開き直せるよう、参照と消費の時点を設定で分ける。通常の設定では読み出す時点で消費する。

テストを変えない理由: 検証条件は変えず、Hono の features/par/resolve-request-uri.test.ts で移管先の処理を検査する。

## validateCibaClientScope <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/validate-client-scope.ts#validateCibaClientScope -->

リクエストを保存する前にクライアントに許したスコープを確認する位置を、移管先の関数名で説明する。

## assertJarmLifetimeSeconds <!-- hono:oidc-provider/features/jarm/response-jwt.ts#assertJarmLifetimeSeconds -->

ブラウザーでの転送に必要な時間を超えて署名付きの応答を使えないよう、設定時に有効期間を検査する。

## handlePushedAuthorizationRequest <!-- hono:oidc-provider/features/par/par-request.ts#handlePushedAuthorizationRequest -->

単独で PAR を組み込む場合も、認証、認可パラメーターの検証、保存の順序を保てるようにする。

## validateCibaClientScope <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/validate-client-scope.ts#validateCibaClientScope -->

リクエストを保存する前にクライアントに許したスコープを確認する位置を、移管先の関数名で説明する。

## approveCibaRequest <!-- nextjs:app/_oidc-provider/features/ciba/verification.ts#approveCibaRequest -->

承認した時刻を記録し、ポーリングで発行する ID トークンに引き継ぐ。

## denyCibaRequest <!-- nextjs:app/_oidc-provider/features/ciba/verification.ts#denyCibaRequest -->

利用者の拒否を次のポーリングで伝え、トークンの発行を止める。

## recordCibaLoginFailure <!-- nextjs:app/_oidc-provider/features/ciba/verification.ts#recordCibaLoginFailure -->

ログインに失敗した回数を取引ごとに保存し、再試行を制限する。

## resolveApprovableRecord <!-- nextjs:app/_oidc-provider/features/ciba/verification.ts#resolveApprovableRecord -->

承認と拒否の両方で、有効期間、未決定の状態、利用者、CSRF トークンを同じ順で確認する。

## validateCibaLoginSubmission <!-- nextjs:app/_oidc-provider/features/ciba/verification.ts#validateCibaLoginSubmission -->

別のブラウザーや期限の切れた画面からログインを完了できないようにする。

## validateClientRegistrationRequest <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/registration-request.ts#validateClientRegistrationRequest -->

登録処理を単独で利用する場合も、本体の読み取りとメタデータの検証を同じ順に行う。

## assertJarmLifetimeSeconds <!-- nextjs:app/_oidc-provider/features/jarm/response-jwt.ts#assertJarmLifetimeSeconds -->

ブラウザーでの転送に必要な時間を超えて署名付きの応答を使えないよう、設定時に有効期間を検査する。
