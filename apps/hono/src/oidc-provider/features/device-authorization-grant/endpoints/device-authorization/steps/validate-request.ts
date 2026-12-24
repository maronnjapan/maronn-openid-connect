import { type TokenClientInfo, findUnregisteredClientScopes } from '../../../../../core/index.js';
import {
  DeviceAuthorizationError,
  applyOfflineAccessPolicy,
  validateDeviceAuthorizationScope,
  validateDeviceGrantAllowed,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { findUnsupportedScopes } from '../../../../../scopes.js';
import { features } from '../../../../enabled.js';
import { tokenGrantsOf } from '../../../../feature.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'validate-request',
  endpoint: 'device-authorization',
  feature: 'device-authorization-grant',
  kind: 'validate',
  label: '登録済みのグラントとスコープを検証する',
  spec: 'RFC 8628 §3.1 / RFC 7591 §2 / OIDC Core 1.0 §11',
  function: 'validateDeviceAuthorizationRequest',
  consumes: ['params', 'client'],
  produces: ['scope'],
  removable: false,
});

export function validateDeviceAuthorizationRequest(
  deps: Pick<ProviderDependencies, 'config'>,
  params: Record<string, string>,
  client: TokenClientInfo,
): string[] {
  const config = deps.config;

  // [^device-authorization-grant.device-authorization.validate-request.1]
  validateDeviceGrantAllowed(client);

  // [^device-authorization-grant.device-authorization.validate-request.2]
  const requestedScope = validateDeviceAuthorizationScope(params['scope'], {
    requireOpenIdScope: config.requireOpenIdScope,
  });

  // [^device-authorization-grant.device-authorization.validate-request.3]
  const unregisteredScopes = findUnregisteredClientScopes(requestedScope, client.scope);
  if (unregisteredScopes.length > 0) {
    throw new DeviceAuthorizationError(
      'invalid_scope',
      'Client is not registered for scope: ' + unregisteredScopes.join(' '),
    );
  }

  // [^device-authorization-grant.device-authorization.validate-request.4]
  const scope = applyOfflineAccessPolicy(requestedScope, {
    client,
    refreshTokenFeatureEnabled: tokenGrantsOf(features).includes('refresh_token'),
  });

  // [^device-authorization-grant.device-authorization.validate-request.5]
  const unsupportedScopes = findUnsupportedScopes(scope);
  if (unsupportedScopes.length > 0) {
    throw new DeviceAuthorizationError(
      'invalid_scope',
      'Unsupported scope: ' + unsupportedScopes.join(' '),
    );
  }

  return scope;
}
