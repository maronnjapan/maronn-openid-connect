/**
 * Dynamic Client Registration (RFC 7591).
 *
 * This endpoint was generated because the OP was created with
 * `--enable dynamic-client-registration`.
 *
 * The client POSTs its metadata here as JSON — optionally bundled in a signed
 * software statement of a publisher this OP trusts — and receives a freshly
 * minted client_id (and, for confidential clients, a client_secret) that works
 * on /authorize and /token right away. Registration is open by default
 * (RFC 7591 §3.1 SHOULD) and a software_statement is ignored (§3.1.1); set
 * verifyInitialAccessToken / verifySoftwareStatement of ../../config.ts to
 * require them and verify them with functions of your own — this code
 * verifies neither. Metadata beyond the standard fields is accepted through
 * customClientMetadata of the same config.
 * Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint register`).
 *
 * With the dpop extension, the (feature: dpop) block after the metadata is
 * validated registers dpop_bound_access_tokens (RFC 9449 §5.2): a boolean,
 * false when omitted, stored with the client and returned in the 201
 * response; any other value is refused with 400 invalid_client_metadata.
 * With the mtls extension, the (feature: mtls) block after it registers
 * tls_client_certificate_bound_access_tokens the same way (RFC 8705 §3.4),
 * and refuses a registration that sets it and dpop_bound_access_tokens both
 * true: one token carries one binding. For a client of tls_client_auth it
 * also registers the one subject alternative name expected in the
 * certificate (tls_client_auth_san_dns, tls_client_auth_san_uri,
 * tls_client_auth_san_ip or tls_client_auth_san_email; RFC 8705 §2.1.2), and
 * refuses a registration with none, with more than one, or with
 * tls_client_auth_subject_dn.
 * With the rp-initiated-logout feature, the (feature: rp-initiated-logout)
 * block after them registers post_logout_redirect_uris (RP-Initiated Logout
 * 1.0 §3.1): an array of absolute URIs under the rules of redirect_uris,
 * stored with the client and returned in the 201 response; any other value is
 * refused with 400 invalid_client_metadata.
 * With the backchannel-logout feature, the (feature: backchannel-logout)
 * block after it registers backchannel_logout_uri, the URL the OP POSTs
 * Logout Tokens to (Back-Channel Logout 1.0 §2.2): an absolute https URI
 * without a fragment, or an http one for a confidential client. The OP
 * checks the host it sends to (https of a public host, the rule of a
 * jwks_uri) only when it sends. It also registers
 * backchannel_logout_session_required, a boolean, false when omitted; both
 * are stored with the client and returned in the 201 response, and any other
 * value is refused with 400 invalid_client_metadata.
 * With the frontchannel-logout feature, the (feature: frontchannel-logout)
 * block after it registers frontchannel_logout_uri, the URL the logout page
 * opens in an iframe (Front-Channel Logout 1.0 §2): an absolute URI without a
 * fragment on the scheme, host and port of one of the redirect_uris, https,
 * or http for a confidential client. It also registers
 * frontchannel_logout_session_required, a boolean, false when omitted; both
 * are stored with the client and returned in the 201 response, and any other
 * value is refused with 400 invalid_client_metadata.
 * Without these blocks the client is stored and returned as validated.
 *
 * NOTE (RFC 7591 §5): per-IP rate limiting is deliberately left to the
 * deployment layer (reverse proxy / platform); this endpoint only enforces the
 * inventory and body-size caps of config.ts. Open registration grants no trust:
 * what an issued client can do stays bounded by the same validation as a static
 * client (PKCE, exact redirect_uri match, client authentication).
 */
