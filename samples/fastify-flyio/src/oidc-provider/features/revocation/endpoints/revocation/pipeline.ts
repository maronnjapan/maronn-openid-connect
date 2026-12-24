import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler.js';
import { revocationRequestOf } from '../../request.js';
import { authenticateRevocationClient } from './steps/authenticate-client.js';
import { parseRevocationRequest } from './steps/parse-request.js';
import { resolveRevocationTokenTarget } from './steps/resolve-token.js';
import { respondRevocationError } from './steps/respond-error.js';
import { respondRevocation } from './steps/respond.js';
import { revokeToken } from './steps/revoke-token.js';

export const revocationRoute = {
  path: '/revoke',
  handlers: { POST: handleRevocationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleRevocationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await revoke(deps, request));
}

async function revoke(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    // [parse-request] 失効リクエストを解析する — RFC 7009 §2.1
    const { params, authorization } = parseRevocationRequest(await revocationRequestOf(request));

    const mutualTls = undefined;

    // [authenticate-client] クライアントを認証する — RFC 7009 §2.1 / OAuth 2.1 §2.3
    const authenticatedClientId = await authenticateRevocationClient(deps, params, authorization, mutualTls);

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
