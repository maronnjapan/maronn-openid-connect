import { Hono } from 'hono';
import { dependenciesOf, sendResponse, type EndpointResponse, type ProviderDependencies } from '../handler.js';
import { collectPublishedKeys } from './steps/collect-public-keys.js';
import { buildJwksDocument } from './steps/export-jwks.js';
import { respondJwks } from './steps/respond.js';

/**
 * JWKS endpoint (API layer).
 * Serves the public keys used to verify token signatures.
 *
 * Each block below calls one step of the endpoint (steps/), one box of
 * `maronn-oidc graph --detail steps --endpoint jwks`. The blocks take the
 * dependencies of the request and return the response as a description; the
 * route turns it into the response of the router (endpoints/handler.ts).
 */
export const jwksApp = new Hono<{ Variables: Record<string, any> }>();

jwksApp.get('/', async (c) => sendResponse(c, await publishJwks(dependenciesOf(c))));

/**
 * 登録したすべての署名鍵の公開鍵を、キャッシュしてよい JWK Set の応答にして返す。
 *
 * 鍵の集合が空のとき、または鍵を書き出せないときは、500 の `server_error` の応答を返す。
 * どちらも OP の設定の問題で、呼び出し側の誤りではないためである。
 */
async function publishJwks(deps: ProviderDependencies): Promise<EndpointResponse> {
  try {
    // [collect-public-keys] 登録済みの署名鍵をすべて集める
    const keys = collectPublishedKeys(deps);

    // [export-jwks] 公開鍵を JWK Set にまとめる — RFC 7517 §5
    const jwks = await buildJwksDocument(keys);

    // [respond] キャッシュ可能な JWK Set で応答する
    return respondJwks(jwks);
  } catch {
    // An empty key set (or a key that cannot be exported) is a configuration
    // problem of the OP, never the caller's.
    return { status: 500, body: { error: 'server_error' } };
  }
}