import { registerBackchannelLogoutMetadata } from '../../_oidc-provider/features/backchannel-logout/steps/validate-backchannel-logout-metadata';
import { registerDpopClientMetadata } from '../../_oidc-provider/features/dpop/steps/validate-dpop-client-metadata';
import { registerFrontchannelLogoutMetadata } from '../../_oidc-provider/features/frontchannel-logout/steps/validate-frontchannel-logout-metadata';
import { registerMtlsClientMetadata } from '../../_oidc-provider/features/mtls/steps/validate-mtls-client-metadata';
import { registerPostLogoutRedirectUris } from '../../_oidc-provider/features/rp-initiated-logout/steps/validate-post-logout-redirect-uris';
import { registrationRequestBodyOf, registrationRequestHeadersOf } from '../../_oidc-provider/features/dynamic-client-registration/request';
import { checkRegistrationRequestHeaders } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/check-request-headers';
import { parseRegistrationRequest } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/parse-request';
import { respondRegistrationError } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond-error';
import { respondRegistration } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond';
import { storeRegisteredClient } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client';
import { validateRegistrationMetadata } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata';
import { verifyRegistrationAccess } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-initial-access-token';
import { resolveRegistrationMetadata } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-software-statement';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { clientCors, corsPreflight, signingKeysUnavailable, toResponse, withCors } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `POST /register` に、`register()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、`clientCors` の CORS のヘッダーを付ける。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await register(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/register` で、応答には、`clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * クライアント登録エンドポイントのステップを順に呼び、登録したクライアントを返す 201 のレスポンスかエラーレスポンスの記述を返す。
 *
 * ボディは、ヘッダーを確かめるステップの後で読む。
 * そのステップが拒否したリクエストのボディは読まない。
 */
async function register(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [verify-initial-access-token] 登録してよいリクエストか確かめる — OIDC Dynamic Client Registration 1.0 §3 / RFC 6750 §3.1
    await verifyRegistrationAccess(deps, registrationRequestHeadersOf(request));

    // [check-request-headers] メディアタイプと本文の大きさを確かめる — RFC 7591 §3.1
    checkRegistrationRequestHeaders(deps, registrationRequestHeadersOf(request));

    // [parse-request] JSON のメタデータを読み取る — RFC 7591 §3.1
    const registration = parseRegistrationRequest(deps, await registrationRequestBodyOf(request));

    // [verify-software-statement] ソフトウェアステートメントを検証して適用する — RFC 7591 §2.3 / §3.1.1
    const metadata = await resolveRegistrationMetadata(deps, registration);

    // [validate-metadata] メタデータを検証してクライアントを組み立てる — RFC 7591 §2 / §2.1
    const client = validateRegistrationMetadata(deps, metadata);

    // [validate-dpop-client-metadata] (feature: dpop) dpop_bound_access_tokens を検証して登録する — RFC 9449 §5.2 / RFC 7591 §2
    const { dpopClient, dpopRejection } = registerDpopClientMetadata(metadata, client);
    if (dpopRejection) return dpopRejection;

    // [validate-mtls-client-metadata] (feature: mtls) mTLS のクライアントメタデータを検証して登録する — RFC 8705 §2.1.2 / §3.4 / RFC 7591 §2
    const { mtlsClient, mtlsRejection } = registerMtlsClientMetadata(metadata, dpopClient ?? client);
    if (mtlsRejection) return mtlsRejection;

    // [validate-post-logout-redirect-uris] (feature: rp-initiated-logout) post_logout_redirect_uris を検証して登録する — RP-Initiated Logout 1.0 §3.1 / RFC 7591 §2
    const { postLogoutClient, postLogoutRejection } = registerPostLogoutRedirectUris(metadata, mtlsClient ?? dpopClient ?? client);
    if (postLogoutRejection) return postLogoutRejection;

    // [validate-backchannel-logout-metadata] (feature: backchannel-logout) バックチャネルのログアウトのメタデータを検証して登録する — OIDC Back-Channel Logout 1.0 §2.2 / RFC 7591 §2
    const { backchannelLogoutClient, backchannelLogoutRejection } = registerBackchannelLogoutMetadata(metadata, postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
    if (backchannelLogoutRejection) return backchannelLogoutRejection;

    // [validate-frontchannel-logout-metadata] (feature: frontchannel-logout) フロントチャネルのログアウトのメタデータを検証して登録する — OIDC Front-Channel Logout 1.0 §2 / RFC 7591 §2
    const { frontchannelLogoutClient, frontchannelLogoutRejection } = registerFrontchannelLogoutMetadata(metadata, backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
    if (frontchannelLogoutRejection) return frontchannelLogoutRejection;

    // [store-client] 登録数の上限を確かめてクライアントを保存する — RFC 7591 §5
    await storeRegisteredClient(deps, frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);

    // [respond] 201 と登録レスポンスで応答する — RFC 7591 §3.2.1
    return respondRegistration(frontchannelLogoutClient ?? backchannelLogoutClient ?? postLogoutClient ?? mtlsClient ?? dpopClient ?? client);
  } catch (error) {
    return respondRegistrationError(error);
  }
}
