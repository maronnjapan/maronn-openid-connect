import { introspectionAcceptOf } from '../../../jwt-introspection-response/request';
import { signIntrospectionResponse } from '../../../jwt-introspection-response/steps/sign-response';
import { mtlsRequestOf } from '../../../mtls/request';
import { authenticateMtlsIntrospectionClient } from '../../../mtls/steps/authenticate-mtls-introspection-client';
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

    // [authenticate-mtls-introspection-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsIntrospectionClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] コンフィデンシャルクライアントを認証する — RFC 7662 §2.1 / OAuth 2.1 §2.3
    const authenticatedClientId = await authenticateIntrospectionClient(deps, params, authorization, mutualTls);

    // [resolve-token] 提示されたトークンを取得する — RFC 7662 §2.1
    const resolved = await resolveIntrospectedToken(deps, params, authenticatedClientId);

    // [build-response] トークンの情報をまとめる（有効かどうか） — RFC 7662 §2.2
    const introspection = describeIntrospectedToken(resolved);

    // [sign-response] (feature: jwt-introspection-response) 求められたら署名付き JWT で応答する — RFC 9701 §4 / §5
    const signed = await signIntrospectionResponse(deps, introspectionAcceptOf(request), introspection, authenticatedClientId);
    if (signed) return signed;

    // [respond] 応答する（no-store） — RFC 7662 §2.2
    return respondIntrospection({ status: 200, body: introspection });
  } catch (error) {
    return respondIntrospectionError(error);
  }
}
