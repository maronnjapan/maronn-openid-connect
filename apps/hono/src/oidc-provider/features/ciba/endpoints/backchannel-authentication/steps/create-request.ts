import type { TokenClientInfo } from '../../../../../core/index.js';
import { processBackchannelAuthenticationRequest, type CibaClientInfo } from '../../../backchannel-authentication-request.js';
import { step } from '../../../../../endpoints/step.js';
import { features } from '../../../../enabled.js';
import { tokenGrantsOf } from '../../../../feature.js';
import { cibaConfig } from '../../../config.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'create-request',
  endpoint: 'backchannel-authentication',
  feature: 'ciba',
  kind: 'issue',
  label: 'login_hint のユーザーで保留リクエストを作る',
  spec: 'CIBA Core 1.0 §7.1 - §7.3',
  function: 'createBackchannelAuthenticationRequest',
  consumes: ['params', 'client'],
  produces: ['cibaResponse'],
  removable: false,
});

export async function createBackchannelAuthenticationRequest(
  deps: Pick<ProviderDependencies, 'cibaAuthenticationRequestStore' | 'cibaUserResolver'>,
  params: Record<string, string>,
  client: TokenClientInfo,
): Promise<object> {
  const cibaStore = deps.cibaAuthenticationRequestStore;
  const resolveUser = deps.cibaUserResolver;
  return processBackchannelAuthenticationRequest({
    params,
    client: client as CibaClientInfo,
    store: cibaStore,
    config: cibaConfig,
    refreshTokenFeatureEnabled: tokenGrantsOf(features).includes('refresh_token'),
    resolveUser,
  });
}
