/**
 * Token endpoint (API layer).
 * OIDC Core 1.0 Section 3.1.3 / RFC 6749 Section 4.1.3
 *
 * Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint token`): parse the request,
 * authenticate the client, dispatch the grants a feature answers, validate
 * the grant, select the keys, resolve the subject, issue and store the
 * tokens, and answer. Delete a block to drop that step, or insert your own
 * logic between two blocks. A block whose marker names a feature belongs to
 * that feature, and its step is in features/<id>/. A step that throws ends in
 * respondTokenError().
 *
 * The blocks of the features that bind tokens, after client authentication,
 * each decide a binding or none (certificateTokenBinding, dpopTokenBinding).
 * The [require-sender-constraint] block takes the first of them that decided
 * as what the tokens are bound to (tokenBinding, token-binding.ts), and every
 * grant below then binds the access token it issues to it. Without a binding
 * the tokens are Bearer tokens, unless
 * config.requireSenderConstrainedAccessTokens is set: that block then rejects
 * the request (FAPI 2.0 Security Profile §5.3.2.1).
 * With the mtls extension, the (feature: mtls) block before client
 * authentication compares the client certificate of the request with the
 * certificates of a client registered with self_signed_tls_client_auth, or
 * with the subject of a client registered with tls_client_auth, and
 * [authenticate-client] takes its result as the authentication of the client
 * (RFC 8705 §2.1 / §2.2). The (feature: mtls) blocks after client
 * authentication reject a refresh token bound to a client certificate unless
 * the request presents that certificate, bind the access tokens of a client
 * registered with tls_client_certificate_bound_access_tokens (and the refresh
 * token of a public one) to the client certificate of the request, and reject
 * a request of such a client without a client certificate, or with a DPoP
 * header.
 * With the dpop extension, the (feature: dpop) blocks check the DPoP proof,
 * reject a request without one from a client registered with
 * dpop_bound_access_tokens, bind the tokens to the key of the proof (and the
 * refresh token of a public client) and reject a code or refresh token bound
 * to a key unless the proof is of that key. With
 * dpopNonceRequiredAtAuthorizationServer, the (feature: dpop) block before
 * client authentication gives every response from then on to a request with
 * a DPoP header a new nonce of the authorization server (DPoP-Nonce) and
 * rejects a proof without a nonce it recently provided (use_dpop_nonce), or a
 * DPoP header that is not one well-formed DPoP proof (invalid_dpop_proof).
 * Two of those responses carry no nonce: the 400 invalid_dpop_proof for a
 * DPoP header with two values, an empty value or whitespace, and the 500 for
 * a nonce secret shorter than 32 bytes.
 *
 * With the wag-draft-02 feature, the (feature: wag-draft-02) block right
 * after the request is parsed answers a Workload Authorization Grant
 * (draft-carleton-workload-authz-grant-02: a jwt-bearer assertion of typ
 * oauth-wag+jwt). It comes before client authentication because that grant
 * requires none and no client is registered per Agent. It leaves a request
 * that presents client credentials to client authentication, and the
 * (feature: wag-draft-02) block right after it answers the grant of a
 * request that passed. The access tokens of both blocks are Bearer tokens,
 * with or without the dpop and mtls extensions, so both blocks refuse the
 * grant (invalid_request) while config.requireSenderConstrainedAccessTokens
 * is set.
 */
