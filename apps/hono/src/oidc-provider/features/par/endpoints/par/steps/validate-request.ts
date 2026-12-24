import { isHttpsCallback } from '../../../redirect.js';
import { parConfig } from '../../../config.js';
import { ParError, validatePushedAuthorizationParams } from '../../../par-request.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'validate-request',
  endpoint: 'par',
  feature: 'par',
  kind: 'validate',
  label: '/authorize と同じ規則でリクエストを検証する',
  spec: 'RFC 9126 §2.1',
  function: 'validatePushedRequest',
  consumes: ['pushedParams', 'dpopBoundParams'],
  optional: ['dpopBoundParams'],
  produces: [],
  removable: false,
});

export async function validatePushedRequest(deps: Pick<ProviderDependencies, 'clientResolver' | 'config'>, pushedParams: Record<string, string>): Promise<void> {
  const clientResolver = deps.clientResolver;
  const config = deps.config;
  if (parConfig.requireHttpsRedirectUri && !isHttpsCallback(pushedParams.redirect_uri)) {
    throw new ParError('invalid_request', 'An HTTPS redirect_uri is required');
  }
  if (parConfig.responseModes && !parConfig.responseModes.includes(pushedParams.response_mode ?? 'query')) {
    throw new ParError('invalid_request', 'Unsupported response_mode');
  }
  await validatePushedAuthorizationParams(pushedParams, clientResolver, {
    allowNonPkceAuthorizationCodeFlow: config.allowNonPkceAuthorizationCodeFlow,
    requireOpenIdScope: config.requireOpenIdScope,
  });
}
