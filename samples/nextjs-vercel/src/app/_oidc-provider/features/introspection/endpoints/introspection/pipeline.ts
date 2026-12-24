import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler';
import { introspectionRequestOf } from '../../request';
import { authenticateIntrospectionClient } from './steps/authenticate-client';
import { describeIntrospectedToken } from './steps/build-response';
import { parseIntrospectionRequest } from './steps/parse-request';
import { resolveIntrospectedToken } from './steps/resolve-token';
import { respondIntrospectionError } from './steps/respond-error';
import { respondIntrospection } from './steps/respond';

export const introspectionRoute = {
  path: '/introspect',
  handlers: { POST: handleIntrospectionRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleIntrospectionRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await introspect(deps, request));
}

async function introspect(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    // [parse-request] イントロスペクションリクエストを解析する — RFC 7662 §2.1
    const { params, authorization } = parseIntrospectionRequest(await introspectionRequestOf(request));

    const mutualTls = undefined;

    // [authenticate-client] コンフィデンシャルクライアントを認証する — RFC 7662 §2.1 / OAuth 2.1 §2.3
    const authenticatedClientId = await authenticateIntrospectionClient(deps, params, authorization, mutualTls);

    // [resolve-token] 提示されたトークンを取得する — RFC 7662 §2.1
    const resolved = await resolveIntrospectedToken(deps, params, authenticatedClientId);

    // [build-response] トークンの情報をまとめる（有効かどうか） — RFC 7662 §2.2
    const introspection = describeIntrospectedToken(resolved);

    // [respond] 応答する（no-store） — RFC 7662 §2.2
    return respondIntrospection({ status: 200, body: introspection });
  } catch (error) {
    return respondIntrospectionError(error);
  }
}