import { redeemCibaRequest } from '../_oidc-provider/features/ciba/steps/dispatch-ciba';
import { issueClientCredentialsToken } from '../_oidc-provider/features/client-credentials/steps/dispatch-client-credentials';
import { redeemDeviceCode } from '../_oidc-provider/features/device-authorization-grant/steps/dispatch-device-code';
import { dpopProofOf } from '../_oidc-provider/features/dpop/request';
import { requireTokenDpopNonce } from '../_oidc-provider/features/dpop/steps/require-dpop-nonce';
import { validateDpopGrantBinding } from '../_oidc-provider/features/dpop/steps/validate-dpop-grant-binding';
import { verifyDpopTokenRequest } from '../_oidc-provider/features/dpop/steps/verify-dpop-proof';
import { mtlsRequestOf } from '../_oidc-provider/features/mtls/request';
import { authenticateMtlsTokenClient } from '../_oidc-provider/features/mtls/steps/authenticate-mtls-client';
import { bindClientCertificate } from '../_oidc-provider/features/mtls/steps/bind-client-certificate';
import { validateCertificateGrantBinding } from '../_oidc-provider/features/mtls/steps/validate-certificate-grant-binding';
import { issueIdJag } from '../_oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance';
import { redeemIdJag } from '../_oidc-provider/features/id-jag/steps/dispatch-id-jag-redemption';
import { decideRefreshTokenIssuance } from '../_oidc-provider/features/refresh-token/steps/decide-refresh-token-issuance';
import { issueRefreshToken } from '../_oidc-provider/features/refresh-token/steps/issue-refresh-token';
import { revokeRotatedRefreshToken } from '../_oidc-provider/features/refresh-token/steps/revoke-rotated-refresh-token';
import { validateRefreshTokenGrant } from '../_oidc-provider/features/refresh-token/steps/validate-refresh-token-grant';
import { exchangeToken } from '../_oidc-provider/features/token-exchange/steps/dispatch-token-exchange';
import { redeemAuthenticatedWagDraft02 } from '../_oidc-provider/features/wag-draft-02/steps/dispatch-authenticated-wag-draft-02';
import { redeemWagDraft02 } from '../_oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02';
import { tokenRequestOf } from '../_oidc-provider/endpoints/token/request';
import { authenticateTokenClient } from '../_oidc-provider/endpoints/token/steps/authenticate-client';
import { buildTokenResponse } from '../_oidc-provider/endpoints/token/steps/build-token-response';
import { issueAccessToken } from '../_oidc-provider/endpoints/token/steps/issue-access-token';
import { issueIdToken } from '../_oidc-provider/endpoints/token/steps/issue-id-token';
import { parseTokenRequest } from '../_oidc-provider/endpoints/token/steps/parse-request';
import { requireSenderConstraint } from '../_oidc-provider/endpoints/token/steps/require-sender-constraint';
import { persistAccessToken } from '../_oidc-provider/endpoints/token/steps/persist-access-token';
import { resolveTokenAcrAmr } from '../_oidc-provider/endpoints/token/steps/resolve-acr-amr';
import { resolveTokenSubject } from '../_oidc-provider/endpoints/token/steps/resolve-subject';
import { respondTokenError } from '../_oidc-provider/endpoints/token/steps/respond-error';
import { respondToken } from '../_oidc-provider/endpoints/token/steps/respond';
import { selectTokenSigningKeys } from '../_oidc-provider/endpoints/token/steps/select-signing-keys';
import { validateAuthorizationCodeGrant } from '../_oidc-provider/endpoints/token/steps/validate-authorization-code-grant';
import { validateTokenGrantType } from '../_oidc-provider/endpoints/token/steps/validate-grant-type';
import type { ProviderDependencies } from '../_oidc-provider/dependencies';
import type { EndpointResponse, ResponseHeaders } from '../_oidc-provider/endpoints/response';
import { clientCors, corsPreflight, signingKeysUnavailable, toResponse, withCors } from '../_oidc-provider/http';
import { dependencies } from '../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `POST /token` に、`token()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、ステップが `responseHeaders` に書いたヘッダーと、`clientCors` の CORS のヘッダーを付ける。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, clientCors, signingKeysUnavailable());
  const responseHeaders: ResponseHeaders = {};
  const response = await token(deps, request, responseHeaders);
  return withCors(request, clientCors, toResponse(response, responseHeaders));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/token` で、応答には、`clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * トークンエンドポイントのステップを順に呼び、トークンレスポンスかエラーレスポンスの記述を返す。
 *
 * `responseHeaders` は、どの応答にも付けるヘッダーをステップが書く入れ物である（機能のブロックが `DPoP-Nonce` を書く）。
 */
