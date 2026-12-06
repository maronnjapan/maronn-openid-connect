import { Hono } from 'hono';
import { dependenciesOf, sendResponse, type EndpointResponse, type ProviderDependencies } from '../handler.js';
import { buildDiscoveryMetadata } from './steps/build-metadata.js';
import { collectAdvertisedSigningKeys } from './steps/collect-signing-algorithms.js';
import { respondDiscovery } from './steps/respond.js';

/**
 * OpenID Connect Discovery endpoint (API layer).
 * OIDC Discovery 1.0 Section 4
 *
 * Each block below calls one step of the endpoint (steps/), one box of
 * `maronn-oidc graph --detail steps --endpoint discovery`. The blocks take the
 * dependencies of the request and return the response as a description; the
 * route turns it into the response of the router (endpoints/handler.ts).
 */
export const discoveryApp = new Hono<{ Variables: Record<string, any> }>();

discoveryApp.get('/', (c) => sendResponse(c, discovery(dependenciesOf(c))));

/**
 * OP のメタデータを、キャッシュしてよい JSON の応答にして返す。
 *
 * メタデータには、ID トークンと UserInfo の署名鍵から求めた署名アルゴリズムと、有効な機能が加える項目を含む。
 */
function discovery(deps: ProviderDependencies): EndpointResponse {
  // [collect-signing-algorithms] 公開する署名アルゴリズムを集める — OIDC Core 1.0 §15.1 / §5.3.2
  const { idTokenSigningKeys, userinfoSigningAlgValues } = collectAdvertisedSigningKeys(deps);

  // [build-metadata] OP のメタデータを組み立てる — OIDC Discovery 1.0 §3 / RFC 8414
  const metadata = buildDiscoveryMetadata(deps, { idTokenSigningKeys, userinfoSigningAlgValues });

  // [respond] キャッシュ可能な JSON で応答する — RFC 8414 §3.2
  return respondDiscovery(metadata);
}
