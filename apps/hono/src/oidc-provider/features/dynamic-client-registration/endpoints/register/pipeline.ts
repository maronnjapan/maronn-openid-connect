import { Hono } from 'hono';
import {
  dependenciesOf,
  sendResponse,
  type EndpointResponse,
  type ProviderDependencies,
} from '../../../../endpoints/handler.js';
import { registerDpopClientMetadata } from '../../../dpop/steps/validate-dpop-client-metadata.js';
import { initialAccessTokenOf, registrationBodyOf, registrationHeadersOf } from './request.js';
import { checkRegistrationRequestHeaders } from './steps/check-request-headers.js';
import { parseRegistrationRequest } from './steps/parse-request.js';
import { respondRegistrationError } from './steps/respond-error.js';
import { respondRegistration } from './steps/respond.js';
import { storeRegisteredClient } from './steps/store-client.js';
import { validateRegistrationMetadata } from './steps/validate-metadata.js';
import { verifyRegistrationAccess } from './steps/verify-initial-access-token.js';
import { resolveRegistrationMetadata } from './steps/verify-software-statement.js';

/**
 * EXPERIMENTAL — Dynamic Client Registration (RFC 7591).
 *
 * This endpoint was generated because the OP was created with
 * `--enable dynamic-client-registration`.
 * It is backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may
 * change in a breaking way between releases. Do not build production code on it
 * without pinning the version.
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
 * Each block of registerClient() calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint register`). The blocks take
 * the dependencies of the request (deps) and the values the mappers read
 * from the Request (request.ts), and return the response as a description;
 * the route turns it into the response of the router (sendResponse()).
 * The headers are checked before the body is read, so a request they refuse
 * is never read into memory.
 *
 * With the dpop extension, the (feature: dpop) block after the metadata is
 * validated registers dpop_bound_access_tokens (RFC 9449 §5.2): a boolean,
 * false when omitted, stored with the client and returned in the 201
 * response; any other value is refused with 400 invalid_client_metadata.
 * Without the block the client is stored and returned as validated.
 *
 * NOTE (RFC 7591 §5): per-IP rate limiting is deliberately left to the
 * deployment layer (reverse proxy / platform); this endpoint only enforces the
 * inventory and body-size caps of config.ts. Open registration grants no trust:
 * what an issued client can do stays bounded by the same validation as a static
 * client (PKCE, exact redirect_uri match, client authentication).
 */
export const registerApp = new Hono<{ Variables: Record<string, any> }>();

registerApp.post('/', async (c) => sendResponse(c, await registerClient(dependenciesOf(c), c.req.raw)));

/**
 * 登録リクエストを処理し、登録したクライアントの情報か登録のエラーレスポンスを返す。
 *
 * 設定で求めたときは初期アクセストークンを確かめ、ボディを読む前にヘッダーを確かめてから、JSON のメタデータを読む。
 * 設定で求めたときはソフトウェアステートメントを検証して適用し、メタデータを検証して組み立てたクライアントを、登録数の上限の内で保存する。
 * 201 のボディには、発行した `client_id`（と `client_secret`）と、登録したすべてのメタデータを入れる。
 * どのレスポンスもキャッシュさせない。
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
    return respondRegistrationError(error);
  }
}