async function token(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  try {
    // [parse-request] トークンリクエストを解析する — RFC 6749 §4.1.3 / §3.2
    const { params, authorization } = parseTokenRequest(await tokenRequestOf(request));

    // [dispatch-wag-draft-02] (feature: wag-draft-02) jwt-bearer グラントで Workload Authorization Grant を引き換える — WAG draft-02 §5 / §6.1 / RFC 7523 §2.1
    const wagDraft02Redemption = await redeemWagDraft02(deps, params, authorization);
    if (wagDraft02Redemption) return wagDraft02Redemption;

    // [require-dpop-nonce] (feature: dpop) DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す — RFC 9449 §8 / §8.2 / §11.3
    const dpopNonceCheckedAt = await requireTokenDpopNonce(deps, dpopProofOf(request), responseHeaders);

    // [authenticate-mtls-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsTokenClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] クライアントを認証する — OAuth 2.1 §2.3 / OIDC Core 1.0 §9
    const { tokenClient, authenticatedClientId } = await authenticateTokenClient(deps, params, authorization, mutualTls);

    // [dispatch-authenticated-wag-draft-02] (feature: wag-draft-02) クライアントを認証したリクエストの Workload Authorization Grant を引き換える — WAG draft-02 §5 / RFC 7523 §3.1
    const authenticatedWagDraft02Redemption = await redeemAuthenticatedWagDraft02(deps, params);
    if (authenticatedWagDraft02Redemption) return authenticatedWagDraft02Redemption;

    // [validate-certificate-grant-binding] (feature: mtls) リフレッシュトークンを束縛した証明書を確かめる — RFC 8705 §4
    await validateCertificateGrantBinding(deps, mtlsRequestOf(request), params, authenticatedClientId);

    // [bind-client-certificate] (feature: mtls) クライアント証明書を確かめ、トークンを束縛する証明書を決める — RFC 8705 §3 / §3.1 / §3.4 / §4
    const certificateTokenBinding = await bindClientCertificate(mtlsRequestOf(request), tokenClient);

    // [verify-dpop-proof] (feature: dpop) DPoP proof を検証し、トークンを束縛する鍵を決める — RFC 9449 §4.3 / §5 / §5.2
    const { dpopJkt, dpopTokenBinding } = await verifyDpopTokenRequest(deps, dpopProofOf(request), tokenClient, dpopNonceCheckedAt);

    // [validate-dpop-grant-binding] (feature: dpop) 認可コードとリフレッシュトークンを束縛した鍵を確かめる — RFC 9449 §5 / §10
    await validateDpopGrantBinding(deps, params, authenticatedClientId, dpopJkt);

    // [require-sender-constraint] 送信者制約のないトークンの発行を断る — FAPI 2.0 Security Profile §5.3.2.1 / RFC 6749 §5.2
    // 発行するトークンを束縛する値（token-binding.ts）は、束縛の方法を持つ機能のブロックのうち、先に決めたものの値である。
    // どのブロックも決めなければ undefined で、Bearer トークンを発行する。
    const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);

    // [dispatch-client-credentials] (feature: client-credentials) client_credentials グラントに応答する — RFC 6749 §4.4 / OAuth 2.1 §4.2
    const clientCredentialsResponse = await issueClientCredentialsToken(deps, params, tokenClient, tokenBinding);
    if (clientCredentialsResponse) return clientCredentialsResponse;

    // [dispatch-id-jag-issuance] (feature: id-jag) ID-JAG を発行する（Cross-App Access） — ID-JAG draft §4.3
    const idJagIssuance = await issueIdJag(deps, params, tokenClient);
    if (idJagIssuance) return idJagIssuance;

    // [dispatch-id-jag-redemption] (feature: id-jag) jwt-bearer グラントで ID-JAG を引き換える — ID-JAG draft §4.4 / RFC 7523 §2.1
    const idJagRedemption = await redeemIdJag(deps, params, tokenClient, tokenBinding);
    if (idJagRedemption) return idJagRedemption;

    // [dispatch-token-exchange] (feature: token-exchange) トークン交換 — RFC 8693 §2.1
    const exchanged = await exchangeToken(deps, params, tokenClient, tokenBinding);
    if (exchanged) return exchanged;

    // [dispatch-device-code] (feature: device-authorization-grant) device_code を引き換える — RFC 8628 §3.4 / §3.5
    const deviceGrantResponse = await redeemDeviceCode(deps, params, tokenClient, authenticatedClientId, tokenBinding);
    if (deviceGrantResponse) return deviceGrantResponse;

    // [dispatch-ciba] (feature: ciba) auth_req_id を引き換える（CIBA） — CIBA Core 1.0 §10.1 / §11
    const cibaGrantResponse = await redeemCibaRequest(deps, params, tokenClient, authenticatedClientId, tokenBinding);
    if (cibaGrantResponse) return cibaGrantResponse;

    // [validate-grant-type] grant_type を検証する — RFC 6749 §5.2
    const grantType = validateTokenGrantType(params, tokenClient);

    // [validate-refresh-token-grant] (feature: refresh-token) refresh_token グラントを検証する — OAuth 2.1 §4.3.1 / RFC 6749 §6
    const refreshTokenRequest = await validateRefreshTokenGrant(deps, params, authenticatedClientId, grantType);

    // [validate-authorization-code-grant] authorization_code グラントを検証する — OAuth 2.1 §4.1.2 / RFC 7636 / OIDC Core 1.0 §3.1.3.2
    const validatedRequest =
      refreshTokenRequest ?? (await validateAuthorizationCodeGrant(deps, params, authenticatedClientId));

    // [select-signing-keys] 署名鍵を選ぶ — OIDC Dynamic Client Registration 1.0 §2 (id_token_signed_response_alg)
    const { signingKey, idTokenSigningKey } = await selectTokenSigningKeys(deps, authenticatedClientId);

    // [resolve-subject] サブジェクト、auth_time、nonce を取り出す — OIDC Core 1.0 §12.2
    const { subject, authTime, nonce } = await resolveTokenSubject(deps, validatedRequest);

    // [decide-refresh-token-issuance] (feature: refresh-token) リフレッシュトークンを発行するか決める — OIDC Core 1.0 §11 / RFC 9700 §4.14
    const refreshTokenDecision = decideRefreshTokenIssuance(deps, tokenClient, validatedRequest);

    // [resolve-acr-amr] トークンに含める acr と amr を決める — OIDC Core 1.0 §3.1.2.1 / §12.1 / RFC 9068 §2.2.1
    const { acr, amr } = await resolveTokenAcrAmr(deps, { subject, validatedRequest });

    // [issue-access-token] アクセストークンを発行する — RFC 9068 §2.2 / §2.2.1 / §3
    // One timestamp for the whole response so the issued tokens and the stored
    // token metadata agree on iat / exp.
    const issuedAt = Math.floor(Date.now() / 1000);
    const { accessToken, accessTokenPayload, audience } = await issueAccessToken(deps, { signingKey, subject, validatedRequest, issuedAt, acr, binding: tokenBinding });

    // [issue-id-token] ID トークンを発行する — OIDC Core 1.0 §3.1.3.6 / §12.1
    const idToken = await issueIdToken(deps, { idTokenSigningKey, accessToken, subject, authTime, nonce, validatedRequest, issuedAt, acr, amr });

    // [persist-access-token] アクセストークンのレコードを保存する — RFC 7662 §2.2 / OIDC Core 1.0 §5.5 / RFC 9470 §6.2
    await persistAccessToken(deps, { accessToken, accessTokenPayload, subject, validatedRequest, issuedAt, audience, acr, binding: tokenBinding });

    // [issue-refresh-token] (feature: refresh-token) リフレッシュトークンを発行して保存する — OAuth 2.1 §4.3.1 / §6.1
    const refreshToken = await issueRefreshToken(deps, {
      decision: refreshTokenDecision,
      subject,
      authTime,
      nonce,
      validatedRequest,
      issuedAt,
      audience,
      acr,
      amr,
      binding: tokenBinding,
    });

    // [revoke-rotated-refresh-token] (feature: refresh-token) 古いリフレッシュトークンを失効させる — OAuth 2.1 §4.3.1
    await revokeRotatedRefreshToken(deps, params, validatedRequest);

    // [build-token-response] トークンレスポンスのボディを組み立てる — OIDC Core 1.0 §3.1.3.3 / RFC 6749 §5.1
    const tokenResponse = buildTokenResponse(deps, { accessToken, idToken, refreshToken, validatedRequest, binding: tokenBinding });

    // [respond] 応答する（no-store） — RFC 6749 §5.1
    return respondToken(tokenResponse);
  } catch (error) {
    return respondTokenError(error);
  }
}
