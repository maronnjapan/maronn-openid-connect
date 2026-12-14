# 既存の仕様の設定を組み合わせて FAPI 2.0 の要件を満たす

署名、認証、認可、トークン発行を通常の OP と共用する。CLI で選ぶ値と構成ごとの検証結果は [機能台帳](../../../docs/fapi2-ledger.md) にまとめた。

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

## buildJarmRedirectUrl <!-- experimental:jarm/response-jwt.ts#buildJarmRedirectUrl -->

署名した応答でも登録済みクエリの表現を保つ必要がある。通常の認可応答と同じ関数で response を加える。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の jarm/response-mode.test.ts でエラーの署名を検証し、元のクエリが保たれることも確かめる。

## createJarmResponseJwt <!-- experimental:jarm/response-jwt.ts#createJarmResponseJwt -->

認可の成功と拒否のどちらも、OP が公開した方式で署名する。既存の呼び出しでは RS256 を維持する。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の jarm/response-mode.test.ts で ES256 の署名を確認する。

## createIntrospectionResponseJwt <!-- experimental:jwt-introspection-response/response-jwt.ts#createIntrospectionResponseJwt -->

照会応答に使う鍵と JWT ヘッダーの署名方式を一致させる。ほかの JWT と同じ署名処理を使う。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の sign-response.test.ts で無効なトークンの照会結果にも ES256 の署名が付くことを確かめる。

## resolvePushedRequestObject <!-- experimental:par/par-request.ts#resolvePushedRequestObject -->

PAR で認証した相手の鍵を使い、署名の内側の値だけを認可に渡す。別の宛先や有効期間の長すぎる要求は保存しない。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の PAR の authenticate-client.test.ts で署名の外にある認可値、宛先、有効期間、入れ子を検査する。

## resolvePushedRequestUri <!-- experimental:par/resolve-request-uri.ts#resolvePushedRequestUri -->

同意前に画面を開き直せるよう、参照と消費の時点を設定で分ける。通常の設定では読み出す時点で消費する。

テストを変えない理由: 既存テストでは既定の動作を引き続き確かめる。追加した設定は Hono の par/store.test.ts で同意前の再訪と同時に完了する二つの要求を確かめる。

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
