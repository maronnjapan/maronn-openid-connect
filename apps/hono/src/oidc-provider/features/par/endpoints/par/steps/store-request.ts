import {
  buildPushedAuthorizationResponse,
  createPushedAuthorizationRecord,
} from '../../../par-request.js';
import type { ParEndpointResponse } from '../response.js';
import { parConfig } from '../../../config.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'store-request',
  endpoint: 'par',
  feature: 'par',
  kind: 'persist',
  label: '新しい request_uri でリクエストを保存する',
  spec: 'RFC 9126 §2.2 / §7.1',
  function: 'storePushedRequest',
  consumes: ['clientId', 'pushedParams', 'dpopBoundParams'],
  optional: ['dpopBoundParams'],
  produces: ['parResponse'],
  removable: false,
});

export async function storePushedRequest(
  deps: Pick<ProviderDependencies, 'parStore'>,
  clientId: string,
  pushedParams: Record<string, string>,
): Promise<ParEndpointResponse> {
  const parStore = deps.parStore;
  const record = await createPushedAuthorizationRecord({
    clientId,
    params: pushedParams,
    store: parStore,
    expiresInSeconds: parConfig.expiresInSeconds,
  });
  const response = buildPushedAuthorizationResponse(record);

  // [^par.par.store-request.1]
  return { status: 201, body: { request_uri: response.requestUri, expires_in: response.expiresIn } };
}
