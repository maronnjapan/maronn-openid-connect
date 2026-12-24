import { bindPushedDpopKey } from '../../../dpop/steps/bind-pushed-dpop-key';
import { dpopProofOf } from '../../../dpop/request';
import { requirePushedDpopNonce } from '../../../dpop/steps/require-pushed-dpop-nonce';
import { mtlsRequestOf } from '../../../mtls/request';
import { authenticateMtlsPushingClient } from '../../../mtls/steps/authenticate-mtls-pushing-client';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
  type ResponseHeaders,
} from '../../../../endpoints/handler';
import { pushedAuthorizationRequestOf } from '../../request';
import { authenticatePushingClient } from './steps/authenticate-client';
import { parsePushedAuthorizationRequest } from './steps/parse-request';
import { respondParError } from './steps/respond-error';
import { respondPar } from './steps/respond';
import { storePushedRequest } from './steps/store-request';
import { validatePushedRequest } from './steps/validate-request';

export const parRoute = {
  path: '/par',
  handlers: { POST: handlePushedAuthorizationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handlePushedAuthorizationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  const responseHeaders: ResponseHeaders = {};
  return toResponse(await pushAuthorizationRequest(deps, request, responseHeaders), responseHeaders);
}

async function pushAuthorizationRequest(deps: ProviderDependencies, request: ProviderRequest, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  try {
    // [parse-request] プッシュされた認可リクエストを解析する — RFC 9126 §2.1 / RFC 6749 §3.1
    const { params, authorization } = parsePushedAuthorizationRequest(await pushedAuthorizationRequestOf(request));

    // [require-pushed-dpop-nonce] (feature: dpop) プッシュする DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す — RFC 9449 §8 / §8.2 / §11.3
    const { dpopNonceRejection, dpopNonceCheckedAt } = await requirePushedDpopNonce(deps, dpopProofOf(request), responseHeaders);
    if (dpopNonceRejection) return dpopNonceRejection;

    // [authenticate-mtls-pushing-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsPushingClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] プッシュしたクライアントを認証する — RFC 9126 §2.1
    const { clientId, pushedParams } = await authenticatePushingClient(deps, params, authorization, mutualTls);

    // [bind-pushed-dpop-key] (feature: dpop) プッシュした認可リクエストを DPoP の鍵に束縛する — RFC 9449 §10.1
    const { dpopBoundParams, dpopRejection } = await bindPushedDpopKey(deps, dpopProofOf(request), pushedParams, dpopNonceCheckedAt);
    if (dpopRejection) return dpopRejection;

    // [validate-request] /authorize と同じ規則でリクエストを検証する — RFC 9126 §2.1
    await validatePushedRequest(deps, dpopBoundParams ?? pushedParams);

    // [store-request] 新しい request_uri でリクエストを保存する — RFC 9126 §2.2 / §7.1
    const parResponse = await storePushedRequest(deps, clientId, dpopBoundParams ?? pushedParams);

    // [respond] 201 で応答する（no-store） — RFC 9126 §2.2
    return respondPar(parResponse);
  } catch (error) {
    return respondParError(error);
  }
}
