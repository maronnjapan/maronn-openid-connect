/**
 * EXPERIMENTAL — Client Registration Endpoint (RFC 7591 §3).
 *
 * Generated because the OP was created with
 * `--enable dynamic-client-registration`. Backed by @maronn-openid-connect/experimental,
 * whose API is NOT stable: it may change in a breaking way between releases.
 * Do not build production code on it without pinning the version.
 *
 * The client POSTs its metadata here as JSON — optionally bundled in a signed
 * software statement of a publisher this OP trusts — and receives a freshly
 * minted client_id (and, for confidential clients, a client_secret) that works
 * on /authorize and /token right away. Registration is open by default
 * (RFC 7591 §3.1 SHOULD) and a software_statement is ignored (§3.1.1); set
 * verifyInitialAccessToken / verifySoftwareStatement of
 * dynamicClientRegistrationConfig
 * (_oidc-provider/features/dynamic-client-registration/config.ts) to require
 * them and verify them with functions of your own — this code verifies
 * neither. Metadata beyond the standard fields is accepted through
 * customClientMetadata of the same config.
 *
 * Each block of registerClient() calls one step of the endpoint
 * (_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/),
 * the same functions the pipelines of the other frameworks call, in the same
 * order: verify the initial access token, check the headers, parse the body,
 * apply the software statement, validate the metadata, store the client and
 * answer. A step that throws ends in the [respond-error] block.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mappers read from the Request (the request.ts of the endpoint), and return
 * the response as a description; POST turns it into the Response (http.ts
 * toResponse()). The headers are checked before the body is read, so a
 * request they refuse is never read into memory.
 *
 * With the dpop extension, the (feature: dpop) block after the metadata is
 * validated registers dpop_bound_access_tokens (RFC 9449 §5.2): a boolean,
 * false when omitted, stored with the client and returned in the 201
 * response; any other value is refused with 400 invalid_client_metadata.
 * Without the block the client is stored and returned as validated.
 *
 * NOTE (RFC 7591 §5): per-IP rate limiting is deliberately left to the
 * deployment layer (reverse proxy / platform); this endpoint only enforces the
 * inventory and body-size caps of that config.ts. Open registration grants no
 * trust: what an issued client can do stays bounded by the same validation as
 * a static client (PKCE, exact redirect_uri match, client authentication).
 */
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { registerDpopClientMetadata } from '../../_oidc-provider/features/dpop/steps/validate-dpop-client-metadata';
import {
  initialAccessTokenOf,
  registrationBodyOf,
  registrationHeadersOf,
} from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/request';
import { checkRegistrationRequestHeaders } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/check-request-headers';
import { parseRegistrationRequest } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/parse-request';
import { respondRegistrationError } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond-error';
import { respondRegistration } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond';
import { storeRegisteredClient } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client';
import { validateRegistrationMetadata } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata';
import { verifyRegistrationAccess } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-initial-access-token';
import { resolveRegistrationMetadata } from '../../_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-software-statement';
import {
  clientCors,
  corsPreflight,
  signingKeysUnavailable,
  toResponse,
  withCors,
} from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 登録リクエストに、`registerClient()` の応答に CORS のヘッダーを付けて応答する。
 *
 * `POST /register` に、キャッシュを禁じた応答（登録できれば 201、できなければエラー）で応答する。
 * CORS のヘッダーは `clientCors` の設定に従う。
 * 署名鍵を読み込めないときは、ほかのエンドポイントと同じく、リクエストを確かめる前に 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await registerClient(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/register` で、応答には `clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * 登録リクエストを処理し、登録したクライアントの情報か登録のエラーレスポンスを返す。
 *
 * 設定で求めたときは初期アクセストークンを確かめ、ボディを読む前にヘッダーを確かめてから、JSON のメタデータを読む。
 * 設定で求めたときはソフトウェアステートメントを検証して適用し、メタデータを検証して組み立てたクライアントを、登録数の上限の内で保存する。
 * 201 のボディには、発行した `client_id`（と `client_secret`）と、登録したすべてのメタデータを入れる。
 * どのレスポンスもキャッシュさせない。
 *
 * @spec RFC 7591 §3
 */
async function registerClient(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [verify-initial-access-token] 登録してよいリクエストか確かめる — OIDC Dynamic Client Registration 1.0 §3 / RFC 6750 §3.1
    await verifyRegistrationAccess(deps, initialAccessTokenOf(request));

    // [check-request-headers] ボディを読む前にヘッダーを確かめる — RFC 7591 §3.1
    checkRegistrationRequestHeaders(deps, registrationHeadersOf(request));

    // [parse-request] JSON のメタデータを読み取る — RFC 7591 §3.1
    const registration = parseRegistrationRequest(deps, await registrationBodyOf(request));

    // [verify-software-statement] ソフトウェアステートメントを検証して適用する — RFC 7591 §2.3 / §3.1.1
    const metadata = await resolveRegistrationMetadata(deps, registration);

    // [validate-metadata] メタデータを検証してクライアントを組み立てる — RFC 7591 §2 / §2.1
    const client = validateRegistrationMetadata(deps, metadata);

    // [validate-dpop-client-metadata] (feature: dpop) dpop_bound_access_tokens を検証して登録する — RFC 9449 §5.2 / RFC 7591 §2
    const { dpopClient, dpopRejection } = registerDpopClientMetadata(metadata, client);
    if (dpopRejection) return dpopRejection;

    // [store-client] 登録数の上限を確かめてクライアントを保存する — RFC 7591 §5
    await storeRegisteredClient(deps, dpopClient ?? client);

    // [respond] 201 と登録レスポンスで応答する — RFC 7591 §3.2.1
    return respondRegistration(dpopClient ?? client);
  } catch (error) {
    // [respond-error] 登録エラーで応答する — RFC 7591 §3.2.2
    return respondRegistrationError(error);
  }
}
