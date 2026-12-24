import { mtlsRequestOf } from '../../../mtls/request';
import { authenticateMtlsCibaClient } from '../../../mtls/steps/authenticate-mtls-ciba-client';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler';
import { backchannelAuthenticationRequestOf } from '../../request';
import { authenticateCibaClient } from './steps/authenticate-client';
import { createBackchannelAuthenticationRequest } from './steps/create-request';
import { parseBackchannelAuthenticationRequest } from './steps/parse-request';
import { respondBackchannelAuthenticationError } from './steps/respond-error';
import { respondBackchannelAuthentication } from './steps/respond';
import { validateCibaClientScope } from './steps/validate-client-scope';

export const backchannelAuthenticationRoute = {
  path: '/backchannel_authentication',
  handlers: { POST: handleBackchannelAuthenticationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleBackchannelAuthenticationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await requestBackchannelAuthentication(deps, request));
}

async function requestBackchannelAuthentication(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    // [parse-request] バックチャネル認証リクエストを解析する — CIBA Core 1.0 §7.1
    const { params, authorization } = parseBackchannelAuthenticationRequest(await backchannelAuthenticationRequestOf(request));

    // [authenticate-mtls-ciba-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsCibaClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] クライアントを認証する — CIBA Core 1.0 §7.1
    const client = await authenticateCibaClient(deps, params, authorization, mutualTls);

    // [validate-client-scope] 要求されたスコープを登録内容と照合する — RFC 7591 §2 / RFC 6749 §3.3
    validateCibaClientScope(params, client);

    // [create-request] login_hint のユーザーで保留リクエストを作る — CIBA Core 1.0 §7.1 - §7.3
    const cibaResponse = await createBackchannelAuthenticationRequest(deps, params, client);

    // [respond] auth_req_id で応答する（no-store） — CIBA Core 1.0 §7.3
    return respondBackchannelAuthentication(cibaResponse);
  } catch (error) {
    return respondBackchannelAuthenticationError(error);
  }
}
