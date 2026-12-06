import { Hono } from 'hono';
import {
  dependenciesOf,
  sendResponse,
  type EndpointResponse,
  type ProviderDependencies,
} from '../../../../endpoints/handler.js';
import { revocationRequestOf } from './request.js';
import { authenticateRevocationClient } from './steps/authenticate-client.js';
import { parseRevocationRequest } from './steps/parse-request.js';
import { resolveRevocationTokenTarget } from './steps/resolve-token.js';
import { respondRevocationError } from './steps/respond-error.js';
import { respondRevocation } from './steps/respond.js';
import { revokeToken } from './steps/revoke-token.js';

/**
 * Token Revocation endpoint (API layer).
 * RFC 7009 Section 2
 *
 * Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint revocation`): parse the
 * request, authenticate the client, resolve the token, revoke it with its
 * grant siblings, and answer. A step that throws ends in
 * respondRevocationError().
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mapper reads from the Web standard Request (request.ts), and return the
 * response as a description; the route turns it into the response of the
 * router (endpoints/handler.ts).
 *
 * Confidential clients authenticate with their registered secret method. Public
 * clients registered with token_endpoint_auth_method=none identify themselves
 * with client_id only (RFC 7009 §2.1).
 * Always returns 200 OK with no body for both "revoked" and "not found" cases
 * to prevent client side-channels (RFC 7009 Section 2.2).
 */
export const revocationApp = new Hono<{ Variables: Record<string, any> }>();

revocationApp.post('/', async (c) => sendResponse(c, await revoke(dependenciesOf(c), c.req.raw)));

/**
 * 失効リクエストを処理し、ボディが空の 200 か OAuth のエラーレスポンスを返す。
 *
 * 認証したクライアントに発行されたトークンを失効させ、リフレッシュトークンなら同じグラントのアクセストークンも失効させる。
 * ストアにないトークンにも、同じ 200 を返す。
 * どのレスポンスもキャッシュさせない。
 */
async function revoke(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] 失効リクエストを解析する — RFC 7009 §2.1
    const { params, authorization } = parseRevocationRequest(await revocationRequestOf(request));

    // [authenticate-client] クライアントを認証する — RFC 7009 §2.1 / OAuth 2.1 §2.3
    const authenticatedClientId = await authenticateRevocationClient(deps, params, authorization);

    // [resolve-token] 提示されたトークンを取得する — RFC 7009 §2.1
    const { token, resolved } = await resolveRevocationTokenTarget(deps, params, authenticatedClientId);

    // [revoke-token] トークンと同じグラントのトークンを失効させる — RFC 7009 §2.1
    await revokeToken(deps, token, resolved, authenticatedClientId);

    // [respond] 空のボディの 200 で応答する — RFC 7009 §2.2
    return respondRevocation();
  } catch (error) {
    return respondRevocationError(error);
  }
}
