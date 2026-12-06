import { Hono } from 'hono';
import { introspectionJwtRequestOf } from '../../../jwt-introspection-response/request.js';
import { signIntrospectionResponse } from '../../../jwt-introspection-response/steps/sign-response.js';
import {
  dependenciesOf,
  sendResponse,
  type EndpointResponse,
  type ProviderDependencies,
} from '../../../../endpoints/handler.js';
import { introspectionRequestOf } from './request.js';
import { authenticateIntrospectionClient } from './steps/authenticate-client.js';
import { describeIntrospectedToken } from './steps/build-response.js';
import { parseIntrospectionRequest } from './steps/parse-request.js';
import { resolveIntrospectedToken } from './steps/resolve-token.js';
import { respondIntrospectionError } from './steps/respond-error.js';
import { respondIntrospection } from './steps/respond.js';

/**
 * Token Introspection endpoint (API layer).
 * RFC 7662 Section 2
 *
 * Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint introspection`): parse the
 * request, authenticate the confidential client, resolve the token, describe
 * it, and answer. A step that throws ends in respondIntrospectionError().
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mappers read from the Web standard Request (request.ts, and the request.ts
 * of a feature), and return the response as a description; the route turns
 * it into the response of the router (endpoints/handler.ts).
 *
 * Confidential client only — a caller registered with
 * token_endpoint_auth_method 'none' is rejected with invalid_client
 * (RFC 7662 §2.1 / RFC 9701 §5), because a public client_id alone is not
 * authentication. Response is always cache-busting per RFC 7662 Section 2.2.
 */
export const introspectionApp = new Hono<{ Variables: Record<string, any> }>();

introspectionApp.post('/', async (c) => sendResponse(c, await introspect(dependenciesOf(c), c.req.raw)));

/**
 * イントロスペクションリクエストを処理し、トークンの情報か OAuth のエラーレスポンスを返す。
 *
 * 有効なトークンにはその内容を、そうでないトークンには `{ active: false }` だけを返す。
 * 機能（jwt-introspection-response）のブロックは、署名付きの JWT を求めた呼び出し元に、同じ内容を JWT で返す。
 * どのレスポンスもキャッシュさせない。
 */
async function introspect(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] イントロスペクションリクエストを解析する — RFC 7662 §2.1
    const { params, authorization } = parseIntrospectionRequest(await introspectionRequestOf(request));

    // [authenticate-client] コンフィデンシャルクライアントを認証する — RFC 7662 §2.1 / OAuth 2.1 §2.3
    const authenticatedClientId = await authenticateIntrospectionClient(deps, params, authorization);

    // [resolve-token] 提示されたトークンを取得する — RFC 7662 §2.1
    const resolved = await resolveIntrospectedToken(deps, params, authenticatedClientId);

    // [build-response] トークンの情報をまとめる（有効かどうか） — RFC 7662 §2.2
    const introspection = describeIntrospectedToken(resolved);

    // [sign-response] (feature: jwt-introspection-response) 求められたら署名付き JWT で応答する — RFC 9701 §4 / §5
    const signed = await signIntrospectionResponse(deps, introspectionJwtRequestOf(request), introspection, authenticatedClientId);
    if (signed) return signed;

    // [respond] 応答する（no-store） — RFC 7662 §2.2
    return respondIntrospection({ status: 200, body: introspection });
  } catch (error) {
    return respondIntrospectionError(error);
  }
}
